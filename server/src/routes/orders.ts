import { Router } from 'express';
import { randomBytes } from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../index.js';
import { authenticate, requireRole, optionalAuth, AuthRequest } from '../middleware/auth.js';
import {
  sendOrderConfirmationEmail,
  sendOrderStatusEmail,
  sendNewOrderAdminEmail,
  sendReviewRequestEmail,
} from '../lib/emailService.js';
import { getPresaleUnavailableReason, getPresaleVariantLabel, getRequestedPresaleQuantity } from '../lib/presaleUtils.js';
import { calculateProductPricing } from '../lib/productPricing.js';
import { getChileDayRange } from '../lib/chileDate.js';

const router = Router();

// Generate order number
function generateOrderNumber(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const random = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `ORD-${year}${month}-${random}`;
}

function parseImages(images: unknown): string[] {
  if (Array.isArray(images)) {
    return images.filter((img): img is string => typeof img === 'string');
  }

  if (typeof images !== 'string' || !images.trim()) {
    return [];
  }

  try {
    const parsed = JSON.parse(images);
    if (Array.isArray(parsed)) {
      return parsed.filter((img): img is string => typeof img === 'string');
    }
  } catch {
    // Fallback for legacy rows where images might be stored as plain text.
  }

  return [images];
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseProductIdsParam(value: unknown): string[] {
  if (typeof value !== 'string') return [];

  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => UUID_REGEX.test(item));
}

// Get all orders (admin)
router.get('/', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  try {
    const { 
      status, 
      source, 
      paymentMethod,
      startDate, 
      endDate,
      productIds,
      search,
      ean,
      sku,
      page = '1', 
      limit = '50' 
    } = req.query;

    const parsedPage = parseInt(page as string, 10);
    const pageNumber = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;
    const noLimit = limit === 'all';
    const parsedLimit = parseInt(limit as string, 10);
    const limitNumber = !noLimit && Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 50;

    const baseWhere: any = {};

    if (source) {
      baseWhere.source = source;
    }

    if (typeof paymentMethod === 'string' && paymentMethod) {
      const method = paymentMethod.toUpperCase();
      baseWhere.payments = {
        some: { method: method === 'CARD' ? { in: ['CARD', 'GETNET'] } : method },
      };
    }

    if (startDate || endDate) {
      baseWhere.createdAt = {};
      try {
        if (typeof startDate === 'string') baseWhere.createdAt.gte = getChileDayRange(startDate).start;
        if (typeof endDate === 'string') baseWhere.createdAt.lt = getChileDayRange(endDate).endExclusive;
      } catch {
        return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD' });
      }
    }

    const filteredProductIds = parseProductIdsParam(productIds);
    if (filteredProductIds.length > 0) {
      baseWhere.items = {
        some: {
          productId: { in: filteredProductIds },
        },
      };
    }

    if (search) {
      baseWhere.OR = [
        { orderNumber: { contains: search as string } },
        { customerName: { contains: search as string } },
        { customerEmail: { contains: search as string } },
      ];
    }

    const normalizedEan = typeof ean === 'string' ? ean.trim() : '';
    const normalizedSku = typeof sku === 'string' ? sku.trim() : '';
    if (normalizedEan || normalizedSku) {
      const itemConditions: any[] = [];

      if (normalizedEan) {
        itemConditions.push({
          OR: [
            { sku: { contains: normalizedEan } },
            { product: { ean: { contains: normalizedEan } } },
          ],
        });
      }

      if (normalizedSku) {
        itemConditions.push({ sku: { contains: normalizedSku } });
      }

      baseWhere.items = {
        some: {
          ...(filteredProductIds.length > 0 ? { productId: { in: filteredProductIds } } : {}),
          AND: itemConditions,
        },
      };
    }

    const where: any = {
      ...baseWhere,
      ...(status ? { status } : {}),
    };

    const skip = noLimit ? undefined : (pageNumber - 1) * limitNumber;

    const [orders, total, groupedStatusCounts] = await Promise.all([
      prisma.order.findMany({
        where,
        include: {
          items: {
            include: {
              product: { select: { images: true } },
            },
          },
          payments: true,
        },
        ...(skip !== undefined ? { skip } : {}),
        ...(!noLimit ? { take: limitNumber } : {}),
        orderBy: { createdAt: 'desc' },
      }),
      prisma.order.count({ where }),
      prisma.order.groupBy({
        by: ['status'],
        where: baseWhere,
        _count: { status: true },
      }),
    ]);

    const statusCounts = {
      PENDING: 0,
      PROCESSING: 0,
      SHIPPED: 0,
      DELIVERED: 0,
      CANCELLED: 0,
      REFUNDED: 0,
    };

    for (const row of groupedStatusCounts) {
      statusCounts[row.status as keyof typeof statusCounts] = row._count.status;
    }

    res.json({
      orders: orders.map(o => ({
        ...o,
        subtotal: parseFloat(o.subtotal.toString()),
        tax: parseFloat(o.tax.toString()),
        shipping: parseFloat(o.shipping.toString()),
        discount: parseFloat(o.discount.toString()),
        total: parseFloat(o.total.toString()),
        items: o.items.map(i => ({
          ...i,
          price: parseFloat(i.price.toString()),
          cost: parseFloat(i.cost.toString()),
          product: i.product
            ? {
                ...i.product,
                images: parseImages(i.product.images),
              }
            : i.product,
        })),
        payments: o.payments.map(p => ({
          ...p,
          amount: parseFloat(p.amount.toString()),
        })),
      })),
      pagination: {
        page: pageNumber,
        limit: noLimit ? total : limitNumber,
        total,
        totalPages: noLimit ? 1 : Math.ceil(total / limitNumber),
      },
      statusCounts,
    });
  } catch (error) {
    console.error('Get orders error:', error);
    res.status(500).json({ error: 'Failed to get orders' });
  }
});

