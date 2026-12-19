import { Router } from 'express';
import { prisma } from '../index.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { DEFAULT_TCG_QUALITIES, validateTcgQualities } from '../lib/tcgQualityConfig.js';
import { createTcgVariantSku } from '../lib/tcgVariantSku.js';
import { PriceChartingError, searchPriceCharting } from '../lib/priceCharting.js';
import { PokeWalletError, searchPokeWallet } from '../lib/pokeWalletProvider.js';
import { convertToClp, getClpRates, type SupportedCurrency } from '../lib/exchangeRates.js';

const router = Router();
const SETTINGS_KEY = 'tcg_quality_examples';

router.get('/exchange-rates', authenticate, requireRole('ADMIN', 'STAFF'), async (_req, res) => {
  try {
    return res.json({ rates: await getClpRates() });
  } catch {
    return res.status(502).json({ error: 'No se pudo obtener el tipo de cambio CLP.' });
  }
});

router.get('/pricecharting/search', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (query.length < 2 || query.length > 200) {
    return res.status(400).json({ error: 'Ingresa una búsqueda de entre 2 y 200 caracteres' });
  }
  if (!process.env.PRICECHARTING_API_TOKEN?.trim()) {
    return res.status(503).json({ error: 'PriceCharting no está configurado. Contacta al administrador.' });
  }
  try {
    const candidates = await searchPriceCharting(query, process.env.PRICECHARTING_API_TOKEN);
    return res.json({ candidates });
  } catch (error) {
    if (!(error instanceof PriceChartingError)) console.error('PriceCharting search failed');
    return res.status(502).json({ error: error instanceof PriceChartingError ? error.message : 'No se pudo buscar en PriceCharting.' });
  }
});

router.get('/pokewallet/search', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const game = typeof req.query.game === 'string' ? req.query.game.trim() : '';
  if (query.length < 2 || query.length > 200) {
    return res.status(400).json({ error: 'Ingresa una búsqueda de entre 2 y 200 caracteres' });
  }
  if (!game) {
    return res.status(400).json({ error: 'Selecciona el juego TCG' });
  }
  if (!process.env.POKEWALLET_API_KEY?.trim()) {
    return res.status(503).json({ error: 'PokéWallet no está configurado. Agrega POKEWALLET_API_KEY en el servidor.' });
  }
  try {
    const candidates = await searchPokeWallet(
      game,
      query,
      process.env.POKEWALLET_API_KEY,
      process.env.POKEWALLET_API_BASE_URL || 'https://api.pokewallet.io',
    );
    return res.json({ candidates });
  } catch (error) {
    if (!(error instanceof PokeWalletError)) console.error('PokéWallet search failed');
    return res.status(502).json({ error: error instanceof PokeWalletError ? error.message : 'No se pudo buscar en PokéWallet.' });
  }
});

router.put('/products/:productId/variants/:variantId/pokewallet', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  const externalId: unknown = req.body?.externalId;
  if (externalId !== null && (typeof externalId !== 'string' || !externalId.trim() || externalId.trim().length > 256)) {
    return res.status(400).json({ error: 'El ID externo de PokéWallet no es válido' });
  }
  const searchQuery = typeof req.body?.searchQuery === 'string' ? req.body.searchQuery.trim() : '';
  const searchGame = typeof req.body?.searchGame === 'string' ? req.body.searchGame.trim() : '';
  if (externalId !== null && (searchQuery.length < 2 || searchQuery.length > 200 || !['pokemon', 'one-piece', 'mtg', 'yugioh', 'lorcana', 'star-wars-unlimited'].includes(searchGame))) {
    return res.status(400).json({ error: 'Busca nuevamente el producto en PokéWallet antes de vincularlo.' });
  }
  try {
    const updated = await prisma.productVariant.updateMany({
      where: { id: String(req.params.variantId), productId: String(req.params.productId), qualityCode: { not: null } },
      data: {
        marketProvider: externalId === null ? null : 'POKEWALLET',
        marketExternalId: externalId === null ? null : String(externalId).trim(),
        marketSearchQuery: externalId === null ? null : searchQuery,
        marketSearchGame: externalId === null ? null : searchGame,
      },
    });
    if (!updated.count) return res.status(404).json({ error: 'Variante TCG no encontrada' });
    return res.json({ provider: 'POKEWALLET', externalId });
  } catch (error) {
    console.error('Update PokéWallet mapping failed');
    return res.status(500).json({ error: 'No se pudo guardar la vinculación con PokéWallet' });
  }
});

