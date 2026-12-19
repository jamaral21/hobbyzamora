import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({
  product: { findUnique: vi.fn(), create: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock('../index.js', () => ({ prisma: database }));
vi.mock('../middleware/auth.js', () => ({
  authenticate: (_req: unknown, _res: unknown, next: () => void) => next(),
  optionalAuth: (_req: unknown, _res: unknown, next: () => void) => next(),
  requireRole: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

describe('product creation response', () => {
  afterEach(() => vi.restoreAllMocks());

  it('returns images and variant options as arrays, like the update endpoint', async () => {
    database.product.findUnique.mockResolvedValue(null);
    database.product.create.mockResolvedValue({
      id: 'product-1', sku: 'CARD-1', name: 'Carta', category: 'Pokémon TCG',
      price: 12000, cost: 0, stock: 0, discountPercent: 0,
      images: '["/uploads/products/card.jpg"]',
      variants: [{ id: 'variant-1', options: '["Near Mint"]', price: 12000 }],
    });
    database.$transaction.mockImplementation(async (callback) => callback(database));
    const { default: router } = await import('./products.js');
    const app = express();
    app.use(express.json());
    app.use('/products', router);
    const server = app.listen(0);
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind');
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sku: 'CARD-1', name: 'Carta', category: 'Pokémon TCG', price: 12000, cost: 0, stock: 0, images: ['/uploads/products/card.jpg'] }),
      });
      expect(response.status).toBe(201);
      const body = await response.json();
      expect(body.images).toEqual(['/uploads/products/card.jpg']);
      expect(body.variants[0].options).toEqual(['Near Mint']);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