// Get single order
router.get('/:id', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.id as string },
      include: {
        items: {
          include: {
            product: { select: { images: true } },
          },
        },
        payments: true,
        user: {
          select: { id: true, name: true, email: true },
        },
        address: true,
      },
    });

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    // Check access: authenticated customers can only see their own orders
    if (req.user && req.user.role === 'CUSTOMER' && order.userId && order.userId !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    res.json({
      ...order,
      subtotal: parseFloat(order.subtotal.toString()),
      tax: parseFloat(order.tax.toString()),
      shipping: parseFloat(order.shipping.toString()),
      discount: parseFloat(order.discount.toString()),
      total: parseFloat(order.total.toString()),
      items: order.items.map(i => ({
        ...i,
        price: parseFloat(i.price.toString()),
        cost: parseFloat(i.cost.toString()),
        product: i.product
          ? {
              ...i.product,
              images: parseImages(i.product.images),
            }
          : i.product,
      })),
      payments: order.payments.map(p => ({
        ...p,
        amount: parseFloat(p.amount.toString()),
      })),
    });
  } catch (error) {
    console.error('Get order error:', error);
    res.status(500).json({ error: 'Failed to get order' });
  }
});

// Create order (online checkout)
router.post('/', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const {
      items,
      customerName,
      customerEmail,
      customerPhone,
      addressId,
      customerRut,
      deliveryMethod,
      shipping,
      shippingAddress,
      paymentMethod,
      notes,
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'No items in order' });
    }

    const hasInvalidItem = items.some((item: unknown) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return true;
      const orderItem = item as { productId?: unknown; quantity?: unknown };
      return typeof orderItem.productId !== 'string'
        || !orderItem.productId.trim()
        || !Number.isInteger(orderItem.quantity)
        || Number(orderItem.quantity) <= 0;
    });
    if (hasInvalidItem) {
      return res.status(400).json({ error: 'Cada producto debe incluir un ID y una cantidad entera mayor que cero' });
    }

    const presaleUser = req.user?.id
      ? await prisma.user.findUnique({
          where: { id: req.user.id },
          select: { id: true, presaleBanned: true },
        })
      : null;

    const savedAddress = addressId
      ? await prisma.address.findFirst({
          where: { id: addressId, userId: req.user?.id || '' },
        })
      : null;

    if (addressId && !savedAddress) {
      return res.status(404).json({ error: 'Saved address not found' });
    }

    // Validate and get product details
    const orderItems: any[] = [];
    let subtotal = 0;
    let discount = 0;
    let totalCost = 0;

    for (const item of items) {
      const product = await prisma.product.findUnique({
        where: { id: item.productId },
        include: {
          variants: true,
        },
      });

      if (!product) {
        return res.status(400).json({ error: `Product ${item.productId} not found` });
      }

      if (product.stock < item.quantity && !product.isPresale) {
        return res.status(400).json({
          error: `Insufficient stock for ${product.name}. Available: ${product.stock}`
        });
      }

      let reservedPresalePrice: number | null = null;
      if (product.isPresale) {
        if (!req.user?.id) {
          return res.status(401).json({ error: 'Debes iniciar sesión para comprar una preventa' });
        }

        if (presaleUser?.presaleBanned) {
          return res.status(403).json({ error: 'Tu cuenta está bloqueada para futuras preventas' });
        }

        const existingReservation = await prisma.presaleReservation.findUnique({
          where: { userId_productId_variantKey: { userId: req.user.id, productId: product.id, variantKey: item.variantId || '' } },
          select: { status: true, quantity: true, reservedPrice: true },
        });

        const hasNotifiedReservation = existingReservation?.status === 'NOTIFIED';

        if (!hasNotifiedReservation) {
          return res.status(400).json({ error: `${product.name}: Solo clientes notificados pueden pagar esta preventa` });
        }

        const activeReservedTotal = await prisma.presaleReservation.aggregate({
          where: {
            productId: product.id,
            status: { in: ['PENDING', 'NOTIFIED', 'PAID'] },
          },
          _sum: { quantity: true },
        });

        const unavailableReason = getPresaleUnavailableReason(product, new Date(), activeReservedTotal._sum.quantity ?? 0);
        if (
          unavailableReason &&
          !(
            hasNotifiedReservation &&
            (
              unavailableReason === 'No hay cupos disponibles para esta preventa' ||
              unavailableReason === 'Esta preventa ya venció'
            )
          )
        ) {
          return res.status(400).json({ error: `${product.name}: ${unavailableReason}` });
        }

        const requestedPresaleQuantity = getRequestedPresaleQuantity(
          items.filter((i: any) => (i.variantId || '') === (item.variantId || '')),
          product.id,
        );
        if (requestedPresaleQuantity > existingReservation.quantity) {
          return res.status(400).json({
            error: `${product.name}: Solo puedes comprar las ${existingReservation.quantity} unidad(es) reservadas`,
          });
        }
        if (product.presaleMaxQty && requestedPresaleQuantity > product.presaleMaxQty) {
          return res.status(400).json({
            error: `Max quantity for presale is ${product.presaleMaxQty}`
          });
        }

        reservedPresalePrice = existingReservation.reservedPrice
          ? parseFloat(existingReservation.reservedPrice.toString())
          : null;
      }

      let originalItemPrice = reservedPresalePrice ?? parseFloat(product.price.toString());
      let variantName = null;

      // Handle variant
      if (item.variantId) {
        const variant = product.variants.find(v => v.id === item.variantId);
        if (variant) {
          if (variant.condition && variant.paymentType) {
            variantName = getPresaleVariantLabel(variant.condition, variant.paymentType);
            const allowed = variant.paymentType === 'CASH' ? ['CASH'] : ['CREDIT', 'DEBIT', 'CARD'];
            const method = typeof paymentMethod === 'string' ? paymentMethod.toUpperCase() : '';
            if (!allowed.includes(method)) {
              return res.status(400).json({
                error: `${product.name} (${variantName}): ${variant.paymentType === 'CASH' ? 'solo se puede pagar en efectivo' : 'solo se puede pagar con tarjeta de crédito o débito'}`,
              });
            }
          } else {
            originalItemPrice = variant.price ? parseFloat(variant.price.toString()) : originalItemPrice;
            variantName = `${variant.name}: ${variant.options}`;
          }
        }
      } else if (product.isPresale && product.variants.some(v => v.condition)) {
        return res.status(400).json({ error: `${product.name}: selecciona la variante reservada` });
      }

      const pricing = calculateProductPricing(
        originalItemPrice,
        product.discountPercent,
        product.isPresale,
      );
      const itemPrice = pricing.discountedPrice;
      subtotal += pricing.originalPrice * item.quantity;
      discount += pricing.discountAmount * item.quantity;

      orderItems.push({
        productId: product.id,
        variantId: item.variantId || null,
        name: product.name,
        sku: product.sku,
        price: itemPrice,
        cost: parseFloat(product.cost.toString()),
        quantity: item.quantity,
        variantName,
      });
    }

    // Calculate totals
    // Los precios ya incluyen IVA (19%). Se extrae el IVA del subtotal.
    const discountedSubtotal = subtotal - discount;
    const tax = Math.round(discountedSubtotal * 19 / 119 * 100) / 100; // IVA débito (incluido en precio)
    const shippingCost = shipping?.cost || 0;
    const total = subtotal + shippingCost - discount; // IVA ya incluido, no se suma

    // Create order
    const order = await prisma.order.create({
      data: {
        orderNumber: generateOrderNumber(),
        userId: req.user?.id || null,
        customerName,
        customerEmail,
        customerPhone,
        customerRut: customerRut || null,
        addressId: savedAddress?.id || null,
        deliveryMethod: deliveryMethod || null,
        shippingStreet: savedAddress?.street || shippingAddress?.street,
        shippingCity: savedAddress?.city || shippingAddress?.city,
        shippingState: savedAddress?.state || shippingAddress?.state,
        shippingZip: savedAddress?.zipCode || shippingAddress?.zipCode,
        shippingCountry: savedAddress?.country || shippingAddress?.country,
        subtotal,
        tax,
        shipping: shippingCost,
        discount,
        total,
        status: 'PENDING',
        source: 'ONLINE',
        notes: notes || null,
        items: {
          create: orderItems,
        },
      },
      include: {
        items: true,
      },
    });

    const normalizedPaymentMethod =
      typeof paymentMethod === 'string' ? paymentMethod.toUpperCase() : '';

    if (normalizedPaymentMethod === 'TRANSFER' || normalizedPaymentMethod === 'CASH') {
      await prisma.payment.create({
        data: {
          orderId: order.id,
          method: normalizedPaymentMethod,
          status: 'PENDING',
          amount: total,
        },
      });
    }

    // Los métodos manuales (efectivo/transferencia) no tienen un flujo automático de
    // rechazo, por lo que se confirman como pagados de inmediato. El pago con tarjeta
    // se confirma más tarde (en notifyOrderProcessing) solo si Getnet lo aprueba, para
    // no dejar la reserva marcada como PAID si el pago termina siendo rechazado.
    const isManualPayment = normalizedPaymentMethod === 'TRANSFER' || normalizedPaymentMethod === 'CASH';

    // Deduct stock / handle presale reservations
    for (const item of orderItems) {
      const product = await prisma.product.findUnique({ where: { id: item.productId }, select: { isPresale: true } });
      if (product?.isPresale) {
        const userId = req.user?.id;

        if (userId && isManualPayment) {
          await prisma.presaleReservation.upsert({
            where: { userId_productId_variantKey: { userId, productId: item.productId, variantKey: item.variantId || '' } },
            update: {
              status: 'PAID',
              paidAt: new Date(),
              cancelledAt: null,
              cancellationReason: null,
              cancelledBy: null,
            },
            create: { userId, productId: item.productId, variantKey: item.variantId || '', status: 'PAID', paidAt: new Date() },
          });
        }
      } else {
        await prisma.product.update({
          where: { id: item.productId },
          data: { stock: { decrement: item.quantity } },
        });
      }
    }

    const orderResponse = {
      ...order,
      subtotal: parseFloat(order.subtotal.toString()),
      tax: parseFloat(order.tax.toString()),
      shipping: parseFloat(order.shipping.toString()),
      discount: parseFloat(order.discount.toString()),
      total: parseFloat(order.total.toString()),
      items: order.items.map(i => ({
        ...i,
        price: parseFloat(i.price.toString()),
        cost: parseFloat(i.cost.toString()),
      })),
    };

    // Emails (non-blocking)
    sendOrderConfirmationEmail(orderResponse).catch(() => {});
    sendNewOrderAdminEmail(orderResponse).catch(() => {});

    res.status(201).json(orderResponse);
  } catch (error) {
    console.error('Create order error:', error);
    res.status(500).json({ error: 'Failed to create order' });
  }
});

