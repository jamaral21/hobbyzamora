import { Router } from 'express';
import { prisma } from '../index.js';
import { getPresaleUnavailableReason, getRequestedPresaleQuantity } from '../lib/presaleUtils.js';
import { calculateProductPricing } from '../lib/productPricing.js';
import { isGetnetC2CConfigured } from '../lib/getnetC2CConfig.js';
import { parseGetnetC2CStatus } from '../lib/getnetC2CStatus.js';
import { buildGetnetC2CPayload, sanitizeGetnetC2CValue, type GetnetC2CAction } from '../lib/getnetC2CPayload.js';
import { authenticate, requireRole, AuthRequest } from '../middleware/auth.js';

const parseImages = (images: string): string[] => {
  try { return JSON.parse(images); } catch { return images ? [images] : []; }
};

const configuredMinimumMargin = Number(process.env.POS_MIN_MARGIN_PERCENT ?? '0');
const MIN_POS_MARGIN_PERCENT = Number.isFinite(configuredMinimumMargin) && configuredMinimumMargin >= 0
  ? configuredMinimumMargin
  : 0;
const getPOSFloorPrice = (cost: number) => Math.ceil(cost * (1 + MIN_POS_MARGIN_PERCENT / 100));
const marketRates: Record<string, number | null> = {
  CLP: 1,
  USD: Number(process.env.POS_USD_CLP_RATE) > 0 ? Number(process.env.POS_USD_CLP_RATE) : null,
  EUR: Number(process.env.POS_EUR_CLP_RATE) > 0 ? Number(process.env.POS_EUR_CLP_RATE) : null,
};
const marketPriceInClp = (price: number | null, currency: string | null) => {
  if (price == null || !currency) return null;
  const rate = marketRates[currency.toUpperCase()];
  return rate ? Math.round(price * rate) : null;
};

const formatPOSProduct = (product: any) => {
  const batchStock = product.inventoryBatches.reduce((sum: number, batch: { remaining: number }) => sum + batch.remaining, 0);
  const cost = Number(product.cost);

  return {
    id: product.id,
    sku: product.sku,
    name: product.name,
    category: product.category,
    ean: product.ean ?? null,
    price: parseFloat(product.price.toString()),
    discountPercent: product.discountPercent,
    cost,
    floorPrice: getPOSFloorPrice(cost),
    images: parseImages(product.images),
    isPresale: product.isPresale,
    stock: product.inventoryBatches.length > 0 ? batchStock : product.stock,
    variants: product.variants.map((variant: any) => ({
      id: variant.id,
      name: variant.name,
      options: (() => { try { return JSON.parse(variant.options); } catch { return [variant.options]; } })(),
      price: variant.price ? parseFloat(variant.price.toString()) : null,
      floorPrice: getPOSFloorPrice(cost),
      marketPrice: variant.marketPrice == null ? null : Number(variant.marketPrice),
      marketCurrency: variant.marketCurrency ?? null,
      marketPriceClp: marketPriceInClp(
        variant.marketPrice == null ? null : Number(variant.marketPrice),
        variant.marketCurrency ?? null,
      ),
      marketUpdatedAt: variant.marketPriceUpdatedAt?.toISOString?.() ?? null,
      priceChartingId: variant.priceChartingId ?? null,
      stock: variant.stock,
      sku: variant.sku,
      barcode: variant.barcode,
      barcodeFormat: variant.barcodeFormat,
      qualityCode: variant.qualityCode,
      imageUrl: variant.imageUrl,
      condition: variant.condition,
      paymentType: variant.paymentType,
    })),
  };
};

async function adjustPOSStock(item: { productId: string; variantId?: string | null; quantity: number }, direction: 'increment' | 'decrement') {
  const product = await prisma.product.findUnique({
    where: { id: item.productId },
    select: { isPresale: true },
  });
  if (!product || product.isPresale) return;

  const variant = item.variantId
    ? await prisma.productVariant.findFirst({
        where: { id: item.variantId, productId: item.productId, qualityCode: { not: null } },
        select: { id: true },
      })
    : null;

  if (variant) {
    await prisma.productVariant.update({
      where: { id: variant.id },
      data: { stock: { [direction]: item.quantity } },
    });
    return;
  }

  await prisma.product.update({
    where: { id: item.productId },
    data: { stock: { [direction]: item.quantity } },
  });
}

// Getnet POS Integrado (C2C) configuration
const GETNET_C2C_BASE_URL = process.env.GETNET_C2C_BASE_URL || 'https://api-uat-getnet-posintegrado.ione.cl';
const GETNET_C2C_CLIENT_ID = process.env.GETNET_C2C_CLIENT_ID || '';
const GETNET_C2C_CLIENT_SECRET = process.env.GETNET_C2C_CLIENT_SECRET || '';
const GETNET_C2C_TERMINAL_ID = process.env.GETNET_C2C_TERMINAL_ID || '';
const GETNET_C2C_BRANCH_ID = Number(process.env.GETNET_C2C_BRANCH_ID || '0');
const GETNET_C2C_SERIAL_NUMBER = process.env.GETNET_C2C_SERIAL_NUMBER || '';
const GETNET_C2C_WEBHOOK = process.env.GETNET_C2C_WEBHOOK || '';
const GETNET_C2C_EMPLOYEE_ID = Number(process.env.GETNET_C2C_EMPLOYEE_ID || '1');
const GETNET_C2C_CONFIG = {
  clientId: GETNET_C2C_CLIENT_ID,
  clientSecret: GETNET_C2C_CLIENT_SECRET,
  terminalId: GETNET_C2C_TERMINAL_ID,
  branchId: GETNET_C2C_BRANCH_ID,
  serialNumber: GETNET_C2C_SERIAL_NUMBER,
};

type GetnetPosCommandResult = {
  raw: any;
  posTxId: string;
};

let getnetC2CTokenCache: { token: string; expiresAt: number } | null = null;

function extractGetnetToken(payload: any): string {
  const candidates = [
    payload?.token,
    payload?.access_token,
    payload?.accessToken,
    payload?.data?.token,
    payload?.data?.access_token,
    payload?.data?.accessToken,
    payload?.result?.token,
  ];

  const token = candidates.find((value) => typeof value === 'string' && value.trim().length > 0);
  if (!token) {
    throw new Error('No fue posible obtener token de autenticacion de Getnet C2C.');
  }

  return token;
}

async function readResponseBody(response: Response): Promise<{ parsed: any; rawText: string }> {
  const rawText = await response.text();
  let parsed: any = null;

  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = rawText;
    }
  }

  return { parsed, rawText };
}

function extractGetnetPosTxId(payload: any): string | null {
  const candidates = [
    payload?.idPosTxs,
    payload?.idpostxs,
    payload?.idPostxs,
    payload?.id,
    payload?.data?.idPosTxs,
    payload?.data?.idPostxs,
    payload?.data?.idpostxs,
    payload?.data?.id,
    payload?.data?.response?.idPosTxs,
    payload?.data?.response?.id,
    payload?.response?.idPosTxs,
    payload?.response?.id,
    payload?.response?.operationId,
    payload?.data?.response?.operationId,
    payload?.data?.operationId,
    payload?.operationId,
    payload?.transactionId,
    payload?.data?.transactionId,
  ];

  const match = candidates.find((value) => value !== undefined && value !== null && String(value).trim().length > 0);
  return match !== undefined ? String(match) : null;
}

