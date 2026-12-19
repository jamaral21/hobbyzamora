import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  product: { findUnique: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
  productVariant: { updateMany: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock('../index.js', () => ({ prisma: database }));
vi.mock('../middleware/auth.js', () => ({
  authenticate: (req: any, _res: unknown, next: () => void) => {
    req.user = { id: 'staff-1', email: 'staff@example.invalid', role: 'ADMIN' };
    next();
  },
  requireRole: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const product = {
  id: 'card-1',
  name: 'Carta',
  sku: 'CARD-1',
  price: 10000,
  cost: 3000,
  discountPercent: 0,
  isPresale: false,
  stock: 5,
  variants: [],
};

async function createApp() {
  vi.resetModules();
  const { default: router } = await import('./pos.js');
  const app = express();
  app.use(express.json());
  app.use('/pos', router);
  const server = app.listen(0);
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind');
  return { server, url: `http://127.0.0.1:${address.port}/pos/convention-sale` };
}

describe('convention POS sales', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    database.product.findUnique.mockResolvedValue(product);
    database.product.updateMany.mockResolvedValue({ count: 1 });
    database.product.create.mockImplementation(async ({ data }: any) => ({ id: 'received-product-1', ...data }));
    database.productVariant.updateMany.mockResolvedValue({ count: 1 });
    const tx = {
      order: {
        create: vi.fn(async ({ data }: any) => ({
          id: 'order-1',
          orderNumber: data.orderNumber,
          source: data.source,
          origin: data.origin,
          subtotal: data.subtotal,
          discount: data.discount,
          total: data.total,
          items: data.items.create,
          payments: data.payments.create,
          tradeIns: data.tradeIns.create,
        })),
      },
      product: database.product,
      productVariant: database.productVariant,
    };
    database.$transaction.mockImplementation(async (callback: (client: typeof tx) => unknown) => callback(tx));
  });

  afterEach(() => vi.restoreAllMocks());

  it('persists negotiated items, mixed cash/transfer, trade-ins and stock in one transaction', async () => {
    const { server, url } = await createApp();
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: product.id, quantity: 1, finalPrice: 9000, reason: 'Volumen' }],
          payments: [{ method: 'CASH', amount: 3000 }, { method: 'TRANSFER', amount: 2000 }],
          tradeIns: [{ kind: 'Reloj', name: 'Casio', value: 4000, destination: 'personal' }],
        }),
      });

      expect(response.status).toBe(201);
      const order = await response.json();
      expect(order).toMatchObject({ origin: 'convencion', source: 'POS', total: 9000 });
      expect(order.items[0]).toMatchObject({ price: 9000, listPrice: 10000, finalPrice: 9000, reason: 'Volumen' });
      expect(order.payments).toHaveLength(2);
      expect(order.tradeIns).toMatchObject([{ kind: 'Reloj', value: 4000, destination: 'personal' }]);
      expect(order.tradeIns[0]).not.toHaveProperty('catalogProductId');
      expect(database.$transaction).toHaveBeenCalledOnce();
      expect(database.product.create).not.toHaveBeenCalled();
      expect(database.product.updateMany).toHaveBeenCalledWith({
        where: { id: product.id, stock: { gte: 1 } },
        data: { stock: { decrement: 1 } },
      });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('creates a draft catalog product for an item received into inventory', async () => {
    const { server, url } = await createApp();
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: product.id, quantity: 1, finalPrice: 10000 }],
          payments: [{ method: 'CASH', amount: 6000 }],
          tradeIns: [{ kind: 'Carta TCG · NM', name: 'Damage Pump · NM', value: 4000, destination: 'inventory' }],
        }),
      });

      expect(response.status).toBe(201);
      const order = await response.json();
      expect(order.tradeIns).toMatchObject([{ name: 'Damage Pump · NM', destination: 'inventory', catalogProductId: 'received-product-1' }]);
      expect(database.product.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ name: 'Damage Pump · NM', price: 4000, cost: 4000, stock: 1, status: 'DRAFT' }),
      }));
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('returns 422 and creates nothing when the balance does not equal zero', async () => {
    const { server, url } = await createApp();
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: product.id, quantity: 1 }],
          payments: [{ method: 'CASH', amount: 9000 }],
          tradeIns: [],
        }),
      });
      expect(response.status).toBe(422);
      expect(database.$transaction).not.toHaveBeenCalled();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('rejects card portions until the separate C2C flow is implemented', async () => {
    const { server, url } = await createApp();
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: product.id, quantity: 1 }],
          payments: [{ method: 'CARD', amount: 10000 }],
          tradeIns: [],
        }),
      });
      expect(response.status).toBe(409);
      expect(database.$transaction).not.toHaveBeenCalled();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});