// Update order status
// Delete single order (admin only)
router.delete('/:id', authenticate, requireRole('ADMIN'), async (req: AuthRequest, res) => {
  try {
    const id = req.params.id as string;

    const order = await prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    await prisma.order.delete({ where: { id } });

    await prisma.auditLog.create({
      data: {
        action: 'DELETE_ORDER',
        entity: 'Order',
        entityIds: order.orderNumber,
        performedBy: req.user?.email ?? 'unknown',
        metadata: JSON.stringify({ total: order.total, status: order.status, deletedAt: new Date().toISOString() }),
      },
    });

    res.json({ message: 'Order deleted' });
  } catch (error) {
    console.error('Delete order error:', error);
    res.status(500).json({ error: 'Failed to delete order' });
  }
});

class OrderItemPriceError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

router.patch('/:id/items/:itemId/price', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  const { price, expectedPrice, expectedUpdatedAt } = req.body ?? {};
  const updatedAt = typeof expectedUpdatedAt === 'string' ? new Date(expectedUpdatedAt) : null;
  if (typeof price !== 'number' || !Number.isSafeInteger(price) || price < 1 ||
      typeof expectedPrice !== 'number' || !Number.isFinite(expectedPrice) || expectedPrice < 0 ||
      !updatedAt || !Number.isFinite(updatedAt.getTime())) {
    return res.status(400).json({ error: 'Ingresa un precio entero mayor o igual a $1 y recarga el pedido.' });
  }

  try {
    const id = req.params.id as string;
    const itemId = req.params.itemId as string;
    const total = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id }, include: { items: true } });
      if (!order) throw new OrderItemPriceError(404, 'Pedido no encontrado.');
      const item = order.items.find((entry) => entry.id === itemId);
      if (!item) throw new OrderItemPriceError(404, 'Artículo no encontrado en este pedido.');
      if (order.updatedAt.getTime() !== updatedAt.getTime() || !item.price.equals(expectedPrice)) {
        throw new OrderItemPriceError(409, 'El pedido cambió. Recárgalo antes de volver a intentarlo.');
      }

      const subtotal = order.items.reduce(
        (sum, entry) => sum.plus((entry.id === itemId ? new Prisma.Decimal(price) : entry.price).times(entry.quantity)),
        new Prisma.Decimal(0),
      );
      const nextTotal = subtotal.plus(order.shipping);
      if (nextTotal.lessThan(1)) throw new OrderItemPriceError(400, 'El total del pedido debe ser al menos $1.');
      const tax = order.source === 'ONLINE'
        ? subtotal.times(19).dividedBy(119).toDecimalPlaces(2)
        : new Prisma.Decimal(0);
      const updated = await tx.order.updateMany({
        where: { id, updatedAt },
        data: { subtotal, discount: 0, tax, total: nextTotal },
      });
      if (updated.count !== 1) throw new OrderItemPriceError(409, 'El pedido cambió. Recárgalo antes de volver a intentarlo.');
      const updatedItem = await tx.orderItem.updateMany({
        where: { id: itemId, orderId: id, price: expectedPrice, quantity: item.quantity },
        data: { price, finalPrice: price },
      });
      if (updatedItem.count !== 1) throw new OrderItemPriceError(409, 'El artículo cambió. Recarga el pedido antes de volver a intentarlo.');
      return nextTotal.toNumber();
    });
    return res.json({ total });
  } catch (error) {
    if (error instanceof OrderItemPriceError) return res.status(error.status).json({ error: error.message });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return res.status(409).json({ error: 'El pedido cambió. Recárgalo antes de volver a intentarlo.' });
    }
    console.error('Update order item price error:', error);
    return res.status(500).json({ error: 'No se pudo actualizar el precio del artículo.' });
  }
});

