import { Router } from 'express';
import { prisma } from '../index.js';
import { authenticate, requireRole, AuthRequest } from '../middleware/auth.js';
import { searchPriceCharting } from '../lib/priceCharting.js';
import { searchPokeWallet } from '../lib/pokeWalletProvider.js';
import { convertToClp, roundTo500 } from '../lib/exchangeRates.js';

const router = Router();

async function marketToClp(variant: { marketPrice: unknown; marketCurrency: string | null }): Promise<number | null> {
  const market = variant.marketPrice == null ? null : Number(variant.marketPrice);
  if (market == null || !Number.isFinite(market)) return null;
  const currency = (variant.marketCurrency || 'USD').toUpperCase();
  if (currency === 'CLP') return roundTo500(market);
  if (currency !== 'USD' && currency !== 'EUR') return null;
  return convertToClp(market, currency);
}

function suggestedPrice(productCost: number, actual: number | null, marketClp: number | null): number {
  if (marketClp != null) return roundTo500(marketClp);
  return roundTo500(actual ?? 0);
}

async function getReviewRows(filter: string) {
  const variants = await prisma.productVariant.findMany({
    where: { qualityCode: { not: null } },
    include: { product: true },
    orderBy: [{ product: { name: 'asc' } }, { qualityCode: 'asc' }],
  });

  const states = await prisma.priceReviewState.findMany({
    where: { variantId: { in: variants.map((variant) => variant.id) } },
  });
  const stateByVariant = new Map(states.map((state) => [state.variantId, state]));

  const rows = await Promise.all(variants.map(async (variant) => {
    const product = variant.product;
    const actual = variant.price == null ? Number(product.price) : Number(variant.price);
    const cost = Number(product.cost);
    const market = await marketToClp({ marketPrice: variant.marketPrice, marketCurrency: variant.marketCurrency });
    const suggested = suggestedPrice(cost, actual, market);
    const delta = actual > 0 ? ((suggested - actual) / actual) * 100 : 0;
    const state = stateByVariant.get(variant.id);
    const status = state?.status || 'PENDING';
    const resolved = status !== 'PENDING';
    const hasPrintedLabel = Boolean(variant.barcode || variant.sku);
    const labelPrice = state?.labelPrice != null ? Number(state.labelPrice) : actual;
    const labelNeedsReprint = state?.labelNeedsReprint ?? (hasPrintedLabel && status === 'ACCEPTED' && Number(state?.resolvedPrice ?? suggested) !== labelPrice);

    return {
      variantId: variant.id,
      productId: product.id,
      name: product.name,
      set: variant.options || null,
      state: variant.options ? String(variant.options).replace(/^\[|\]$/g, '').replaceAll('"', '') : null,
      stock: variant.stock,
      cost,
      actual,
      marketUSDCents: variant.marketCurrency === 'USD' && variant.marketPrice != null ? Math.round(Number(variant.marketPrice) * 100) : null,
      marketPrice: variant.marketPrice == null ? null : Number(variant.marketPrice),
      market,
      marketCurrency: variant.marketCurrency || null,
      marketUpdatedAt: variant.marketPriceUpdatedAt,
      suggested,
      delta: Math.round(delta * 10) / 10,
      hasPrintedLabel,
      labelPrice,
      labelNeedsReprint,
      status,
      resolved,
      resolvedPrice: state?.resolvedPrice == null ? null : Number(state.resolvedPrice),
      previousPrice: state?.previousPrice == null ? null : Number(state.previousPrice),
    };
  }));

  const filtered = rows.filter((row) => {
    if (filter === 'all') return true;
    if (filter === 'up') return row.delta >= 5 && !row.resolved;
    if (filter === 'down') return row.delta <= -5 && !row.resolved;
    if (filter === 'below_cost') return row.suggested < row.cost && !row.resolved;
    if (filter === 'labels') return row.labelNeedsReprint;
    return !row.resolved;
  });

  const pending = rows.filter((row) => !row.resolved);
  const counters = {
    review: pending.length,
    up: pending.filter((row) => row.delta >= 5).length,
    down: pending.filter((row) => row.delta <= -5).length,
    below_cost: pending.filter((row) => row.suggested < row.cost).length,
    labels: rows.filter((row) => row.labelNeedsReprint).length,
    all: rows.length,
  };

  return { rows: filtered, counters };
}

