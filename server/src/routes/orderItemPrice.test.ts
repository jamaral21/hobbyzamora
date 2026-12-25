import express from 'express';
import jwt from 'jsonwebtoken';
import { Prisma } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  order: { findUnique: vi.fn(), updateMany: vi.fn() },
  orderItem: { updateMany: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock('../index.js', () => ({ prisma: db }));
vi.mock('../lib/emailService.js', () => ({
  sendOrderConfirmationEmail: vi.fn(), sendOrderStatusEmail: vi.fn(),
  sendNewOrderAdminEmail: vi.fn(), sendReviewRequestEmail: vi.fn(),
}));

const updatedAt = '2026-12-25T10:00:00.000Z';
const order = () => ({
  id: 'order-1', updatedAt: new Date(updatedAt), source: 'ONLINE', shipping: new Prisma.Decimal(1000),
  items: [
    { id: 'item-1', quantity: 2, price: new Prisma.Decimal(5000) },
    { id: 'item-2', quantity: 1, price: new Prisma.Decimal(3000) },
  ],
});

describe('editar precio de artículo en pedido', () => {
  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllEnvs();
  });

  it('recalcula artículos y envío transaccionalmente y protege autorización y concurrencia', async () => {
    vi.stubEnv('JWT_SECRET', 'test-secret');
    db.user.findUnique.mockImplementation(async ({ where }) => ({
      id: where.id, email: 'test@example.invalid', role: where.id === 'customer' ? 'CUSTOMER' : 'ADMIN',
    }));
    db.order.findUnique.mockResolvedValue(order());
    db.order.updateMany.mockResolvedValue({ count: 1 });
    db.orderItem.updateMany.mockResolvedValue({ count: 1 });
    db.$transaction.mockImplementation(async (callback) => callback(db));
    const { default: router } = await import('./orders.js');
    const app = express();
    app.use(express.json());
    app.use('/orders', router);
    const server = app.listen(0);
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind');
    const request = (body: object, userId?: string, itemId = 'item-1') => fetch(`http://127.0.0.1:${address.port}/orders/order-1/items/${itemId}/price`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(userId ? { Authorization: `Bearer ${jwt.sign({ userId }, 'test-secret')}` } : {}),
      },
      body: JSON.stringify(body),
    });
    const data = { price: 6000, expectedPrice: 5000, expectedUpdatedAt: updatedAt };
    try {
      expect((await request(data)).status).toBe(401);
      expect((await request(data, 'customer')).status).toBe(403);
      for (const price of [0, -1, 1.5, '5000', null]) {
        expect((await request({ ...data, price }, 'admin')).status).toBe(400);
      }
      expect((await request({ ...data, expectedUpdatedAt: 'invalid' }, 'admin')).status).toBe(400);
      expect(db.$transaction).not.toHaveBeenCalled();

      const response = await request(data, 'admin');
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ total: 16000 });
      const update = db.order.updateMany.mock.calls[0][0];
      expect(update.where).toEqual({ id: 'order-1', updatedAt: new Date(updatedAt) });
      expect(Number(update.data.subtotal)).toBe(15000);
      expect(Number(update.data.tax)).toBe(2394.96);
      expect(Number(update.data.total)).toBe(16000);
      expect(update.data.discount).toBe(0);
      expect(db.orderItem.updateMany).toHaveBeenCalledWith({
        where: { id: 'item-1', orderId: 'order-1', price: 5000, quantity: 2 },
        data: { price: 6000, finalPrice: 6000 },
      });

      expect((await request({ ...data, expectedPrice: 4999 }, 'admin')).status).toBe(409);
      expect((await request(data, 'admin', 'other-order-item')).status).toBe(404);
      db.order.updateMany.mockResolvedValue({ count: 0 });
      expect((await request(data, 'admin')).status).toBe(409);
      db.order.findUnique.mockResolvedValue(null);
      expect((await request(data, 'admin')).status).toBe(404);
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});