async function getGetnetC2CToken(): Promise<string> {
  const now = Date.now();
  if (getnetC2CTokenCache && now < getnetC2CTokenCache.expiresAt) {
    return getnetC2CTokenCache.token;
  }

  const body = new URLSearchParams({
    clientId: GETNET_C2C_CLIENT_ID,
    clientSecret: GETNET_C2C_CLIENT_SECRET,
  });

  const response = await fetch(`${GETNET_C2C_BASE_URL}/api/postxs/auth`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  const { parsed: authJson, rawText } = await readResponseBody(response);

  if (!response.ok) {
    console.error('Getnet C2C auth error:', { status: response.status, body: rawText, payload: authJson });
    throw new Error(`Getnet C2C rechazo la autenticacion. Detalle: ${rawText || 'sin cuerpo'}`);
  }

  const token = extractGetnetToken(authJson);
  getnetC2CTokenCache = {
    token,
    expiresAt: now + (50 * 60 * 1000),
  };

  return token;
}

async function sendGetnetC2CCommand(path: string, payload: Record<string, unknown>): Promise<GetnetPosCommandResult> {
  const token = await getGetnetC2CToken();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);

  try {
    const response = await fetch(`${GETNET_C2C_BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const { parsed: json, rawText } = await readResponseBody(response);

    if (!response.ok) {
      console.error('Getnet C2C command error:', { path, status: response.status, body: rawText, payload: json });
      throw new Error(`Getnet C2C rechazo el comando enviado al POS. Detalle: ${rawText || 'sin cuerpo'}`);
    }

    const posTxId = extractGetnetPosTxId(json);
    if (!posTxId) {
      console.error('Getnet C2C command without idPosTxs:', { path, body: rawText, payload: json });
      throw new Error(`Getnet C2C no devolvio id de operacion. Respuesta: ${rawText || 'sin cuerpo'}`);
    }

    return { raw: json, posTxId };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Getnet C2C excedio el tiempo esperado de 90 segundos.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function queryGetnetC2COperation(posTxId: string): Promise<any> {
  const token = await getGetnetC2CToken();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);

  try {
    const response = await fetch(`${GETNET_C2C_BASE_URL}/api/PosTxs/${posTxId}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });

    const { parsed: json, rawText } = await readResponseBody(response);

    if (!response.ok) {
      console.error('Getnet C2C query error:', { posTxId, status: response.status, body: rawText, payload: json });
      throw new Error(`No fue posible consultar la operacion en Getnet C2C. Detalle: ${rawText || 'sin cuerpo'}`);
    }

    return json;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('La consulta a Getnet C2C excedio el tiempo esperado.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function resolveC2CFinalState(posTxId: string, attempts = 20, intervalMs = 3000): Promise<{
  operation: any;
  status: 'APPROVED' | 'DECLINED' | 'PENDING';
}> {
  let operation: any = null;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    operation = await queryGetnetC2COperation(posTxId);

    if (operation?.code === 0 || operation?.code === '0') {
      return { operation, status: 'DECLINED' };
    }

    if (operation?.code === 1 || operation?.code === '1') {
      return { operation, status: parseGetnetC2CStatus(operation) };
    }

    if (attempt < attempts - 1) {
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }

  return { operation, status: 'PENDING' };
}

async function recordC2COperationLog(data: {
  orderId?: string | null;
  orderNumber?: string | null;
  paymentId?: string | null;
  action: string;
  idPosTxs?: string | null;
  operationId?: string | null;
  saleType?: number | null;
  printOnPos?: boolean;
  request?: unknown;
  response?: unknown;
  status?: string;
  responseCode?: string | null;
  responseMessage?: string | null;
  errorMessage?: string | null;
}) {
  const sanitizedRequest = data.request ? JSON.stringify(sanitizeGetnetC2CValue(data.request)).slice(0, 20000) : null;
  const sanitizedResponse = data.response ? JSON.stringify(sanitizeGetnetC2CValue(data.response)).slice(0, 20000) : null;

  await prisma.getnetC2COperationLog.create({
    data: {
      orderId: data.orderId ?? null,
      orderNumber: data.orderNumber ?? null,
      paymentId: data.paymentId ?? null,
      action: data.action,
      idPosTxs: data.idPosTxs ?? null,
      operationId: data.operationId ?? null,
      saleType: data.saleType ?? null,
      printOnPos: data.printOnPos ?? false,
      requestJson: sanitizedRequest,
      responseJson: sanitizedResponse,
      status: data.status ?? 'PENDING',
      responseCode: data.responseCode ?? null,
      responseMessage: data.responseMessage?.slice(0, 500) ?? null,
      errorMessage: data.errorMessage?.slice(0, 500) ?? null,
    },
  });
}

const router = Router();

// Generate POS order number
function generatePOSOrderNumber(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `POS-${year}${month}${day}-${random}`;
}

// Get products for POS (optimized for quick search)
router.get('/products', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  try {
    const { search, category, ean, barcode } = req.query;
    const searchValue = String(search || '').trim();
    const rawCode = String((ean as string) || (barcode as string) || '').trim();
    const effectiveQuery = rawCode || searchValue;

    const where: any = {
      status: 'ACTIVE',
    };

    if (searchValue) {
      where.OR = [
        { name: { contains: searchValue } },
        { sku: { contains: searchValue } },
        { ean: { contains: searchValue } },
      ];
    }

    if (category) {
      where.category = category as string;
    }

    if (rawCode) {
      where.OR = [
        { sku: rawCode },
        { ean: rawCode },
      ];
    }

    const products = await prisma.product.findMany({
      where,
      include: {
        variants: true,
        inventoryBatches: {
          where: { remaining: { gt: 0 } },
          select: { remaining: true },
        },
      },
      take: 100,
      orderBy: { name: 'asc' },
    });

    const normalizedQuery = effectiveQuery.toLowerCase();
    const rankedProducts = products
      .map(formatPOSProduct)
      .sort((a, b) => {
        const score = (product: ReturnType<typeof formatPOSProduct>) => {
          if (!normalizedQuery) return 0;
          let total = 0;
          if (String(product.ean || '').toLowerCase() === normalizedQuery) total += 6;
          if (product.sku.toLowerCase() === normalizedQuery) total += 5;
          if (product.sku.toLowerCase().includes(normalizedQuery)) total += 2;
          if (product.name.toLowerCase().includes(normalizedQuery)) total += 1;
          return total;
        };

        return score(b) - score(a) || a.name.localeCompare(b.name, 'es');
      });

    res.json(rankedProducts);
  } catch (error) {
    console.error('Get POS products error:', error);
    res.status(500).json({ error: 'Failed to get products' });
  }
});

// Get products by EAN/SKU scan
router.get('/scan/:code', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  try {
    const code = (req.params.code as string).trim();
    const tcgVariant = await prisma.productVariant.findFirst({
      where: {
        qualityCode: { not: null },
        OR: [{ sku: code }, { barcode: code }],
      },
      include: {
        product: {
          include: {
            variants: true,
            inventoryBatches: {
              where: { remaining: { gt: 0 } },
              select: { remaining: true },
            },
          },
        },
      },
    });

    if (tcgVariant) {
      return res.json([{
        ...formatPOSProduct(tcgVariant.product),
        matchedVariantId: tcgVariant.id,
      }]);
    }

    const products = await prisma.product.findMany({
      where: {
        OR: [
          { sku: code },
          { sku: { contains: code } },
          { ean: code },
        ],
        status: 'ACTIVE',
      },
      include: {
        variants: true,
        inventoryBatches: {
          where: { remaining: { gt: 0 } },
          select: { remaining: true },
        },
      },
      orderBy: { name: 'asc' },
      take: 20,
    });

    if (products.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }

    const rankedProducts = products
      .map(formatPOSProduct)
      .sort((a, b) => {
        const exactA = Number(String(a.ean || '') === code) + Number(a.sku === code);
        const exactB = Number(String(b.ean || '') === code) + Number(b.sku === code);
        return exactB - exactA || a.name.localeCompare(b.name, 'es');
      });

    res.json(rankedProducts);
  } catch (error) {
    console.error('Scan product error:', error);
    res.status(500).json({ error: 'Failed to scan product' });
  }
});

