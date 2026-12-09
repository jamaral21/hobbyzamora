import { Router } from 'express';
import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../index.js';
import { authenticate, requireRole, AuthRequest } from '../middleware/auth.js';
import { sendOrderStatusEmail } from '../lib/emailService.js';
import { canAccessOrder } from '../lib/orderAccess.js';
import {
  extractGetnetDiagnostics,
  resolveGetnetStatuses,
  type GetnetDiagnostics,
} from '../lib/getnetPaymentDiagnostics.js';

const router = Router();

// Getnet Chile (PlacetoPay) API configuration
const GETNET_ENDPOINT = process.env.GETNET_ENDPOINT || 'https://checkout.test.getnet.cl';
const GETNET_LOGIN = process.env.GETNET_LOGIN || '';
const GETNET_TRANKEY = process.env.GETNET_TRANKEY || '';

type GetnetLogContext = {
  orderId?: string | null;
  orderNumber?: string | null;
  paymentId?: string | null;
  requestId?: string | null;
  event: string;
  gatewayStatus?: string | null;
  responseCode?: string | null;
  responseMessage?: string | null;
  errorMessage?: string | null;
};

async function recordGetnetLog(context: GetnetLogContext): Promise<void> {
  try {
    await prisma.getnetPaymentLog.create({
      data: {
        orderId: context.orderId ?? null,
        orderNumber: context.orderNumber ?? null,
        paymentId: context.paymentId ?? null,
        requestId: context.requestId ?? null,
        event: context.event,
        gatewayStatus: context.gatewayStatus ?? null,
        responseCode: context.responseCode ?? null,
        responseMessage: context.responseMessage ?? null,
        errorMessage: context.errorMessage?.slice(0, 500) ?? null,
      },
    });
  } catch (error) {
    console.error('[getnet] No se pudo guardar el registro de diagnóstico:', error);
  }

  const log = {
    event: context.event,
    orderNumber: context.orderNumber ?? null,
    requestId: context.requestId ?? null,
    gatewayStatus: context.gatewayStatus ?? null,
    responseCode: context.responseCode ?? null,
    errorMessage: context.errorMessage ?? null,
  };
  if (context.errorMessage || context.event.includes('REJECTED') || context.event.includes('ERROR')) {
    console.error('[getnet] Diagnóstico de pago:', log);
  } else {
    console.info('[getnet] Diagnóstico de pago:', log);
  }
}

async function moveOrderStatus(tx: Prisma.TransactionClient, orderId: string, nextStatus: 'PROCESSING' | 'CANCELLED' | 'PENDING') {
  if (nextStatus === 'PENDING') return false;
  const updated = await tx.order.updateMany({
    where: { id: orderId, status: 'PENDING' },
    data: { status: nextStatus },
  });
  if (!updated.count) return false;

  if (nextStatus === 'CANCELLED') {
    const items = await tx.orderItem.findMany({
      where: { orderId },
      include: { product: { select: { isPresale: true } } },
    });
    for (const item of items) {
      if (!item.product.isPresale) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        });
      }
    }
  }
  return true;
}

async function updateOrderStatusWithStock(orderId: string, nextStatus: 'PROCESSING' | 'CANCELLED' | 'PENDING') {
  const changed = await prisma.$transaction(tx => moveOrderStatus(tx, orderId, nextStatus));
  if (changed && nextStatus === 'PROCESSING') await notifyOrderProcessing(orderId);
}