router.get('/products/:productId/variants/:variantId/market-price', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  try {
    const variant = await prisma.productVariant.findFirst({
      where: { id: String(req.params.variantId), productId: String(req.params.productId), qualityCode: { not: null } },
      select: {
        id: true,
        marketProvider: true,
        marketExternalId: true,
        marketPrice: true,
        marketCurrency: true,
        marketPriceUpdatedAt: true,
        priceChartingId: true,
      },
    });
    if (!variant) return res.status(404).json({ error: 'Variante TCG no encontrada' });

    const history = await prisma.tcgMarketPriceHistory.findMany({
      where: { variantId: variant.id },
      orderBy: { capturedAt: 'desc' },
      take: 50,
    });

    const marketPrice = variant.marketPrice ? Number(variant.marketPrice) : null;
    const marketCurrency = (variant.marketCurrency || 'USD').toUpperCase() as SupportedCurrency;
    const priceClp = marketPrice == null ? null : await convertToClp(marketPrice, marketCurrency);
    return res.json({
      market: {
        provider: variant.marketProvider,
        externalId: variant.marketExternalId,
        priceChartingId: variant.priceChartingId,
        price: marketPrice,
        priceClp,
        currency: marketCurrency,
        updatedAt: variant.marketPriceUpdatedAt,
      },
      history: history.map((entry) => ({
        ...entry,
        marketPrice: Number(entry.marketPrice),
      })),
    });
  } catch (error) {
    console.error('Get TCG market price failed');
    return res.status(500).json({ error: 'No se pudo obtener el precio de mercado' });
  }
});

router.put('/products/:productId/variants/:variantId/market-price', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  const marketPrice = Number(req.body?.marketPrice);
  const currency = String(req.body?.currency || 'USD').toUpperCase();
  const externalId = typeof req.body?.externalId === 'string' && req.body.externalId.trim()
    ? req.body.externalId.trim()
    : null;

  if (!Number.isFinite(marketPrice) || marketPrice <= 0) {
    return res.status(400).json({ error: 'El precio de mercado debe ser mayor a cero' });
  }
  if (!['USD', 'EUR', 'CLP'].includes(currency)) {
    return res.status(400).json({ error: 'La moneda debe ser USD, EUR o CLP' });
  }

  try {
    const variant = await prisma.productVariant.findFirst({
      where: { id: String(req.params.variantId), productId: String(req.params.productId), qualityCode: { not: null } },
      select: { id: true, marketProvider: true, marketExternalId: true },
    });
    if (!variant) return res.status(404).json({ error: 'Variante TCG no encontrada' });

    const updatedAt = new Date();
    const priceClp = await convertToClp(marketPrice, currency as SupportedCurrency);
    await prisma.$transaction(async (tx) => {
      await tx.productVariant.update({
        where: { id: variant.id },
        data: {
          marketProvider: variant.marketProvider === 'POKEWALLET' || variant.marketProvider === 'PRICECHARTING'
            ? variant.marketProvider
            : 'MANUAL',
          marketExternalId: externalId ?? variant.marketExternalId,
          marketPrice,
          marketCurrency: currency,
          marketPriceUpdatedAt: updatedAt,
          ...(priceClp != null ? { price: priceClp } : {}),
        },
      });
      await tx.tcgMarketPriceHistory.create({
        data: {
          variantId: variant.id,
          provider: 'MANUAL',
          externalId,
          marketPrice,
          currency,
          sourceStatus: 'MANUAL',
          capturedAt: updatedAt,
        },
      });
    });

    return res.json({
      market: {
        provider: variant.marketProvider === 'POKEWALLET' || variant.marketProvider === 'PRICECHARTING'
          ? variant.marketProvider
          : 'MANUAL',
        externalId: externalId ?? variant.marketExternalId,
        price: marketPrice,
        priceClp,
        currency,
        updatedAt,
      },
    });
  } catch (error) {
    console.error('Update TCG manual market price failed');
    return res.status(500).json({ error: 'No se pudo guardar el precio de mercado' });
  }
});

