import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({
  productVariant: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  priceReviewState: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    upsert: vi.fn(),
    delete: vi.fn(),
    updateMany: vi.fn(),
  },
  priceHistorySnapshot: {
    create: vi.fn(),
    findMany: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock('../index.js', () => ({ prisma: database }));
vi.mock('../middleware/auth.js', () => ({
  authenticate: (req: any, _res: unknown, next: () => void) => {
    req.user = { id: 'staff-1', email: 'staff@example.invalid', role: 'STAFF' };
    next();
  },
  requireRole: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  process.env.POS_USD_CLP_RATE = '1000';
  database.priceReviewState.findMany.mockResolvedValue([]);
  database.priceReviewState.findUnique.mockResolvedValue(null);
  database.priceReviewState.upsert.mockResolvedValue({});
  database.priceReviewState.updateMany.mockResolvedValue({ count: 1 });
  database.priceHistorySnapshot.findMany.mockResolvedValue([]);
  database.priceHistorySnapshot.create.mockResolvedValue({});
  database.productVariant.findMany.mockResolvedValue([
    {
      id: 'variant-1',
      stock: 4,
      qualityCode: 'NM',
      options: '["Near Mint"]',
      barcode: 'SKU-1',
      sku: 'SKU-1',
      price: 5000,
      marketPrice: 10,
      marketCurrency: 'USD',
      marketPriceUpdatedAt: new Date(),
      product: { id: 'product-1', name: 'Charizard', cost: 6000, price: 7000 },
    },
  ]);
  database.productVariant.findUnique.mockResolvedValue({
    id: 'variant-1',
    price: 5000,
    barcode: 'SKU-1',
    sku: 'SKU-1',
    marketPrice: 10,
    marketCurrency: 'USD',
    product: { id: 'product-1', name: 'Charizard', cost: 6000, price: 7000 },
  });
  database.productVariant.update.mockResolvedValue({});
  database.$transaction.mockImplementation(async (callback: (tx: any) => unknown) => callback(database));
});

afterEach(() => vi.restoreAllMocks());

async function createApp() {
  vi.resetModules();
  const { default: router } = await import('./prices.js');
  const app = express();
  app.use(express.json());
  app.use('/prices', router);
  const server = app.listen(0);
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind');
  return { server, base: `http://127.0.0.1:${address.port}/prices` };
}

describe('HOB-37 price review', () => {
  it('calculates review rows and identifies below-cost suggestions', async () => {
    const { server, base } = await createApp();
    try {
      const response = await fetch(`${base}/review?filter=review`);
      expect(response.status).toBe(200);
      const result = await response.json();
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]).toMatchObject({
        variantId: 'variant-1',
        cost: 6000,
        actual: 5000,
        marketUSDCents: 1000,
        suggested: 10000,
        status: 'PENDING',
      });
      expect(result.counters.review).toBe(1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('blocks accepting a below-cost suggestion', async () => {
    database.productVariant.findUnique.mockResolvedValue({
      id: 'variant-1',
      price: 4000,
      barcode: 'SKU-1',
      sku: 'SKU-1',
      marketPrice: 5,
      marketCurrency: 'USD',
      product: { id: 'product-1', name: 'Charizard', cost: 6000, price: 7000 },
    });
    const { server, base } = await createApp();
    try {
      const response = await fetch(`${base}/variant-1/accept`, { method: 'POST' });
      expect(response.status).toBe(409);
      expect(database.productVariant.update).not.toHaveBeenCalled();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('keeps a price and records history without changing the catalog to another suggestion', async () => {
    const { server, base } = await createApp();
    try {
      const response = await fetch(`${base}/variant-1/keep`, { method: 'POST' });
      expect(response.status).toBe(200);
      expect(database.priceReviewState.upsert).toHaveBeenCalledOnce();
      expect(database.productVariant.update).toHaveBeenCalledWith({
        where: { id: 'variant-1' },
        data: { price: 5000 },
      });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('returns 90-day snapshot history', async () => {
    database.priceHistorySnapshot.findMany.mockResolvedValue([
      { capturedAt: new Date('2026-12-01'), marketPrice: 10, marketCurrency: 'USD', salePrice: 5000, cost: 6000 },
    ]);
    const { server, base } = await createApp();
    try {
      const response = await fetch(`${base}/variant-1/history?days=90`);
      expect(response.status).toBe(200);
      const result = await response.json();
      expect(result.history).toHaveLength(1);
      expect(result.history[0]).toMatchObject({ market: 10, salePrice: 5000, cost: 6000, currency: 'USD' });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('bulk accept excludes below-cost variants', async () => {
    database.productVariant.findMany.mockResolvedValue([
      {
        id: 'variant-1', stock: 4, qualityCode: 'NM', options: '["Near Mint"]', barcode: 'SKU-1', sku: 'SKU-1', price: 4000,
        marketPrice: 5, marketCurrency: 'USD', marketPriceUpdatedAt: new Date(),
        product: { id: 'product-1', name: 'Charizard', cost: 6000, price: 7000 },
      },
    ]);
    const { server, base } = await createApp();
    try {
      const response = await fetch(`${base}/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: ['variant-1'], action: 'ACCEPT' }),
      });
      expect(response.status).toBe(409);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