async function applyGetnetResult(paymentId: string, orderId: string, diagnostics: GetnetDiagnostics, cardBrand: unknown) {
  if (!diagnostics.gatewayStatus) throw new Error('Getnet response did not include a payment status');
  const { paymentStatus, orderStatus } = resolveGetnetStatuses(diagnostics.gatewayStatus);
  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.payment.updateMany({
      where: { id: paymentId, status: 'PENDING' },
      data: {
        status: paymentStatus,
        cardBrand: typeof cardBrand === 'string' ? cardBrand : null,
        paidAt: paymentStatus === 'APPROVED' ? new Date() : null,
        getnetStatus: diagnostics.gatewayStatus,
        getnetResponseCode: diagnostics.responseCode,
        getnetResponseMessage: diagnostics.responseMessage,
      },
    });
    const orderChanged = updated.count ? await moveOrderStatus(tx, orderId, orderStatus) : false;
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } });
    return { payment, order, changed: updated.count > 0, orderChanged };
  });
  if (result.orderChanged && orderStatus === 'PROCESSING') await notifyOrderProcessing(orderId);
  return result;
}
// Generate PlacetoPay auth object
function generatePlacetoPayAuth() {
  const rawNonce = crypto.randomBytes(16).toString('hex');
  const seed = new Date().toISOString();
  const digest = crypto
    .createHash('sha256')
    .update(rawNonce + seed + GETNET_TRANKEY)
    .digest('base64');

  return {
    login: GETNET_LOGIN,
    tranKey: digest,
    nonce: Buffer.from(rawNonce).toString('base64'),
    seed,
  };
}

function isCardMethod(method: string): boolean {
  return method === 'CARD' || method === 'GETNET';
}

router.get('/getnet/logs', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '25'), 10) || 25));
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const event = typeof req.query.event === 'string' ? req.query.event.trim() : '';
    const where = {
      ...(event ? { event } : {}),
      ...(search ? {
        OR: [
          { orderNumber: { contains: search } },
          { requestId: { contains: search } },
          { responseCode: { contains: search } },
          { responseMessage: { contains: search } },
          { errorMessage: { contains: search } },
        ],
      } : {}),
    };

    const [logs, total] = await Promise.all([
      prisma.getnetPaymentLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.getnetPaymentLog.count({ where }),
    ]);

    res.json({
      logs,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error) {
    console.error('Get Getnet payment logs error:', error);
    res.status(500).json({ error: 'Failed to get Getnet payment logs' });
  }
});

async function notifyOrderProcessing(orderId: string): Promise<void> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });

  if (!order || !order.customerEmail) {
    return;
  }

  sendOrderStatusEmail({
    ...order,
    subtotal: parseFloat(order.subtotal.toString()),
    tax: parseFloat(order.tax.toString()),
    shipping: parseFloat(order.shipping.toString()),
    discount: parseFloat(order.discount.toString()),
    total: parseFloat(order.total.toString()),
    items: order.items.map((i) => ({
      ...i,
      price: parseFloat(i.price.toString()),
      cost: parseFloat(i.cost.toString()),
    })),
  }).catch(() => {});

  // Marcar reservas de preventa como PAID si el usuario tenía reservas NOTIFIED
  // para los productos incluidos en esta orden
  if (order.userId) {
    try {
      await prisma.presaleReservation.updateMany({
        where: {
          userId: order.userId,
          OR: order.items.map((i) => ({ productId: i.productId, variantKey: i.variantId ?? '' })),
          status: 'NOTIFIED',
        },
        data: { status: 'PAID', paidAt: new Date() },
      });
    } catch (err) {
      console.error('[presale] Error al marcar reservas como pagadas:', err);
    }
  }
}

