import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({
  productVariant: { findMany: vi.fn() },
}));

vi.mock('../index.js', () => ({ prisma: database }));
vi.mock('../middleware/auth.js', () => ({
  authenticate: (req: any, _res: unknown, next: () => void) => {
    req.user = { id: 'staff-1', email: 'staff@example.invalid', role: 'STAFF' };
    next();
  },
  requireRole: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

describe('trade-in linked stock', () => {
  it('sums only stock linked to the exact PokéWallet ID', async () => {
    database.productVariant.findMany.mockResolvedValue([{ stock: 2 }, { stock: 1 }]);
    vi.resetModules();
    const { default: router } = await import('./pos.js');
    const app = express();
    app.use('/pos', router);
    const server = app.listen(0);
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind');
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/pos/trade-in/pokewallet/pk-123/stock`);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ stock: 3 });
      expect(database.productVariant.findMany).toHaveBeenCalledWith({
        where: { marketProvider: 'POKEWALLET', marketExternalId: 'pk-123', qualityCode: { not: null } },
        select: { stock: true },
      });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('sums stock only for variants linked to the exact PriceCharting ID', async () => {
    database.productVariant.findMany.mockResolvedValue([{ stock: 2 }, { stock: 1 }]);
    vi.resetModules();
    const { default: router } = await import('./pos.js');
    const app = express();
    app.use('/pos', router);
    const server = app.listen(0);
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind');
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/pos/trade-in/pricecharting/12345/stock`);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ stock: 3 });
      expect(database.productVariant.findMany).toHaveBeenCalledWith({
        where: { priceChartingId: '12345', qualityCode: { not: null } },
        select: { stock: true },
      });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('rejects a non-numeric PriceCharting ID', async () => {
    vi.resetModules();
    const { default: router } = await import('./pos.js');
    const app = express();
    app.use('/pos', router);
    const server = app.listen(0);
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind');
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/pos/trade-in/pricecharting/not-an-id/stock`);
      expect(response.status).toBe(400);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