router.get('/trade-in/pricecharting/:priceChartingId/stock', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  const priceChartingId = String(req.params.priceChartingId || '').trim();
  if (!/^\d{1,32}$/.test(priceChartingId)) return res.status(400).json({ error: 'ID de PriceCharting inválido.' });
  try {
    const variants = await prisma.productVariant.findMany({
      where: { priceChartingId, qualityCode: { not: null } },
      select: { stock: true },
    });
    return res.json({ stock: variants.reduce((sum, variant) => sum + variant.stock, 0) });
  } catch (error) {
    console.error('Get linked trade-in stock failed:', error);
    return res.status(500).json({ error: 'No se pudo consultar el stock vinculado.' });
  }
});

router.get('/trade-in/pokewallet/:externalId/stock', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  const externalId = String(req.params.externalId || '').trim();
  if (!externalId || externalId.length > 256) return res.status(400).json({ error: 'ID de PokéWallet inválido.' });
  try {
    const variants = await prisma.productVariant.findMany({
      where: { marketProvider: 'POKEWALLET', marketExternalId: externalId, qualityCode: { not: null } },
      select: { stock: true },
    });
    return res.json({ stock: variants.reduce((sum, variant) => sum + variant.stock, 0) });
  } catch {
    return res.status(500).json({ error: 'No se pudo consultar el stock vinculado.' });
  }
});