// Unified checkout endpoint - routes to dev auto-approve or Getnet Chile
router.post('/checkout', authenticate, async (req: AuthRequest, res) => {
  let logContext: GetnetLogContext | null = null;
  try {
    const { orderId, paymentMethod } = req.body;
    const normalizedPaymentMethod =
      typeof paymentMethod === 'string' ? paymentMethod.toUpperCase() : 'CREDIT';

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (!canAccessOrder(req.user, order)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    logContext = { orderId: order.id, orderNumber: order.orderNumber, event: 'SESSION_CREATE_ERROR' };

    if (order.status !== 'PENDING') {
      return res.status(409).json({ error: 'La orden ya no está pendiente' });
    }

    if (normalizedPaymentMethod === 'CASH' || normalizedPaymentMethod === 'TRANSFER') {
      const existingPayment = await prisma.payment.findFirst({
        where: {
          orderId: order.id,
          method: normalizedPaymentMethod,
          status: 'PENDING',
        },
        orderBy: { createdAt: 'desc' },
      });

      const payment = existingPayment || await prisma.payment.create({
        data: {
          orderId: order.id,
          method: normalizedPaymentMethod,
          status: 'PENDING',
          amount: parseFloat(order.total.toString()),
        },
      });

      await prisma.order.update({
        where: { id: order.id },
        data: { status: 'PENDING' },
      });

      return res.json({
        paymentId: payment.id,
        status: 'PENDING',
        mode: 'manual',
      });
    }

    // Determine card method label for Getnet
    const cardMethodLabel = normalizedPaymentMethod === 'DEBIT' ? 'DEBIT' : 'CREDIT';

    // Auto-approve only when NO Getnet credentials are configured
    if (!GETNET_LOGIN) {
      if (process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test') {
        return res.status(503).json({ error: 'Pagos temporalmente no disponibles' });
      }
      const payment = await prisma.payment.create({
        data: {
          orderId: order.id,
          method: 'CARD',
          status: 'APPROVED',
          amount: parseFloat(order.total.toString()),
          cardLast4: '0000',
          cardBrand: cardMethodLabel === 'DEBIT' ? 'VISA_DEBIT' : 'VISA',
          paidAt: new Date(),
        },
      });

      await prisma.order.update({
        where: { id: order.id },
        data: { status: 'PROCESSING' },
      });

      await notifyOrderProcessing(order.id);

      return res.json({
        paymentId: payment.id,
        status: 'APPROVED',
        mode: 'development',
      });
    }

    if (!GETNET_TRANKEY) {
      return res.status(503).json({ error: 'Pagos temporalmente no disponibles' });
    }

    let frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    const origin = req.get('origin');
    try {
      const configured = new URL(frontendUrl);
      if (origin) {
        try {
          const requested = new URL(origin);
          if (requested.origin === origin && requested.protocol === configured.protocol &&
              requested.port === configured.port &&
              (requested.hostname === configured.hostname || requested.hostname === `www.${configured.hostname}`)) {
            frontendUrl = requested.origin;
          }
        } catch {
          frontendUrl = configured.origin;
        }
      }
    } catch {
      return res.status(503).json({ error: 'Pagos temporalmente no disponibles' });
    }

    const existingPayment = await prisma.payment.findFirst({
      where: { orderId: order.id, method: 'GETNET' },
      orderBy: { createdAt: 'desc' },
    });
    if (existingPayment) {
      if (existingPayment.status === 'PENDING' && existingPayment.getnetPaymentId && existingPayment.getnetCheckoutUrl) {
        return res.json({
          paymentId: existingPayment.id,
          checkoutUrl: existingPayment.getnetCheckoutUrl,
          requestId: existingPayment.getnetPaymentId,
          status: existingPayment.status,
          mode: 'getnet',
        });
      }
      return res.status(409).json({ error: 'El pago está en revisión. Contacta a la tienda antes de intentar nuevamente.' });
    }

    let payment;
    try {
      payment = await prisma.payment.create({
        data: {
          id: order.id,
          orderId: order.id,
          method: 'GETNET',
          status: 'PENDING',
          amount: Math.round(parseFloat(order.total.toString())),
        },
      });
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
        return res.status(409).json({ error: 'La sesión de pago ya está siendo creada. Intenta nuevamente en unos segundos.' });
      }
      throw error;
    }

    // Getnet Chile (PlacetoPay) Web Checkout
    const total = Math.round(parseFloat(order.total.toString()));
    const expiration = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(); // 2 hours

    const apiUrl = process.env.API_URL || 'http://localhost:3001';

    const sessionData = {
      auth: generatePlacetoPayAuth(),
      payment: {
        reference: order.orderNumber,
        description: `Orden ${order.orderNumber} - HobbyZamora`,
        amount: {
          currency: 'CLP',
          total,
        },
        allowPartial: false,
      },
      expiration,
      returnUrl: `${frontendUrl}/store/order-confirmation?orderId=${order.id}`,
      notificationUrl: `${apiUrl}/api/payments/getnet/callback`,
      ipAddress: (req.ip === '::1' ? '127.0.0.1' : req.ip) || '127.0.0.1',
      userAgent: req.headers['user-agent'] || 'HobbyZamora/1.0',
      buyer: {
        name: order.customerName.split(' ')[0],
        surname: order.customerName.split(' ').slice(1).join(' ') || 'N/A',
        email: order.customerEmail,
        mobile: order.customerPhone || undefined,
        address: order.shippingStreet ? {
          street: order.shippingStreet,
          city: order.shippingCity || '',
          state: order.shippingState || '',
          postalCode: order.shippingZip || '',
          country: order.shippingCountry || 'CL',
        } : undefined,
      },
    };

    const response = await fetch(`${GETNET_ENDPOINT}/api/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sessionData),
      signal: AbortSignal.timeout(20000),
    });

    const sessionResponse: unknown = await response.json();
    const diagnostics = extractGetnetDiagnostics(sessionResponse);
    const session = sessionResponse !== null && typeof sessionResponse === 'object'
      ? sessionResponse as Record<string, unknown>
      : {};
    logContext = {
      ...logContext,
      event: 'SESSION_CREATE_ERROR',
      requestId: session.requestId == null ? null : String(session.requestId),
      ...diagnostics,
    };

    const hasRequestId =
      (typeof session.requestId === 'number' && Number.isFinite(session.requestId)) ||
      (typeof session.requestId === 'string' && session.requestId.trim().length > 0);
    if (!response.ok || diagnostics.gatewayStatus?.toUpperCase() === 'ERROR' || typeof session.processUrl !== 'string' || !hasRequestId) {
      await recordGetnetLog(logContext);
      const reason = [
        diagnostics.responseCode ? `Código ${diagnostics.responseCode}` : null,
        diagnostics.responseMessage,
      ].filter(Boolean).join(': ');
      return res.status(502).json({
        error: reason ? `Getnet no pudo iniciar el pago. ${reason}` : 'No se pudo confirmar la sesión de pago. Contacta a la tienda antes de intentar nuevamente.',
      });
    }

    payment = await prisma.payment.update({
      where: { id: payment.id },
      data: {
        getnetPaymentId: String(session.requestId),
        getnetCheckoutUrl: session.processUrl,
      },
    });
    logContext = { ...logContext, event: 'SESSION_CREATED', paymentId: payment.id };
    await recordGetnetLog(logContext);

    res.json({
      paymentId: payment.id,
      checkoutUrl: session.processUrl,
      requestId: session.requestId as number | string,
      status: 'PENDING',
      mode: 'getnet',
    });
  } catch (error) {
    console.error('Checkout payment error:', error);
    if (logContext) {
      await recordGetnetLog({
        ...logContext,
        event: 'SESSION_CREATE_ERROR',
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }
    res.status(500).json({ error: 'No se pudo confirmar la sesión de pago. Contacta a la tienda antes de intentar nuevamente.' });
  }
});

// Query Getnet session status (used after user returns from payment page)
router.post('/getnet/query', authenticate, async (req: AuthRequest, res) => {
  let logContext: GetnetLogContext | null = null;
  try {
    const { requestId, paymentId } = req.body;

    // Find payment record
    const payment = await prisma.payment.findFirst({
      where: paymentId
        ? { id: paymentId }
        : { getnetPaymentId: String(requestId) },
    });

    if (!payment) {
      await recordGetnetLog({
        requestId: requestId == null ? null : String(requestId),
        paymentId: typeof paymentId === 'string' ? paymentId : null,
        event: 'QUERY_ERROR',
        errorMessage: 'Payment not found for Getnet session query',
      });
      return res.status(404).json({ error: 'Payment not found' });
    }

    // Find associated order
    const order = await prisma.order.findUnique({
      where: { id: payment.orderId },
      select: { orderNumber: true, status: true, userId: true },
    });

    if (!order || !canAccessOrder(req.user, order)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (!isCardMethod((payment.method || '').toUpperCase()) || !payment.getnetPaymentId) {
      return res.json({
        id: payment.id,
        status: payment.status,
        orderId: payment.orderId,
        orderStatus: order?.status,
      });
    }
    logContext = {
      orderId: payment.orderId,
      orderNumber: order?.orderNumber,
      paymentId: payment.id,
      requestId: payment.getnetPaymentId,
      event: 'QUERY_ERROR',
    };

    // If already resolved, return current status.
    // Auto-heal old rows where payment was declined but order remained pending.

    if (payment.status !== 'PENDING') {
      if (payment.status === 'DECLINED' && order?.status === 'PENDING') {
        await updateOrderStatusWithStock(payment.orderId, 'CANCELLED');
        const refreshedOrder = await prisma.order.findUnique({ where: { id: payment.orderId } });
        return res.json({
          id: payment.id,
          status: payment.status,
          orderId: payment.orderId,
          orderStatus: refreshedOrder?.status,
        });
      }

      return res.json({
        id: payment.id,
        status: payment.status,
        orderId: payment.orderId,
        orderStatus: order?.status,
      });
    }

    // Query Getnet Chile for session status
    const queryResponse = await fetch(
      `${GETNET_ENDPOINT}/api/session/${payment.getnetPaymentId}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ auth: generatePlacetoPayAuth() }),
        signal: AbortSignal.timeout(20000),
      }
    );

    const sessionStatus: unknown = await queryResponse.json();
    const diagnostics = extractGetnetDiagnostics(sessionStatus);
    logContext = { ...logContext, ...diagnostics };
    if (!queryResponse.ok) {
      throw new Error(`Getnet session query returned HTTP ${queryResponse.status}`);
    }

    // Extract card info from Getnet response if available
    const session = sessionStatus !== null && typeof sessionStatus === 'object'
      ? sessionStatus as Record<string, unknown>
      : {};
    const txn = Array.isArray(session.payment) && session.payment[0] !== null && typeof session.payment[0] === 'object'
      ? session.payment[0] as Record<string, unknown>
      : null;
    const result = await applyGetnetResult(payment.id, payment.orderId, diagnostics, txn?.franchise);
    const paymentStatus = result.payment.status;

    if (result.changed && (
      paymentStatus !== 'PENDING' ||
      !diagnostics.gatewayStatus ||
      !['PENDING', 'PENDING_VALIDATION'].includes(diagnostics.gatewayStatus.toUpperCase())
    )) {
      await recordGetnetLog({
        ...logContext,
        event: paymentStatus === 'DECLINED' ? 'PAYMENT_REJECTED' : paymentStatus === 'APPROVED' ? 'PAYMENT_APPROVED' : 'UNRECOGNIZED_STATUS',
      });
    }

    res.json({
      id: payment.id,
      status: paymentStatus,
      orderId: payment.orderId,
      orderStatus: result.order.status,
      getnetStatus: result.payment.getnetStatus,
      responseCode: result.payment.getnetResponseCode,
      responseMessage: result.payment.getnetResponseMessage,
    });
  } catch (error) {
    console.error('Getnet query error:', error);
    if (logContext) {
      await recordGetnetLog({
        ...logContext,
        event: 'QUERY_ERROR',
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }
    res.status(500).json({ error: 'Failed to query payment status' });
  }
});