router.put('/products/:productId/variants/:variantId/pricecharting', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  const priceChartingId: unknown = req.body?.priceChartingId;
  if (priceChartingId !== null && (typeof priceChartingId !== 'string' || !/^\d{1,32}$/.test(priceChartingId))) {
    return res.status(400).json({ error: 'El ID de PriceCharting debe ser numérico' });
  }
  try {
    const updated = await prisma.productVariant.updateMany({
      where: { id: String(req.params.variantId), productId: String(req.params.productId), qualityCode: { not: null } },
      data: priceChartingId === null
        ? { priceChartingId }
        : { priceChartingId, marketProvider: 'PRICECHARTING', marketExternalId: null, marketSearchQuery: null, marketSearchGame: null },
    });
    if (!updated.count) return res.status(404).json({ error: 'Variante TCG no encontrada' });
    return res.json({ priceChartingId });
  } catch {
    console.error('Update PriceCharting mapping failed');
    return res.status(500).json({ error: 'No se pudo guardar la vinculación' });
  }
});

async function getActiveQuality(qualityCode: unknown) {
  if (typeof qualityCode !== 'string') return null;
  const rows = await prisma.$queryRawUnsafe<Array<{ value: string }>>(
    'SELECT value FROM site_settings WHERE key = ? LIMIT 1',
    SETTINGS_KEY,
  ).catch(() => []);
  if (!rows[0]) return DEFAULT_TCG_QUALITIES.find((quality) => quality.code === qualityCode && quality.active) ?? null;

  try {
    const qualities = validateTcgQualities(JSON.parse(rows[0].value));
    return qualities?.find((quality) => quality.code === qualityCode && quality.active) ?? null;
  } catch {
    return null;
  }
}

function parseVariant(variant: any) {
  return {
    ...variant,
    options: (() => { try { return JSON.parse(variant.options); } catch { return [variant.options]; } })(),
    price: variant.price === null ? null : Number(variant.price),
  };
}

router.get('/public/products/:productId/variants', async (req, res) => {
  try {
    const productId = String(req.params.productId);
    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, status: true },
    });
    if (!product || product.status === 'ARCHIVED' || product.status === 'HIDDEN') {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }

    const variants = await prisma.productVariant.findMany({
      where: { productId, qualityCode: { not: null } },
      orderBy: { qualityCode: 'asc' },
    });
    return res.json({ variants: variants.map(parseVariant).filter((variant) => variant.stock >= 0) });
  } catch (error) {
    console.error('Get public TCG variants error:', error);
    return res.status(500).json({ error: 'No se pudieron cargar las variantes TCG' });
  }
});

router.get('/products/:productId/variants', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  try {
    const productId = String(req.params.productId);
    const variants = await prisma.productVariant.findMany({
      where: { productId, qualityCode: { not: null } },
      orderBy: { qualityCode: 'asc' },
    });
    return res.json({ variants: variants.map(parseVariant) });
  } catch (error) {
    console.error('Get TCG variants error:', error);
    return res.status(500).json({ error: 'No se pudieron cargar las variantes TCG' });
  }
});