// Create POS sale
router.post('/sale', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  try {
    const {
      items,
      customerName = 'Walk-in Customer',
      customerEmail = '',
      customerPhone = '',
      customerId,
      paymentMethod,
      amountPaid,
      checkoutTotal,
      expectedTotal,
      preview,
      notes,
      saleType,
      printOnPos,
    } = req.body;

    if (!items || items.length === 0) {
      return res.status(400).json({ error: 'No items in sale' });
    }

    const getnetC2CConfigured = isGetnetC2CConfigured(GETNET_C2C_CONFIG);
    if (paymentMethod === 'CARD' && !getnetC2CConfigured) {
      return res.status(503).json({
        error: 'Getnet POS no está configurado correctamente. No se registró la venta.',
      });
    }

    const presaleCustomer = customerId
      ? await prisma.user.findUnique({
          where: { id: customerId },
          select: { id: true, presaleBanned: true },
        })
      : null;

    // Validate items and prepare order items
    const orderItems: any[] = [];
    let subtotal = 0;
    let discount = 0;

    for (const item of items) {
      const product = await prisma.product.findUnique({
        where: { id: item.productId },
        include: { variants: true },
      });

      if (!product) {
        return res.status(400).json({ error: `Product ${item.productId} not found` });
      }

      const selectedTcgVariant = item.variantId
        ? product.variants.find((variant) => variant.id === item.variantId && variant.qualityCode)
        : undefined;
      if (item.variantId && !product.variants.some((variant) => variant.id === item.variantId)) {
        return res.status(400).json({ error: `Variante no encontrada para ${product.name}` });
      }

      if (selectedTcgVariant && selectedTcgVariant.stock < item.quantity) {
        return res.status(400).json({
          error: `Stock insuficiente para ${product.name} (${selectedTcgVariant.qualityCode}). Disponible: ${selectedTcgVariant.stock}`,
        });
      }

      if (!selectedTcgVariant && product.stock < item.quantity && !product.isPresale) {
        return res.status(400).json({
          error: `Insufficient stock for ${product.name}. Available: ${product.stock}`
        });
      }

      let reservedPresalePrice: number | null = null;
      if (product.isPresale) {
        if (!customerId) {
          return res.status(400).json({ error: 'Las preventas en POS requieren un cliente asociado' });
        }

        if (!presaleCustomer) {
          return res.status(404).json({ error: 'Cliente no encontrado para la preventa' });
        }

        if (presaleCustomer.presaleBanned) {
          return res.status(403).json({ error: 'Este cliente está bloqueado para futuras preventas' });
        }

        const existingReservation = await prisma.presaleReservation.findUnique({
          where: { userId_productId_variantKey: { userId: customerId, productId: product.id, variantKey: item.variantId || '' } },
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
          return res.status(400).json({ error: `Max quantity for presale is ${product.presaleMaxQty}` });
        }

        reservedPresalePrice = existingReservation.reservedPrice
          ? parseFloat(existingReservation.reservedPrice.toString())
          : null;
      }

      const pricing = calculateProductPricing(
        reservedPresalePrice
          ?? (selectedTcgVariant?.price ? parseFloat(selectedTcgVariant.price.toString()) : parseFloat(product.price.toString())),
        product.discountPercent,
        product.isPresale,
      );
      const itemPrice = pricing.discountedPrice;
      subtotal += pricing.originalPrice * item.quantity;
      const finalPrice = item.finalPrice === undefined || item.finalPrice === null
        ? itemPrice
        : Number(item.finalPrice);
      if (product.isPresale && item.finalPrice != null && finalPrice !== itemPrice) {
        return res.status(400).json({ error: `No se puede modificar el precio unitario reservado de ${product.name}.` });
      }
      if (!Number.isSafeInteger(finalPrice) || finalPrice <= 0) {
        return res.status(400).json({ error: `Precio final inválido para ${product.name}` });
      }
      const allowedReasons = ['Cliente frecuente', 'Volumen', 'Condición', 'Competencia', 'Otro'];
      const reason = item.reason == null ? null : String(item.reason);
      if (reason !== null && !allowedReasons.includes(reason)) {
        return res.status(400).json({ error: `Motivo de negociación inválido para ${product.name}` });
      }
      discount += (pricing.discountAmount + itemPrice - finalPrice) * item.quantity;

      orderItems.push({
        productId: product.id,
        name: product.name,
        sku: selectedTcgVariant?.sku || product.sku,
        price: finalPrice,
        listPrice: pricing.originalPrice,
        finalPrice,
        reason,
        approvedBy: null,
        cost: parseFloat(product.cost.toString()),
        quantity: item.quantity,
        variantId: item.variantId || null,
        variantName: item.variantName || (selectedTcgVariant ? `Calidad: ${selectedTcgVariant.qualityCode}` : null),
      });
    }

    // Calculate totals (POS typically includes tax in price)
    const tax = 0; // Tax already included in displayed prices
    const calculatedTotal = subtotal - discount;
    if (preview === true) {
      return res.json({ total: calculatedTotal });
    }
    let total = calculatedTotal;
    if (checkoutTotal !== undefined || expectedTotal !== undefined) {
      if ((checkoutTotal !== undefined && (typeof checkoutTotal !== 'number' || !Number.isSafeInteger(checkoutTotal) || checkoutTotal < 1)) ||
          typeof expectedTotal !== 'number' || !Number.isFinite(expectedTotal) || expectedTotal <= 0) {
        return res.status(400).json({ error: 'Ingresa un total válido en pesos, mayor o igual a $1.' });
      }
      if (Math.abs(calculatedTotal - expectedTotal) > 0.001) {
        return res.status(409).json({ error: 'El total cambió en el servidor (por ejemplo, por el precio reservado de una preventa). Revisa la venta antes de cobrar.' });
      }
      if (checkoutTotal !== undefined && checkoutTotal > calculatedTotal) {
        return res.status(400).json({ error: 'El total ajustado no puede superar el total de la venta.' });
      }
      if (checkoutTotal !== undefined) {
        discount += calculatedTotal - checkoutTotal;
        total = checkoutTotal;
      }
      if (paymentMethod === 'CASH' && (typeof amountPaid !== 'number' || !Number.isFinite(amountPaid) || amountPaid < total)) {
        return res.status(400).json({ error: 'El monto recibido es insuficiente para cobrar la venta.' });
      }
    }

    // --- Getnet C2C card payment: create pending order and send command to POS terminal ---
    if (paymentMethod === 'CARD' && getnetC2CConfigured) {
      const orderNumber = generatePOSOrderNumber();

      const order = await prisma.order.create({
        data: {
          orderNumber,
          userId: customerId || null,
          customerName,
          customerEmail,
          customerPhone,
          subtotal,
          tax,
          shipping: 0,
          discount,
          total,
          status: 'PENDING',
          source: 'POS',
          notes,
          items: { create: orderItems },
          payments: {
            create: {
              method: 'GETNET_POS',
              status: 'PENDING',
              amount: total,
            },
          },
        },
        include: { items: true, payments: true },
      });

      const salePayload: Record<string, unknown> = {
        idTerminal: GETNET_C2C_TERMINAL_ID,
        idSucursal: GETNET_C2C_BRANCH_ID,
        serialNumber: GETNET_C2C_SERIAL_NUMBER,
        command: 100,
        amount: Math.round(total),
        ticketNumber: orderNumber,
        printOnPos: typeof printOnPos === 'boolean' ? printOnPos : false,
        saleType: Number.isInteger(saleType) && saleType >= 1 && saleType <= 6 ? saleType : 1,
        employeeId: GETNET_C2C_EMPLOYEE_ID,
        softwareName: 'HobbyZamora POS',
        softwareVersion: '1.0.0',
        customId: order.id,
      };

      if (GETNET_C2C_WEBHOOK) {
        salePayload.webhook = GETNET_C2C_WEBHOOK;
      }

      const saleCommand = await sendGetnetC2CCommand('/api/postxs/sale', salePayload);

      await prisma.payment.update({
        where: { id: order.payments[0].id },
        data: {
          getnetPaymentId: saleCommand.posTxId,
          getnetSaleType: Number.isInteger(saleType) && saleType >= 1 && saleType <= 6 ? saleType : 1,
          getnetPrintOnPos: typeof printOnPos === 'boolean' ? printOnPos : false,
          getnetCheckoutUrl: null,
        },
      });

      await recordC2COperationLog({
        orderId: order.id,
        orderNumber,
        paymentId: order.payments[0].id,
        action: 'SALE',
        idPosTxs: saleCommand.posTxId,
        saleType: Number.isInteger(saleType) && saleType >= 1 && saleType <= 6 ? saleType : 1,
        printOnPos: typeof printOnPos === 'boolean' ? printOnPos : false,
        request: salePayload,
        response: saleCommand.raw,
        status: 'PENDING',
      });

      // Deduct stock for non-presale items. Las reservas de preventa se marcan como
      // PAID recien cuando el terminal confirme la aprobacion (ver /pos/getnet/status),
      // para no dejarlas bloqueadas si el pago con tarjeta termina siendo rechazado.
      for (const item of orderItems) {
        await adjustPOSStock(item, 'decrement');
      }

      return res.status(201).json({
        ...order,
        orderNumber,
        subtotal: parseFloat(order.subtotal.toString()),
        discount: parseFloat(order.discount.toString()),
        total: parseFloat(order.total.toString()),
        change: 0,
        getnetOperationId: saleCommand.posTxId,
        paymentId: order.payments[0].id,
        items: order.items.map(i => ({
          ...i,
          price: parseFloat(i.price.toString()),
          cost: parseFloat(i.cost.toString()),
        })),
      });
    }

    // --- Standard payment (CASH / TRANSFER) ---
    const order = await prisma.order.create({
      data: {
        orderNumber: generatePOSOrderNumber(),
        userId: customerId || null,
        customerName,
        customerEmail,
        customerPhone,
        subtotal,
        tax,
        shipping: 0,
        discount,
        total,
        status: 'DELIVERED',
        source: 'POS',
        notes,
        items: {
          create: orderItems,
        },
        payments: {
          create: {
            method: paymentMethod || 'CASH',
            status: 'APPROVED',
            amount: total,
            paidAt: new Date(),
          },
        },
      },
      include: {
        items: true,
        payments: true,
      },
    });

    // Deduct stock / handle presale reservations (CASH/TRANSFER)
    for (const item of orderItems) {
      const product = await prisma.product.findUnique({ where: { id: item.productId }, select: { isPresale: true } });
      if (product?.isPresale) {
        if (customerId) {
          await prisma.presaleReservation.upsert({
            where: { userId_productId_variantKey: { userId: customerId, productId: item.productId, variantKey: item.variantId || '' } },
            update: {
              status: 'PAID',
              paidAt: new Date(),
              cancelledAt: null,
              cancellationReason: null,
              cancelledBy: null,
            },
            create: { userId: customerId, productId: item.productId, variantKey: item.variantId || '', status: 'PAID', paidAt: new Date() },
          });
        }
      } else {
        await adjustPOSStock(item, 'decrement');
      }
    }

    // Calculate change if cash payment
    const change = paymentMethod === 'CASH' && amountPaid ? amountPaid - total : 0;

    res.status(201).json({
      ...order,
      subtotal: parseFloat(order.subtotal.toString()),
      discount: parseFloat(order.discount.toString()),
      total: parseFloat(order.total.toString()),
      change: change > 0 ? Math.round(change * 100) / 100 : 0,
      items: order.items.map(i => ({
        ...i,
        price: parseFloat(i.price.toString()),
        cost: parseFloat(i.cost.toString()),
      })),
    });
  } catch (error) {
    console.error('Create POS sale error:', error);
    const message = error instanceof Error ? error.message : 'Failed to create sale';
    const statusCode = message.includes('Getnet C2C') ? 502 : 500;
    res.status(statusCode).json({ error: message });
  }
});