router.patch('/:id/total', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  const { total, expectedTotal } = req.body ?? {};
  if (typeof total !== 'number' || !Number.isSafeInteger(total) || total < 1 ||
      typeof expectedTotal !== 'number' || !Number.isFinite(expectedTotal) || expectedTotal < 0) {
    return res.status(400).json({ error: 'Ingresa un total válido en pesos enteros, mayor o igual a $1.' });
  }

  try {
    const id = req.params.id as string;
    const result = await prisma.order.updateMany({
      where: { id, total: expectedTotal },
      data: { total },
    });
    if (result.count === 0) {
      const order = await prisma.order.findUnique({ where: { id }, select: { id: true } });
      if (!order) return res.status(404).json({ error: 'Pedido no encontrado.' });
      return res.status(409).json({ error: 'El total del pedido cambió. Recarga el pedido antes de volver a intentarlo.' });
    }
    return res.json({ total });
  } catch (error) {
    console.error('Update order total error:', error);
    return res.status(500).json({ error: 'No se pudo actualizar el total del pedido.' });
  }
});

// Update order status
router.patch('/:id/status', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  try {
    const { status } = req.body;
    const id = req.params.id as string;

    const order = await prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    // Handle cancellation - return stock
    if (status === 'CANCELLED' && order.status !== 'CANCELLED') {
      for (const item of order.items) {
        await prisma.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        });
      }
    }

    const updated = await prisma.order.update({
      where: { id },
      data: { status },
      include: { items: true, payments: true },
    });

    const updatedResponse = {
      ...updated,
      subtotal: parseFloat(updated.subtotal.toString()),
      tax: parseFloat(updated.tax.toString()),
      shipping: parseFloat(updated.shipping.toString()),
      discount: parseFloat(updated.discount.toString()),
      total: parseFloat(updated.total.toString()),
      items: updated.items.map(i => ({
        ...i,
        price: parseFloat(i.price.toString()),
        cost: parseFloat(i.cost.toString()),
      })),
    };

    // Notificar al cliente del cambio de estado (si tiene email)
    if (updated.customerEmail && ['CONFIRMED','PROCESSING','SHIPPED','DELIVERED','CANCELLED'].includes(status)) {
      sendOrderStatusEmail(updatedResponse).catch(() => {});
    }

    res.json(updatedResponse);
  } catch (error) {
    console.error('Update order status error:', error);
    res.status(500).json({ error: 'Failed to update order status' });
  }
});

