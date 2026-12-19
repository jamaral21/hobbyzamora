import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({
  product: { findUnique: vi.fn() },
  productVariant: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  $queryRawUnsafe: vi.fn(),
}));
vi.mock('../index.js', () => ({ prisma: database }));
vi.mock('../middleware/auth.js', () => ({
  authenticate: (_req: unknown, _res: unknown, next: () => void) => next(),
  requireRole: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

describe('TCG variant prices', () => {
  let server: ReturnType<ReturnType<typeof express>['listen']>;
  let url: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    database.$queryRawUnsafe.mockResolvedValue([]);
    database.product.findUnique.mockImplementation(async ({ where }: { where: { id?: string } }) =>
      where.id ? { id: 'product-1', sku: 'CARD-1', price: 5000 } : null);
    database.productVariant.create.mockImplementation(async ({ data }) => ({ id: 'variant-1', ...data }));
    database.productVariant.findFirst.mockResolvedValue({
      id: 'variant-1', qualityCode: 'NM', sku: 'CARD-1-NM', price: 7500,
      product: { sku: 'CARD-1', price: 5000 },
    });
    database.productVariant.update.mockImplementation(async ({ data }) => ({ id: 'variant-1', ...data }));
    database.productVariant.updateMany.mockResolvedValue({ count: 1 });
    const { default: router } = await import('./tcgVariants.js');
    const app = express();
    app.use(express.json());
    app.use('/tcg', router);
    server = app.listen(0);
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind');
    url = `http://127.0.0.1:${address.port}/tcg/products/product-1/variants`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const request = (url: string, method: string, body: object) => fetch(url, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const draft = { qualityCode: 'NM', stock: 1, imageUrl: '/uploads/products/card.jpg' };

  it('saves an explicit price and keeps the existing inherited-price behavior', async () => {
    expect((await request(url, 'POST', { ...draft, price: 7500 })).status).toBe(201);
    expect(database.productVariant.create.mock.calls[0][0].data.price).toBe(7500);
    expect((await request(url, 'POST', draft)).status).toBe(201);
    expect(database.productVariant.create.mock.calls[1][0].data.price).toBe(5000);
    expect((await request(`${url}/variant-1`, 'PUT', { ...draft, price: 9000 })).status).toBe(200);
    expect(database.productVariant.update.mock.calls[0][0].data.price).toBe(9000);
    expect((await request(`${url}/variant-1`, 'PUT', draft)).status).toBe(200);
    expect(database.productVariant.update.mock.calls[1][0].data.price).toBe(7500);
    expect((await request(url, 'POST', { ...draft, price: 0 })).status).toBe(400);
    expect((await request(`${url}/variant-1`, 'PUT', { ...draft, price: '9000' })).status).toBe(400);
  });

  it('switches the provider when linking PriceCharting after PokéWallet', async () => {
    expect((await request(`${url}/variant-1/pricecharting`, 'PUT', { priceChartingId: '123' })).status).toBe(200);
    expect(database.productVariant.updateMany.mock.calls[0][0].data).toMatchObject({
      priceChartingId: '123', marketProvider: 'PRICECHARTING', marketExternalId: null,
      marketSearchQuery: null, marketSearchGame: null,
    });
  });
});