router.post('/convention-sale', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  try {
    const {
      items,
      payments,
      tradeIns,
      customerName = 'Walk-in Customer',
      customerEmail = '',
      customerPhone = '',
      customerId,
    } = req.body as {
      items?: Array<{ productId?: unknown; variantId?: unknown; quantity?: unknown; finalPrice?: unknown; reason?: unknown; variantName?: unknown }>;
      payments?: Array<{ method?: unknown; amount?: unknown }>;
      tradeIns?: Array<{ kind?: unknown; name?: unknown; value?: unknown; destination?: unknown; resalePrice?: unknown; photoUrl?: unknown }>;
      customerName?: string;
      customerEmail?: string;
      customerPhone?: string;
      customerId?: string;
    };

    if (!Array.isArray(items) || items.length === 0 || !Array.isArray(payments) || !Array.isArray(tradeIns)) {
      return res.status(400).json({ error: 'La venta requiere productos, pagos y artículos de intercambio válidos.' });
    }
    if (payments.some((payment) => payment.method === 'CARD' && Number(payment.amount) > 0)) {
      return res.status(409).json({ error: 'El pago mixto con tarjeta requiere completar la integración C2C.' });
    }
    if (payments.some((payment) => !['CASH', 'TRANSFER'].includes(String(payment.method)) || !Number.isSafeInteger(Number(payment.amount)) || Number(payment.amount) <= 0)) {
      return res.status(400).json({ error: 'Los pagos deben ser montos enteros positivos en efectivo o transferencia.' });
    }
    if (tradeIns.some((item) =>
      typeof item.kind !== 'string' || !item.kind.trim() ||
      typeof item.name !== 'string' || !item.name.trim() ||
      !Number.isSafeInteger(Number(item.value)) || Number(item.value) <= 0 ||
      !['inventory', 'personal'].includes(String(item.destination)) ||
      (item.destination === 'inventory' && !String(item.kind).startsWith('Carta TCG') && !String(item.kind).startsWith('Producto') && (!Number.isSafeInteger(Number(item.resalePrice)) || Number(item.resalePrice) <= 0)) ||
      (item.resalePrice !== undefined && (!Number.isSafeInteger(Number(item.resalePrice)) || Number(item.resalePrice) <= 0)) ||
      (item.photoUrl !== undefined && (typeof item.photoUrl !== 'string' || item.photoUrl.length > 2048))
    )) {
      return res.status(400).json({ error: 'Uno o más artículos de intercambio tienen datos inválidos.' });
    }

    const presaleCustomer = customerId
      ? await prisma.user.findUnique({ where: { id: customerId }, select: { id: true } })
      : null;
    if (customerId && !presaleCustomer) return res.status(404).json({ error: 'Cliente no encontrado.' });

    const orderItems: Array<Record<string, unknown> & { productId: string; variantId: string | null; quantity: number; finalPrice: number }> = [];
    let subtotal = 0;
    let discount = 0;

    for (const item of items) {
      if (typeof item.productId !== 'string' || !item.productId.trim() || !Number.isSafeInteger(item.quantity) || Number(item.quantity) <= 0) {
        return res.status(400).json({ error: 'Cada producto requiere un ID y una cantidad entera positiva.' });
      }

      const product = await prisma.product.findUnique({
        where: { id: item.productId },
        include: { variants: true },
      });
      if (!product) return res.status(404).json({ error: `Producto no encontrado: ${item.productId}` });
      if (product.isPresale) return res.status(400).json({ error: 'Las preventas no se pueden incluir en ventas de convención.' });

      const variant = item.variantId == null
        ? null
        : product.variants.find((candidate) => candidate.id === item.variantId);
      if (item.variantId != null && !variant) return res.status(400).json({ error: `Variante no encontrada para ${product.name}.` });
      const tcgVariant = variant?.qualityCode ? variant : null;
      const availableStock = tcgVariant ? tcgVariant.stock : product.stock;
      if (availableStock < Number(item.quantity)) {
        return res.status(400).json({ error: `Stock insuficiente para ${product.name}. Disponible: ${availableStock}` });
      }

      const basePrice = tcgVariant?.price != null ? Number(tcgVariant.price) : Number(product.price);
      const pricing = calculateProductPricing(basePrice, product.discountPercent, false);
      const listPrice = Math.round(pricing.originalPrice);
      const finalPrice = item.finalPrice == null ? Math.round(pricing.discountedPrice) : Number(item.finalPrice);
      if (!Number.isSafeInteger(finalPrice) || finalPrice <= 0) {
        return res.status(400).json({ error: `Precio final inválido para ${product.name}.` });
      }

      const reason = item.reason == null ? null : String(item.reason);
      if (reason !== null && !['Cliente frecuente', 'Volumen', 'Condición', 'Competencia', 'Otro'].includes(reason)) {
        return res.status(400).json({ error: `Motivo de negociación inválido para ${product.name}.` });
      }

      const quantity = Number(item.quantity);
      subtotal += listPrice * quantity;
      discount += (listPrice - finalPrice) * quantity;
      orderItems.push({
        productId: product.id,
        variantId: variant?.id ?? null,
        name: product.name,
        sku: tcgVariant?.sku || product.sku,
        price: finalPrice,
        listPrice,
        finalPrice,
        reason,
        approvedBy: null,
        cost: Number(product.cost),
        quantity,
        variantName: typeof item.variantName === 'string'
          ? item.variantName
          : tcgVariant ? `Calidad: ${tcgVariant.qualityCode}` : null,
      });
    }

    const total = Math.round(subtotal - discount);
    const tradeInTotal = tradeIns.reduce((sum, item) => sum + Number(item.value), 0);
    const paymentTotal = payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
    if (Math.round(total - tradeInTotal - paymentTotal) !== 0) {
      return res.status(422).json({ error: 'La venta no cuadra. Ajusta pagos o intercambio hasta dejar el saldo en $0.' });
    }

    const order = await prisma.$transaction(async (tx) => {
      const orderNumber = generatePOSOrderNumber();
      const catalogProductIds = new Map<number, string>();
      for (const [index, tradeIn] of tradeIns.entries()) {
        if (tradeIn.destination !== 'inventory') continue;
        const acquisitionCost = Number(tradeIn.value);
        const catalogProduct = await tx.product.create({
          data: {
            sku: `${orderNumber}-TI-${index + 1}`,
            name: String(tradeIn.name).trim(),
            description: `Recibido para venta en el intercambio ${orderNumber}. Precio de venta por revisar. Tipo: ${String(tradeIn.kind).trim()}.`,
            category: 'Intercambio',
            price: Number(tradeIn.resalePrice ?? acquisitionCost),
            cost: acquisitionCost,
            stock: 1,
            initialStock: 1,
            images: JSON.stringify(tradeIn.photoUrl ? [tradeIn.photoUrl] : []),
            status: 'DRAFT',
          },
          select: { id: true },
        });
        catalogProductIds.set(index, catalogProduct.id);
      }

      const created = await tx.order.create({
        data: {
          orderNumber,
          userId: customerId || null,
          customerName,
          customerEmail,
          customerPhone,
          subtotal,
          tax: 0,
          shipping: 0,
          discount,
          total,
          status: 'DELIVERED',
          source: 'POS',
          origin: 'convencion',
          notes: 'Venta de convención',
          items: { create: orderItems as any },
          payments: {
            create: payments.map((payment) => ({
              method: String(payment.method),
              status: 'APPROVED',
              amount: Number(payment.amount),
              paidAt: new Date(),
            })),
          },
          tradeIns: {
            create: tradeIns.map((item, index) => ({
              kind: String(item.kind).trim(),
              name: String(item.name).trim(),
              value: Number(item.value),
              destination: String(item.destination),
              ...(catalogProductIds.has(index) ? { catalogProductId: catalogProductIds.get(index) } : {}),
              resalePrice: item.resalePrice == null ? null : Number(item.resalePrice),
              photoUrl: typeof item.photoUrl === 'string' ? item.photoUrl : null,
            })),
          },
        },
        include: { items: true, payments: true, tradeIns: true },
      });

      for (const item of orderItems) {
        if (item.variantId) {
          const variantUpdate = await tx.productVariant.updateMany({
            where: { id: item.variantId, productId: item.productId, qualityCode: { not: null }, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } },
          });
          if (!variantUpdate.count) throw new Error(`Stock insuficiente para la variante de ${item.name}.`);
        } else {
          const productUpdate = await tx.product.updateMany({
            where: { id: item.productId, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } },
          });
          if (!productUpdate.count) throw new Error(`Stock insuficiente para ${item.name}.`);
        }
      }
      return created;
    });

    return res.status(201).json({
      ...order,
      subtotal: Number(order.subtotal),
      discount: Number(order.discount),
      total: Number(order.total),
      change: 0,
      items: order.items.map((item) => ({ ...item, price: Number(item.price), cost: Number(item.cost) })),
    });
  } catch (error) {
    console.error('Create convention POS sale error:', error);
    return res.status(500).json({ error: error instanceof Error ? error.message : 'No se pudo registrar la venta de convención.' });
  }
});