router.patch('/:id/payment-method', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  try {
    const id = req.params.id as string;
    const method = typeof req.body?.method === 'string' ? req.body.method.toUpperCase() : '';
    const allowedMethods = ['CARD', 'GETNET', 'CASH', 'TRANSFER'];

    if (!allowedMethods.includes(method)) {
      return res.status(400).json({ error: 'Invalid payment method' });
    }

    const order = await prisma.order.findUnique({
      where: { id },
      include: { payments: { orderBy: { createdAt: 'desc' } } },
    });

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.payments.length > 0) {
      await prisma.payment.update({
        where: { id: order.payments[0].id },
        data: {
          method,
          getnetPaymentId: null,
          getnetOrderId: null,
          getnetCheckoutUrl: null,
          cardLast4: null,
          cardBrand: null,
        },
      });
    } else {
      await prisma.payment.create({
        data: {
          orderId: id,
          method,
          status: 'PENDING',
          amount: order.total,
        },
      });
    }

    const updated = await prisma.order.findUnique({
      where: { id },
      include: { items: true, payments: true },
    });

    if (!updated) {
      return res.status(404).json({ error: 'Order not found' });
    }

    res.json({
      ...updated,
      subtotal: parseFloat(updated.subtotal.toString()),
      tax: parseFloat(updated.tax.toString()),
      shipping: parseFloat(updated.shipping.toString()),
      discount: parseFloat(updated.discount.toString()),
      total: parseFloat(updated.total.toString()),
      items: updated.items.map(i => ({
        ...i,
        price: parseFloat(i.price.toString()),
        cost: parseFloat(i.cost.toString()),
      })),
      payments: updated.payments.map(payment => ({
        ...payment,
        amount: parseFloat(payment.amount.toString()),
      })),
    });
  } catch (error) {
    console.error('Update order payment method error:', error);
    res.status(500).json({ error: 'Failed to update payment method' });
  }
});