router.get('/review', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  const rawFilter = String(req.query.filter || 'review').toLowerCase();
  const filter = ['review', 'up', 'down', 'below_cost', 'labels', 'all'].includes(rawFilter) ? rawFilter : 'review';
  try {
    const result = await getReviewRows(filter);
    return res.json(result);
  } catch (error) {
    console.error('Price review failed:', error);
    return res.status(500).json({ error: 'No se pudo cargar la revisión de precios.' });
  }
});

async function resolveVariant(variantId: string, action: 'ACCEPTED' | 'KEPT' | 'MANUAL', resolvedPrice: number | null, req: AuthRequest) {
  const variant = await prisma.productVariant.findUnique({
    where: { id: variantId },
    include: { product: true },
  });
  if (!variant) throw Object.assign(new Error('Variante no encontrada.'), { status: 404 });

  const previousPrice = variant.price == null ? Number(variant.product.price) : Number(variant.price);
  const market = await marketToClp({ marketPrice: variant.marketPrice, marketCurrency: variant.marketCurrency });
  const suggested = suggestedPrice(Number(variant.product.cost), previousPrice, market);
  const finalPrice: number = action === 'MANUAL'
    ? Number(resolvedPrice)
    : action === 'ACCEPTED'
      ? suggested
      : previousPrice;
  if (action === 'MANUAL' && (!finalPrice || !Number.isFinite(finalPrice) || finalPrice <= 0)) {
    throw Object.assign(new Error('Ingresa un precio manual válido.'), { status: 400 });
  }
  if (action === 'ACCEPTED' && finalPrice < Number(variant.product.cost)) {
    throw Object.assign(new Error('No se puede aceptar una sugerencia bajo costo.'), { status: 409 });
  }

  const hasPrintedLabel = Boolean(variant.barcode || variant.sku);
  await prisma.$transaction(async (tx) => {
    await tx.productVariant.update({
      where: { id: variantId },
      data: { price: finalPrice },
    });
    await tx.priceReviewState.upsert({
      where: { variantId },
      create: {
        variantId,
        status: action,
        previousPrice,
        resolvedPrice: finalPrice,
        resolvedBy: req.user?.email || null,
        resolvedAt: new Date(),
        labelNeedsReprint: hasPrintedLabel && finalPrice !== previousPrice,
        labelPrice: previousPrice,
      },
      update: {
        status: action,
        previousPrice,
        resolvedPrice: finalPrice,
        resolvedBy: req.user?.email || null,
        resolvedAt: new Date(),
        labelNeedsReprint: hasPrintedLabel && finalPrice !== previousPrice,
        labelPrice: previousPrice,
      },
    });
    await tx.priceHistorySnapshot.create({
      data: {
        variantId,
        marketPrice: variant.marketPrice == null ? null : Number(variant.marketPrice),
        marketCurrency: variant.marketCurrency,
        salePrice: finalPrice,
        cost: Number(variant.product.cost),
      },
    });
  });

  return { variantId, status: action, previousPrice, resolvedPrice: finalPrice };
}

router.post('/:variantId/accept', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  try {
    return res.json(await resolveVariant(String(req.params.variantId), 'ACCEPTED', null, req));
  } catch (error: any) {
    return res.status(error.status || 500).json({ error: error.message || 'No se pudo aceptar el precio.' });
  }
});

router.post('/:variantId/keep', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  try {
    return res.json(await resolveVariant(String(req.params.variantId), 'KEPT', null, req));
  } catch (error: any) {
    return res.status(error.status || 500).json({ error: error.message || 'No se pudo mantener el precio.' });
  }
});