router.post('/convention-sale-legacy', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  try {
    const {
      items,
      payments,
      tradeIns,
      customerName = 'Walk-in Customer',
      customerEmail = '',
      customerPhone = '',
      customerId,
    } = req.body as {
      items?: Array<{ productId?: unknown; variantId?: unknown; quantity?: unknown; finalPrice?: unknown; reason?: unknown; variantName?: unknown }>;
      payments?: Array<{ method?: unknown; amount?: unknown }>;
      tradeIns?: Array<{ kind?: unknown; name?: unknown; value?: unknown; destination?: unknown; resalePrice?: unknown; photoUrl?: unknown }>;
      customerName?: string;
      customerEmail?: string;
      customerPhone?: string;
      customerId?: string;
    };

    if (!Array.isArray(items) || items.length === 0 || !Array.isArray(payments) || !Array.isArray(tradeIns)) {
      return res.status(400).json({ error: 'La venta requiere productos, pagos y artículos de intercambio válidos.' });
    }
    if (payments.some((payment) => payment.method === 'CARD' && Number(payment.amount) > 0)) {
      return res.status(409).json({ error: 'El pago mixto con tarjeta requiere completar la integración C2C.' });
    }
    if (payments.some((payment) => !['CASH', 'TRANSFER'].includes(String(payment.method)) || !Number.isSafeInteger(Number(payment.amount)) || Number(payment.amount) <= 0)) {
      return res.status(400).json({ error: 'Los pagos deben ser montos enteros positivos en efectivo o transferencia.' });
    }
    if (tradeIns.some((item) =>
      typeof item.kind !== 'string' || !item.kind.trim() ||
      typeof item.name !== 'string' || !item.name.trim() ||
      !Number.isSafeInteger(Number(item.value)) || Number(item.value) <= 0 ||
      !['inventory', 'personal'].includes(String(item.destination)) ||
      (item.resalePrice !== undefined && (!Number.isSafeInteger(Number(item.resalePrice)) || Number(item.resalePrice) <= 0)) ||
      (item.photoUrl !== undefined && (typeof item.photoUrl !== 'string' || item.photoUrl.length > 2048))
    )) {
      return res.status(400).json({ error: 'Uno o más artículos de intercambio tienen datos inválidos.' });
    }

    if (customerId) {
      const customer = await prisma.user.findUnique({ where: { id: customerId }, select: { id: true } });
      if (!customer) return res.status(404).json({ error: 'Cliente no encontrado.' });
    }

    const orderItems: Array<Record<string, unknown> & { productId: string; variantId: string | null; quantity: number; finalPrice: number }> = [];
    let subtotal = 0;
    let discount = 0;

    for (const item of items) {
      if (typeof item.productId !== 'string' || !item.productId.trim() || !Number.isSafeInteger(item.quantity) || Number(item.quantity) <= 0) {
        return res.status(400).json({ error: 'Cada producto requiere un ID y una cantidad entera positiva.' });
      }

      const product = await prisma.product.findUnique({ where: { id: item.productId }, include: { variants: true } });
      if (!product) return res.status(404).json({ error: `Producto no encontrado: ${item.productId}` });
      if (product.isPresale) return res.status(400).json({ error: 'Las preventas no se pueden incluir en ventas de convención.' });

      const variant = typeof item.variantId === 'string'
        ? product.variants.find((candidate) => candidate.id === item.variantId)
        : null;
      if (item.variantId != null && !variant) return res.status(400).json({ error: `Variante no encontrada para ${product.name}.` });
      const tcgVariant = variant?.qualityCode ? variant : null;
      const quantity = Number(item.quantity);
      const availableStock = tcgVariant ? tcgVariant.stock : product.stock;
      if (availableStock < quantity) {
        return res.status(409).json({ error: `Stock insuficiente para ${product.name}. Disponible: ${availableStock}` });
      }

      const basePrice = tcgVariant?.price != null ? Number(tcgVariant.price) : Number(product.price);
      const pricing = calculateProductPricing(basePrice, product.discountPercent, false);
      const listPrice = Math.round(pricing.originalPrice);
      const finalPrice = item.finalPrice == null ? Math.round(pricing.discountedPrice) : Number(item.finalPrice);
      if (!Number.isSafeInteger(finalPrice) || finalPrice <= 0) {
        return res.status(400).json({ error: `Precio final inválido para ${product.name}.` });
      }
      const reason = item.reason == null ? null : String(item.reason);
      if (reason !== null && !['Cliente frecuente', 'Volumen', 'Condición', 'Competencia', 'Otro'].includes(reason)) {
        return res.status(400).json({ error: `Motivo de negociación inválido para ${product.name}.` });
      }

      subtotal += listPrice * quantity;
      discount += (listPrice - finalPrice) * quantity;
      orderItems.push({
        productId: product.id,
        variantId: variant?.id ?? null,
        name: product.name,
        sku: tcgVariant?.sku || product.sku,
        price: finalPrice,
        listPrice,
        finalPrice,
        reason,
        approvedBy: null,
        cost: Number(product.cost),
        quantity,
        variantName: typeof item.variantName === 'string'
          ? item.variantName
          : tcgVariant ? `Calidad: ${tcgVariant.qualityCode}` : null,
      });
    }

    const total = Math.round(subtotal - discount);
    const tradeInTotal = tradeIns.reduce((sum, item) => sum + Number(item.value), 0);
    const paymentTotal = payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
    if (Math.round(total - tradeInTotal - paymentTotal) !== 0) {
      return res.status(422).json({ error: 'La venta no cuadra. Ajusta pagos o intercambio hasta dejar el saldo en $0.' });
    }

    const order = await prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          orderNumber: generatePOSOrderNumber(),
          userId: customerId || null,
          customerName,
          customerEmail,
          customerPhone,
          subtotal,
          tax: 0,
          shipping: 0,
          discount,
          total,
          status: 'DELIVERED',
          source: 'POS',
          origin: 'convencion',
          notes: 'Venta de convención',
          items: { create: orderItems as any },
          payments: {
            create: payments.map((payment) => ({
              method: String(payment.method),
              status: 'APPROVED',
              amount: Number(payment.amount),
              paidAt: new Date(),
            })),
          },
          tradeIns: {
            create: tradeIns.map((item) => ({
              kind: String(item.kind).trim(),
              name: String(item.name).trim(),
              value: Number(item.value),
              destination: String(item.destination),
              resalePrice: item.resalePrice == null ? null : Number(item.resalePrice),
              photoUrl: typeof item.photoUrl === 'string' ? item.photoUrl : null,
            })),
          },
        },
        include: { items: true, payments: true, tradeIns: true },
      });

      for (const item of orderItems) {
        const tcgVariant = item.variantId
          ? await tx.productVariant.findFirst({
              where: { id: item.variantId, productId: item.productId, qualityCode: { not: null } },
              select: { id: true },
            })
          : null;
        if (tcgVariant) {
          const updated = await tx.productVariant.updateMany({
            where: { id: tcgVariant.id, productId: item.productId, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } },
          });
          if (!updated.count) throw new Error(`Stock insuficiente para la variante de ${item.name}.`);
        } else {
          const updated = await tx.product.updateMany({
            where: { id: item.productId, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } },
          });
          if (!updated.count) throw new Error(`Stock insuficiente para ${item.name}.`);
        }
      }
      return created;
    });

    return res.status(201).json({
      ...order,
      subtotal: Number(order.subtotal),
      discount: Number(order.discount),
      total: Number(order.total),
      change: 0,
      items: order.items.map((item) => ({ ...item, price: Number(item.price), cost: Number(item.cost) })),
    });
  } catch (error) {
    console.error('Create convention POS sale error:', error);
    const message = error instanceof Error ? error.message : 'No se pudo registrar la venta de convención.';
    return res.status(message.startsWith('Stock insuficiente') ? 409 : 500).json({ error: message });
  }
});