router.patch('/:id/tracking', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  try {
    const id = req.params.id as string;
    const trackingNumber = typeof req.body?.trackingNumber === 'string' ? req.body.trackingNumber.trim() : '';
    const shippingCompany = typeof req.body?.shippingCompany === 'string' ? req.body.shippingCompany.trim() : '';

    const order = await prisma.order.findUnique({
      where: { id },
      include: { items: true, payments: true },
    });

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const nextStatus = trackingNumber && order.status === 'PROCESSING' ? 'SHIPPED' : order.status;
    const updated = await prisma.order.update({
      where: { id },
      data: {
        trackingNumber: trackingNumber || null,
        shippingCompany: shippingCompany || null,
        status: nextStatus,
      },
      include: { items: true, payments: true },
    });

    const updatedResponse = {
      ...updated,
      subtotal: parseFloat(updated.subtotal.toString()),
      tax: parseFloat(updated.tax.toString()),
      shipping: parseFloat(updated.shipping.toString()),
      discount: parseFloat(updated.discount.toString()),
      total: parseFloat(updated.total.toString()),
      items: updated.items.map(i => ({
        ...i,
        price: parseFloat(i.price.toString()),
        cost: parseFloat(i.cost.toString()),
      })),
      payments: updated.payments.map(p => ({
        ...p,
        amount: parseFloat(p.amount.toString()),
      })),
    };

    if (nextStatus !== order.status && nextStatus === 'SHIPPED') {
      sendOrderStatusEmail(updatedResponse).catch(() => {});
    }

    res.json(updatedResponse);
  } catch (error) {
    console.error('Update tracking error:', error);
    res.status(500).json({ error: 'Failed to update tracking' });
  }
});