router.post('/:variantId/manual', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  try {
    const price = Number(req.body?.price);
    return res.json(await resolveVariant(String(req.params.variantId), 'MANUAL', price, req));
  } catch (error: any) {
    return res.status(error.status || 500).json({ error: error.message || 'No se pudo guardar el precio manual.' });
  }
});

router.post('/bulk', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).filter(Boolean) : [];
  const action = req.body?.action === 'KEEP' ? 'KEPT' : req.body?.action === 'ACCEPT' ? 'ACCEPTED' : null;
  if (!action) return res.status(400).json({ error: 'Acción masiva inválida.' });
  if (ids.length === 0) return res.status(400).json({ error: 'Selecciona al menos una variante.' });

  const rows = await getReviewRows('all');
  const eligible = rows.rows.filter((row) => ids.includes(row.variantId) && !row.resolved && (action !== 'ACCEPTED' || row.suggested >= row.cost));
  if (eligible.length === 0) return res.status(409).json({ error: 'No hay variantes elegibles para esta acción.' });

  let applied = 0;
  for (const row of eligible) {
    await resolveVariant(row.variantId, action, null, req);
    applied++;
  }
  return res.json({ applied, skipped: ids.length - applied });
});

router.post('/:variantId/undo', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  const variantId = String(req.params.variantId);
  const state = await prisma.priceReviewState.findUnique({ where: { variantId } });
  if (!state) return res.status(404).json({ error: 'La variante no tiene una resolución para deshacer.' });
  const previousPrice = state.previousPrice == null ? null : Number(state.previousPrice);
  await prisma.$transaction(async (tx) => {
    if (previousPrice != null) await tx.productVariant.update({ where: { id: variantId }, data: { price: previousPrice } });
    await tx.priceReviewState.delete({ where: { variantId } });
  });
  return res.json({ variantId, status: 'PENDING', previousPrice });
});

router.post('/labels/reprint', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  const ids = Array.isArray(req.body?.variantIds) ? req.body.variantIds.map(String).filter(Boolean) : [];
  if (ids.length === 0) return res.status(400).json({ error: 'Selecciona al menos una etiqueta.' });
  await prisma.priceReviewState.updateMany({
    where: { variantId: { in: ids }, labelNeedsReprint: true },
    data: { labelNeedsReprint: false },
  });
  return res.json({ printed: ids.length });
});