router.post('/products/:productId/variants', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  try {
    const productId = String(req.params.productId);
    const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true, sku: true, price: true } });
    if (!product) return res.status(404).json({ error: 'Producto no encontrado' });

    const quality = await getActiveQuality(req.body?.qualityCode);
    if (!quality) return res.status(400).json({ error: 'Selecciona una calidad activa configurada' });

    const price = req.body?.price === undefined ? Number(product.price) : Number(req.body.price);
    const stock = Number(req.body?.stock);
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
    if ((req.body?.price !== undefined && typeof req.body.price !== 'number') || !Number.isFinite(price) || price <= 0) return res.status(400).json({ error: 'La variante debe tener un precio válido' });
    if (!Number.isInteger(stock) || stock < 0) return res.status(400).json({ error: 'El stock debe ser un entero igual o mayor que cero' });
    if (!imageUrl.startsWith('/uploads/products/')) return res.status(400).json({ error: 'Sube una foto real del ejemplar' });

    const sku = createTcgVariantSku(product.sku, quality.code);
    const duplicateSku = await prisma.product.findUnique({ where: { sku }, select: { id: true } });
    if (duplicateSku) return res.status(409).json({ error: 'El SKU generado ya pertenece a un producto' });

    const variant = await prisma.productVariant.create({
      data: {
        productId,
        name: 'Calidad',
        options: JSON.stringify([quality.name]),
        qualityCode: quality.code,
        sku,
        barcode: sku,
        barcodeFormat: 'CODE128',
        imageUrl,
        price,
        stock,
      },
    });

    return res.status(201).json({ variant: parseVariant(variant) });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return res.status(409).json({ error: 'Ya existe una variante con esta calidad o SKU' });
    }
    console.error('Create TCG variant error:', error);
    return res.status(500).json({ error: 'No se pudo crear la variante TCG' });
  }
});

router.put('/products/:productId/variants/:variantId', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  try {
    const productId = String(req.params.productId);
    const variantId = String(req.params.variantId);
    const current = await prisma.productVariant.findFirst({
      where: { id: variantId, productId, qualityCode: { not: null } },
      include: { product: { select: { sku: true, price: true } } },
    });
    if (!current) return res.status(404).json({ error: 'Variante TCG no encontrada' });

    const quality = await getActiveQuality(req.body?.qualityCode ?? current.qualityCode);
    if (!quality) return res.status(400).json({ error: 'Selecciona una calidad activa configurada' });
    const price = req.body?.price === undefined
      ? (current.price == null ? Number(current.product.price) : Number(current.price))
      : Number(req.body.price);
    const stock = Number(req.body?.stock);
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
    if ((req.body?.price !== undefined && typeof req.body.price !== 'number') || !Number.isFinite(price) || price <= 0) return res.status(400).json({ error: 'La variante debe tener un precio válido' });
    if (!Number.isInteger(stock) || stock < 0) return res.status(400).json({ error: 'El stock debe ser un entero igual o mayor que cero' });
    if (!imageUrl.startsWith('/uploads/products/')) return res.status(400).json({ error: 'Sube una foto real del ejemplar' });

    const sku = quality.code === current.qualityCode ? current.sku : createTcgVariantSku(current.product.sku, quality.code);
    const duplicateProduct = await prisma.product.findUnique({ where: { sku: sku || '' }, select: { id: true } });
    if (duplicateProduct) return res.status(409).json({ error: 'El SKU generado ya pertenece a un producto' });

    const variant = await prisma.productVariant.update({
      where: { id: variantId },
      data: {
        name: 'Calidad',
        options: JSON.stringify([quality.name]),
        qualityCode: quality.code,
        sku,
        barcode: sku,
        barcodeFormat: 'CODE128',
        imageUrl,
        price,
        stock,
      },
    });
    return res.json({ variant: parseVariant(variant) });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return res.status(409).json({ error: 'Ya existe una variante con esta calidad o SKU' });
    }
    console.error('Update TCG variant error:', error);
    return res.status(500).json({ error: 'No se pudo actualizar la variante TCG' });
  }
});

router.delete('/products/:productId/variants/:variantId', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  try {
    const productId = String(req.params.productId);
    const variantId = String(req.params.variantId);
    const variant = await prisma.productVariant.findFirst({
      where: { id: variantId, productId, qualityCode: { not: null } },
      include: { _count: { select: { orderItems: true, cartItems: true } } },
    });
    if (!variant) return res.status(404).json({ error: 'Variante TCG no encontrada' });
    if (variant._count.orderItems > 0 || variant._count.cartItems > 0) {
      return res.status(409).json({ error: 'No se puede eliminar: la variante ya está en pedidos o carritos' });
    }
    await prisma.productVariant.delete({ where: { id: variantId } });
    return res.json({ deleted: true });
  } catch (error) {
    console.error('Delete TCG variant error:', error);
    return res.status(500).json({ error: 'No se pudo eliminar la variante TCG' });
  }
});

export default router;