router.post('/getnet/command', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  try {
    const {
      action,
      paymentId,
      orderId,
      printOnPos = false,
      operationId,
      authorizationCode,
      amount,
      idPosTxs,
      c2cMode,
    } = req.body as {
      action?: string;
      paymentId?: string;
      orderId?: string;
      printOnPos?: boolean;
      operationId?: number;
      authorizationCode?: string;
      amount?: number;
      idPosTxs?: string;
      c2cMode?: boolean;
    };

    const normalizedAction = String(action || '').toUpperCase() as GetnetC2CAction;
    const allowedActions = new Set<GetnetC2CAction>(['POLL', 'REFUND', 'CLOSE', 'DETAILS', 'RETURN', 'DUPLICATE', 'GET_TRANSACTION', 'C2C_MODE']);
    if (!allowedActions.has(normalizedAction)) {
      return res.status(400).json({ error: 'Acción C2C no soportada' });
    }

    let order = null as null | { id: string; orderNumber: string };
    let payment = null as null | { id: string; getnetPaymentId: string | null };

    if (paymentId) {
      const paymentResult = await prisma.payment.findUnique({
        where: { id: paymentId },
        select: { id: true, getnetPaymentId: true, order: { select: { id: true, orderNumber: true } } },
      });
      if (paymentResult) {
        payment = { id: paymentResult.id, getnetPaymentId: paymentResult.getnetPaymentId };
        order = { id: paymentResult.order.id, orderNumber: paymentResult.order.orderNumber };
      }
    } else if (orderId) {
      order = await prisma.order.findUnique({
        where: { id: orderId },
        select: { id: true, orderNumber: true },
      });
    }

    const basePayload: Record<string, unknown> = {
      idTerminal: GETNET_C2C_TERMINAL_ID,
      idSucursal: GETNET_C2C_BRANCH_ID,
      serialNumber: GETNET_C2C_SERIAL_NUMBER,
      printOnPos,
      customId: order?.id,
      softwareName: 'HobbyZamora POS',
      softwareVersion: '1.0.0',
    };

    let path = '';
    let payload: Record<string, unknown> = buildGetnetC2CPayload(normalizedAction as GetnetC2CAction, {
      idTerminal: GETNET_C2C_TERMINAL_ID,
      idSucursal: GETNET_C2C_BRANCH_ID,
      serialNumber: GETNET_C2C_SERIAL_NUMBER,
      printOnPos,
      customId: order?.id,
      softwareName: 'HobbyZamora POS',
      softwareVersion: '1.0.0',
    }, { operationId, authorizationCode, amount, idPosTxs, c2cMode });

    if (normalizedAction === 'POLL') {
      path = '/api/postxs/poll';
    } else if (normalizedAction === 'REFUND') {
      if (!Number.isInteger(operationId)) return res.status(400).json({ error: 'operationId es requerido' });
      path = '/api/postxs/refund';
    } else if (normalizedAction === 'CLOSE') {
      path = '/api/postxs/close';
      payload.command = 103;
    } else if (normalizedAction === 'DETAILS') {
      path = '/api/postxs/details';
      payload.command = 105;
    } else if (normalizedAction === 'RETURN') {
      if (typeof authorizationCode !== 'string' || !authorizationCode.trim()) {
        return res.status(400).json({ error: 'authorizationCode es requerido' });
      }
      if (!Number.isFinite(amount) || amount === undefined || amount <= 0) {
        return res.status(400).json({ error: 'amount debe ser mayor a cero' });
      }
      path = '/api/postxs/return';
      payload.authorizationCode = authorizationCode.trim();
      payload.amount = Math.round(amount);
    } else if (normalizedAction === 'DUPLICATE') {
      if (!Number.isInteger(operationId)) return res.status(400).json({ error: 'operationId es requerido' });
      path = '/api/postxs/duplicate';
      payload.operationId = operationId;
    } else if (normalizedAction === 'C2C_MODE') {
      if (typeof c2cMode !== 'boolean') return res.status(400).json({ error: 'c2cMode es requerido' });
      path = '/api/postxs/c2cmode';
    } else if (normalizedAction === 'GET_TRANSACTION') {
      if (!idPosTxs) return res.status(400).json({ error: 'idPosTxs es requerido' });
      path = '/api/PosTxs/get_transaction';
      payload.idPosTxs = Number(idPosTxs) || idPosTxs;
    }

    const command = await sendGetnetC2CCommand(path, payload);

    let finalOperation = command.raw;
    let finalStatus: 'APPROVED' | 'DECLINED' | 'PENDING' = 'PENDING';

    if (normalizedAction !== 'GET_TRANSACTION') {
      const resolved = await resolveC2CFinalState(command.posTxId);
      finalOperation = resolved.operation;
      finalStatus = resolved.status;
    } else {
      finalOperation = await queryGetnetC2COperation(command.posTxId);
      finalStatus = parseGetnetC2CStatus(finalOperation);
    }

    const nestedResponse = finalOperation?.data?.response ?? finalOperation?.response ?? finalOperation?.data ?? null;
    const responseCode = nestedResponse?.responseCode !== undefined && nestedResponse?.responseCode !== null
      ? String(nestedResponse.responseCode)
      : finalOperation?.errorCode !== undefined
        ? String(finalOperation.errorCode)
        : null;
    const responseMessage = typeof nestedResponse?.responseMessage === 'string'
      ? nestedResponse.responseMessage
      : typeof finalOperation?.message === 'string'
        ? finalOperation.message
        : null;

    await recordC2COperationLog({
      orderId: order?.id,
      orderNumber: order?.orderNumber,
      paymentId: payment?.id,
      action: normalizedAction,
      idPosTxs: command.posTxId,
      operationId: nestedResponse?.operationId !== undefined
        ? String(nestedResponse.operationId)
        : Number.isInteger(operationId)
          ? String(operationId)
          : null,
      printOnPos,
      request: payload,
      response: {
        initial: command.raw,
        final: finalOperation,
      },
      status: finalStatus,
      responseCode,
      responseMessage,
    });

    return res.json({
      action: normalizedAction,
      idPosTxs: command.posTxId,
      status: finalStatus,
      responseCode,
      responseMessage,
      getnet: {
        initial: command.raw,
        final: finalOperation,
      },
    });
  } catch (error) {
    console.error('Getnet C2C command operation error:', error);
    const message = error instanceof Error ? error.message : 'No fue posible ejecutar la operación C2C';
    res.status(message.includes('Getnet C2C') ? 502 : 500).json({ error: message });
  }
});