router.post('/sync', authenticate, requireRole('ADMIN', 'STAFF'), async (req: AuthRequest, res) => {
  const variantId = req.body?.variantId;
  if (variantId !== undefined && (typeof variantId !== 'string' || !variantId.trim())) {
    return res.status(400).json({ error: 'La variante seleccionada no es válida.' });
  }
  try {
  const variants = await prisma.productVariant.findMany({
    where: { qualityCode: { not: null }, ...(variantId ? { id: variantId } : {}) },
    include: { product: true },
  });
  if (variantId && variants.length === 0) return res.status(404).json({ error: 'Variante no encontrada.' });
  const token = process.env.PRICECHARTING_API_TOKEN?.trim();
  const pokeWalletKey = process.env.POKEWALLET_API_KEY?.trim();
  const pokeWalletBaseUrl = process.env.POKEWALLET_API_BASE_URL || 'https://api.pokewallet.io';
  let snapshots = 0;
  let failed = 0;
  let syncedVariantResult: { marketPrice: number | null; marketPriceClp: number | null; marketCurrency: string | null; marketUpdatedAt: string | null } | null = null;
    for (const variant of variants) {
      let marketPrice = variant.marketPrice == null ? null : Number(variant.marketPrice);
      let marketCurrency = variant.marketCurrency;

      if (token && variant.priceChartingId && variant.marketProvider !== 'POKEWALLET') {
        try {
          const candidates = await searchPriceCharting(variant.priceChartingId, token);
          const match = candidates.find((candidate) => candidate.id === variant.priceChartingId);
          if (match?.loosePriceCents != null) {
            marketPrice = match.loosePriceCents / 100;
            marketCurrency = 'USD';
            const marketUpdatedAt = new Date();
            const priceClp = await convertToClp(marketPrice, 'USD');
            await prisma.productVariant.update({
              where: { id: variant.id },
              data: { marketPrice, marketCurrency, marketPriceUpdatedAt: marketUpdatedAt, marketProvider: 'PRICECHARTING', ...(priceClp != null ? { price: priceClp } : {}) },
            });
            if (variantId) syncedVariantResult = { marketPrice, marketPriceClp: priceClp, marketCurrency, marketUpdatedAt: marketUpdatedAt.toISOString() };
          } else {
            failed++;
          }
        } catch {
          failed++;
        }
      } else if (variant.marketProvider === 'POKEWALLET' && pokeWalletKey && variant.marketExternalId) {
        try {
          if (!variant.marketSearchQuery || !variant.marketSearchGame) {
            if (variantId) return res.status(409).json({ error: 'Vuelve a vincular la variante con PokéWallet para habilitar la sincronización.' });
            failed++;
            continue;
          }
          const candidates = await searchPokeWallet(variant.marketSearchGame, variant.marketSearchQuery, pokeWalletKey, pokeWalletBaseUrl);
          const match = candidates.find((candidate) => candidate.id === variant.marketExternalId);
          if (match?.marketPrice != null && match.currency) {
            marketPrice = match.marketPrice;
            marketCurrency = match.currency;
            const marketUpdatedAt = new Date();
            const priceClp = await convertToClp(marketPrice, marketCurrency as 'USD' | 'EUR' | 'CLP');
            await prisma.productVariant.update({
              where: { id: variant.id },
              data: { marketPrice, marketCurrency, marketPriceUpdatedAt: marketUpdatedAt, marketProvider: 'POKEWALLET', marketExternalId: match.id, ...(priceClp != null ? { price: priceClp } : {}) },
            });
            if (variantId) syncedVariantResult = { marketPrice, marketPriceClp: priceClp, marketCurrency, marketUpdatedAt: marketUpdatedAt.toISOString() };
          } else {
            failed++;
          }
        } catch {
          failed++;
        }
      } else if (variantId) {
        return res.status(400).json({ error: 'La variante no tiene un proveedor vinculado y configurado para sincronizar.' });
      }

      await prisma.priceHistorySnapshot.create({
        data: {
          variantId: variant.id,
          marketPrice,
          marketCurrency,
          salePrice: variant.price == null ? Number(variant.product.price) : Number(variant.price),
          cost: Number(variant.product.cost),
        },
      });
      snapshots++;
    }
  if (variantId && failed) return res.status(502).json({ error: 'No se pudo obtener el precio del proveedor. El precio existente no cambió.' });
  return res.json({ synced: snapshots, partial: failed > 0, failed, ...(syncedVariantResult ?? {}) });
  } catch (error) {
    console.error('Price synchronization failed:', error);
    return res.status(500).json({ error: 'No se pudo sincronizar los precios.' });
  }
});

router.get('/:variantId/history', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  const days = Math.min(365, Math.max(1, Number(req.query.days || 90) || 90));
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const variantId = String(req.params.variantId);
  const variant = await prisma.productVariant.findUnique({ where: { id: variantId }, include: { product: true } });
  if (!variant) return res.status(404).json({ error: 'Variante no encontrada.' });

  const snapshots = await prisma.priceHistorySnapshot.findMany({
    where: { variantId, capturedAt: { gte: since } },
    orderBy: { capturedAt: 'asc' },
  });
  return res.json({
    history: snapshots.map((snapshot) => ({
      date: snapshot.capturedAt,
      market: snapshot.marketPrice == null ? null : Number(snapshot.marketPrice),
      salePrice: Number(snapshot.salePrice),
      cost: Number(snapshot.cost),
      currency: snapshot.marketCurrency,
    })),
  });
});

export default router;