// Getnet notification callback (webhook - PlacetoPay sends POST)
router.post('/getnet/callback', async (req, res) => {
  let logContext: GetnetLogContext | null = null;
  try {
    const { requestId } = req.body;

    if (!requestId) {
      await recordGetnetLog({
        event: 'CALLBACK_ERROR',
        errorMessage: 'Getnet callback did not include a requestId',
      });
      return res.status(400).json({ error: 'Missing requestId' });
    }
    logContext = { requestId: String(requestId), event: 'CALLBACK_ERROR' };

    // Find payment by Getnet request ID
    const payment = await prisma.payment.findFirst({
      where: { getnetPaymentId: String(requestId) },
    });

    if (!payment) {
      console.error('Payment not found for Getnet callback:', requestId);
      await recordGetnetLog({
        ...logContext,
        errorMessage: 'Payment not found for Getnet callback',
      });
      return res.status(503).json({ error: 'Payment not ready' });
    }
    const order = await prisma.order.findUnique({
      where: { id: payment.orderId },
      select: { orderNumber: true },
    });
    logContext = {
      orderId: payment.orderId,
      orderNumber: order?.orderNumber,
      paymentId: payment.id,
      requestId: String(requestId),
      event: 'CALLBACK_ERROR',
    };

    // Query Getnet to get authoritative status
    const queryResponse = await fetch(
      `${GETNET_ENDPOINT}/api/session/${requestId}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ auth: generatePlacetoPayAuth() }),
        signal: AbortSignal.timeout(20000),
      }
    );

    const sessionStatus: unknown = await queryResponse.json();
    const session = sessionStatus !== null && typeof sessionStatus === 'object'
      ? sessionStatus as Record<string, unknown>
      : {};
    const diagnostics = extractGetnetDiagnostics(session);
    logContext = { ...logContext, ...diagnostics };
    if (!queryResponse.ok) {
      throw new Error(`Getnet callback query returned HTTP ${queryResponse.status}`);
    }

    const txn = Array.isArray(session.payment) && session.payment[0] !== null && typeof session.payment[0] === 'object'
      ? session.payment[0] as Record<string, unknown>
      : null;

    const result = await applyGetnetResult(payment.id, payment.orderId, diagnostics, txn?.franchise);
    const paymentStatus = result.payment.status;

    if (result.changed && (
      paymentStatus !== 'PENDING' ||
      !diagnostics.gatewayStatus ||
      !['PENDING', 'PENDING_VALIDATION'].includes(diagnostics.gatewayStatus.toUpperCase())
    )) {
      await recordGetnetLog({
        ...logContext,
        event: paymentStatus === 'DECLINED' ? 'PAYMENT_REJECTED' : paymentStatus === 'APPROVED' ? 'PAYMENT_APPROVED' : 'UNRECOGNIZED_STATUS',
      });
    }

    res.json({ received: true });
  } catch (error) {
    console.error('Getnet callback error:', error);
    if (logContext) {
      await recordGetnetLog({
        ...logContext,
        event: 'CALLBACK_ERROR',
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }
    res.status(500).json({ error: 'Failed to process callback' });
  }
});

// Check payment status
router.get('/:paymentId/status', authenticate, async (req: AuthRequest, res) => {
  try {
    const payment = await prisma.payment.findUnique({
      where: { id: req.params.paymentId as string },
      include: {
        order: {
          select: { orderNumber: true, status: true, userId: true },
        },
      },
    });

    if (!payment) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    if (!canAccessOrder(req.user, payment.order)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    res.json({
      id: payment.id,
      status: payment.status,
      method: payment.method,
      amount: parseFloat(payment.amount.toString()),
      cardLast4: payment.cardLast4,
      cardBrand: payment.cardBrand,
      paidAt: payment.paidAt,
      order: { orderNumber: payment.order.orderNumber, status: payment.order.status },
    });
  } catch (error) {
    console.error('Get payment status error:', error);
    res.status(500).json({ error: 'Failed to get payment status' });
  }
});

// Process manual payment (for POS cash/card)
router.post('/manual', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  try {
    const { orderId, method, amount, cardLast4, cardBrand } = req.body;
    const normalizedMethod = typeof method === 'string' ? method.toUpperCase() : '';
    const approvedImmediately = isCardMethod(normalizedMethod);

    const order = await prisma.order.findUnique({
      where: { id: orderId },
    });

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const payment = await prisma.payment.create({
      data: {
        orderId,
        method: normalizedMethod || method,
        status: approvedImmediately ? 'APPROVED' : 'PENDING',
        amount,
        cardLast4,
        cardBrand,
        paidAt: approvedImmediately ? new Date() : null,
      },
    });

    // Card-like methods keep instant processing. Manual methods remain pending.
    await prisma.order.update({
      where: { id: orderId },
      data: { status: approvedImmediately ? 'PROCESSING' : 'PENDING' },
    });

    if (approvedImmediately) {
      await notifyOrderProcessing(orderId);
    }

    res.status(201).json({
      ...payment,
      amount: parseFloat(payment.amount.toString()),
    });
  } catch (error) {
    console.error('Process manual payment error:', error);
    res.status(500).json({ error: 'Failed to process payment' });
  }
});

// Confirm manual payment (admin/staff)
router.patch('/:id/confirm', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  try {
    const paymentId = req.params.id as string;

    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        order: {
          select: { id: true, status: true },
        },
      },
    });

    if (!payment) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    if (isCardMethod((payment.method || '').toUpperCase())) {
      return res.status(400).json({ error: 'Card payments do not require manual confirmation' });
    }

    const result = await prisma.$transaction(async (tx) => {
      const updatedPayment = await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: 'APPROVED',
          paidAt: payment.paidAt || new Date(),
        },
      });

      const updatedOrder = await tx.order.update({
        where: { id: payment.orderId },
        data: { status: 'PROCESSING' },
        select: { id: true, status: true },
      });

      return { updatedPayment, updatedOrder };
    });

    res.json({
      ...result.updatedPayment,
      amount: parseFloat(result.updatedPayment.amount.toString()),
      order: result.updatedOrder,
    });

    if (result.updatedOrder.status === 'PROCESSING') {
      await notifyOrderProcessing(payment.orderId);
    }
  } catch (error) {
    console.error('Confirm payment error:', error);
    res.status(500).json({ error: 'Failed to confirm payment' });
  }
});

// Refund payment
router.post('/:paymentId/refund', authenticate, requireRole('ADMIN'), async (req: AuthRequest, res) => {
  try {
    const paymentId = req.params.paymentId as string;
    const { amount, reason } = req.body;

    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
    });

    if (!payment) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    if (payment.status !== 'APPROVED') {
      return res.status(400).json({ error: 'Payment cannot be refunded' });
    }

    // Find associated order
    const order = await prisma.order.findUnique({
      where: { id: payment.orderId },
    });

    // For Getnet payments, call PlacetoPay reverse API
    if (payment.method === 'GETNET' && payment.getnetPaymentId) {
      const reverseData = {
        auth: generatePlacetoPayAuth(),
        internalReference: payment.getnetPaymentId,
      };

      const response = await fetch(`${GETNET_ENDPOINT}/api/reverse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reverseData),
      });

      const reverseResponse = await response.json();

      if (reverseResponse.status?.status !== 'APPROVED') {
        console.error('Getnet reverse error:', JSON.stringify(reverseResponse));
        return res.status(500).json({
          error: 'Failed to process refund with Getnet',
          detail: reverseResponse.status?.message,
        });
      }
    }

    // Update payment status
    await prisma.payment.update({
      where: { id: paymentId },
      data: { status: 'REFUNDED' },
    });

    // Update order status
    await prisma.order.update({
      where: { id: payment.orderId },
      data: { 
        status: 'REFUNDED',
        notes: order?.notes 
          ? `${order.notes}\n\nRefunded: ${reason || 'No reason provided'}`
          : `Refunded: ${reason || 'No reason provided'}`,
      },
    });

    res.json({ message: 'Payment refunded successfully' });
  } catch (error) {
    console.error('Refund payment error:', error);
    res.status(500).json({ error: 'Failed to refund payment' });
  }
});

export default router;