router.post('/:id/request-review', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  try {
    const id = req.params.id as string;
    const order = await prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.status !== 'DELIVERED') {
      return res.status(400).json({ error: 'Review requests are only allowed for delivered orders' });
    }

    const reviewToken = order.reviewToken || randomBytes(24).toString('hex');
    await prisma.order.update({
      where: { id },
      data: {
        reviewToken,
        reviewRequestedAt: new Date(),
      },
    });

    const baseUrl = process.env.BASE_URL || process.env.FRONTEND_URL || 'http://localhost:3000';
    const reviewUrl = `${baseUrl.replace(/\/$/, '')}/review/${reviewToken}`;

    sendReviewRequestEmail({
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      items: order.items.map((item) => ({
        name: item.name,
        variantName: item.variantName,
        quantity: item.quantity,
        price: parseFloat(item.price.toString()),
      })),
    }, reviewUrl).catch(() => {});

    res.json({ message: 'Review request sent', reviewToken, reviewUrl });
  } catch (error) {
    console.error('Request review error:', error);
    res.status(500).json({ error: 'Failed to request review' });
  }
});

// Get user's orders
router.get('/my/orders', authenticate, async (req: AuthRequest, res) => {
  try {
    const orders = await prisma.order.findMany({
      where: { userId: req.user!.id },
      include: {
        items: {
          include: {
            product: { select: { images: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(orders.map(o => ({
      ...o,
      subtotal: parseFloat(o.subtotal.toString()),
      tax: parseFloat(o.tax.toString()),
      shipping: parseFloat(o.shipping.toString()),
      discount: parseFloat(o.discount.toString()),
      total: parseFloat(o.total.toString()),
      items: o.items.map(i => ({
        ...i,
        price: parseFloat(i.price.toString()),
        cost: parseFloat(i.cost.toString()),
      })),
    })));
  } catch (error) {
    console.error('Get my orders error:', error);
    res.status(500).json({ error: 'Failed to get orders' });
  }
});

export default router;