router.get('/getnet/operations', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  try {
    const paymentId = typeof req.query.paymentId === 'string' ? req.query.paymentId : undefined;
    const orderId = typeof req.query.orderId === 'string' ? req.query.orderId : undefined;
    const action = typeof req.query.action === 'string' ? req.query.action : undefined;
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));

    const logs = await prisma.getnetC2COperationLog.findMany({
      where: {
        ...(paymentId ? { paymentId } : {}),
        ...(orderId ? { orderId } : {}),
        ...(action ? { action } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    res.json({
      operations: logs.map((log) => ({
        ...log,
        requestJson: log.requestJson ? JSON.parse(log.requestJson) : null,
        responseJson: log.responseJson ? JSON.parse(log.responseJson) : null,
      })),
    });
  } catch (error) {
    console.error('Get C2C operations error:', error);
    res.status(500).json({ error: 'No se pudo obtener el historial C2C' });
  }
});

router.post('/getnet/status', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  try {
    const { paymentId } = req.body as { paymentId?: string };

    if (!paymentId) {
      return res.status(400).json({ error: 'paymentId is required' });
    }

    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: { order: { include: { items: true } } },
    });

    if (!payment || payment.order.source !== 'POS') {
      return res.status(404).json({ error: 'POS payment not found' });
    }

    if (payment.method !== 'GETNET_POS' || !payment.getnetPaymentId) {
      return res.status(400).json({ error: 'Payment is not a Getnet POS operation' });
    }

    if (payment.status === 'APPROVED') {
      return res.json({
        id: payment.id,
        status: payment.status,
        orderId: payment.orderId,
        orderStatus: payment.order.status,
      });
    }

    const operation = await queryGetnetC2COperation(payment.getnetPaymentId);
    const nestedResponse = operation?.data?.response ?? operation?.response ?? operation?.data ?? operation;
    const normalizedStatus = parseGetnetC2CStatus(operation);
    const responseCode = nestedResponse?.responseCode !== undefined && nestedResponse?.responseCode !== null
      ? String(nestedResponse.responseCode)
      : null;
    const responseMessage = typeof nestedResponse?.responseMessage === 'string'
      ? nestedResponse.responseMessage
      : typeof operation?.message === 'string'
        ? operation.message
        : null;
    const operationId = nestedResponse?.operationId !== undefined && nestedResponse?.operationId !== null
      ? String(nestedResponse.operationId)
      : null;

    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        getnetOperationId: operationId,
        getnetStatus: typeof operation?.status === 'string' ? operation.status : null,
        getnetResponseCode: responseCode,
        getnetResponseMessage: responseMessage,
        cardLast4: typeof nestedResponse?.last4Digits === 'string' ? nestedResponse.last4Digits : typeof nestedResponse?.last4Digits === 'number' ? String(nestedResponse.last4Digits) : null,
        cardBrand: typeof nestedResponse?.cardBrand === 'string' ? nestedResponse.cardBrand : null,
      },
    });

    await recordC2COperationLog({
      orderId: payment.orderId,
      orderNumber: payment.order.orderNumber,
      paymentId: payment.id,
      action: 'POLL_STATUS',
      idPosTxs: payment.getnetPaymentId,
      operationId,
      saleType: null,
      printOnPos: false,
      request: { idPosTxs: payment.getnetPaymentId },
      response: operation,
      status: normalizedStatus,
      responseCode,
      responseMessage,
    });

    if (normalizedStatus === 'APPROVED') {
      await prisma.$transaction(async (tx) => {
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: 'APPROVED',
            paidAt: payment.paidAt || new Date(),
          },
        });

        if (payment.order.status !== 'DELIVERED') {
          await tx.order.update({
            where: { id: payment.orderId },
            data: { status: 'DELIVERED' },
          });
        }

        if (payment.order.userId) {
          await tx.presaleReservation.updateMany({
            where: {
              userId: payment.order.userId,
              OR: payment.order.items.map((i) => ({ productId: i.productId, variantKey: i.variantId ?? '' })),
              status: 'NOTIFIED',
            },
            data: { status: 'PAID', paidAt: new Date() },
          });
        }
      });

      return res.json({
        id: payment.id,
        status: 'APPROVED',
        orderId: payment.orderId,
        orderStatus: 'DELIVERED',
        getnet: operation,
      });
    }

    if (normalizedStatus === 'DECLINED') {
      await prisma.$transaction(async (tx) => {
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'DECLINED' },
        });

        if (payment.order.status !== 'CANCELLED') {
          for (const item of payment.order.items) {
            const product = await tx.product.findUnique({
              where: { id: item.productId },
              select: { isPresale: true },
            });

            if (!product?.isPresale) {
              const tcgVariant = item.variantId
                ? await tx.productVariant.findFirst({
                    where: { id: item.variantId, productId: item.productId, qualityCode: { not: null } },
                    select: { id: true },
                  })
                : null;
              if (tcgVariant) {
                await tx.productVariant.update({
                  where: { id: tcgVariant.id },
                  data: { stock: { increment: item.quantity } },
                });
              } else {
                await tx.product.update({
                  where: { id: item.productId },
                  data: { stock: { increment: item.quantity } },
                });
              }
            }
          }

          await tx.order.update({
            where: { id: payment.orderId },
            data: { status: 'CANCELLED' },
          });
        }
      });

      return res.json({
        id: payment.id,
        status: 'DECLINED',
        orderId: payment.orderId,
        orderStatus: 'CANCELLED',
        getnet: operation,
      });
    }

    return res.json({
      id: payment.id,
      status: 'PENDING',
      orderId: payment.orderId,
      orderStatus: payment.order.status,
      getnet: operation,
    });
  } catch (error) {
    console.error('Getnet POS status error:', error);
    res.status(500).json({ error: 'No se pudo verificar estado de pago en terminal Getnet' });
  }
});

// Get today's POS sales
router.get('/today', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const sales = await prisma.order.findMany({
      where: {
        source: 'POS',
        createdAt: {
          gte: today,
          lt: tomorrow,
        },
      },
      include: {
        items: true,
        payments: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const totalSales = sales.reduce((sum, s) => sum + parseFloat(s.total.toString()), 0);
    const totalItems = sales.reduce((sum, s) => 
      sum + s.items.reduce((is, i) => is + i.quantity, 0), 0
    );

    res.json({
      sales: sales.map(s => ({
        ...s,
        subtotal: parseFloat(s.subtotal.toString()),
        total: parseFloat(s.total.toString()),
        items: s.items.map(i => ({
          ...i,
          price: parseFloat(i.price.toString()),
        })),
      })),
      summary: {
        count: sales.length,
        totalSales: Math.round(totalSales * 100) / 100,
        totalItems,
      },
    });
  } catch (error) {
    console.error('Get today sales error:', error);
    res.status(500).json({ error: 'Failed to get today sales' });
  }
});

// Get cash register summary
router.get('/register', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const payments = await prisma.payment.findMany({
      where: {
        createdAt: { gte: today },
        order: { source: 'POS' },
        status: 'APPROVED',
      },
    });

    const byMethod = payments.reduce((acc, p) => {
      const method = p.method;
      if (!acc[method]) {
        acc[method] = { count: 0, total: 0 };
      }
      acc[method].count++;
      acc[method].total += parseFloat(p.amount.toString());
      return acc;
    }, {} as Record<string, { count: number; total: number }>);

    const total = payments.reduce((sum, p) => sum + parseFloat(p.amount.toString()), 0);

    res.json({
      total: Math.round(total * 100) / 100,
      byMethod,
      transactionCount: payments.length,
    });
  } catch (error) {
    console.error('Get register error:', error);
    res.status(500).json({ error: 'Failed to get register' });
  }
});

export default router;
