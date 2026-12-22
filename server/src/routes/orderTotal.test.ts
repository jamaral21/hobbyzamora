import express from 'express';
import jwt from 'jsonwebtoken';
import { afterEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  order: { findUnique: vi.fn(), updateMany: vi.fn() },
}));

vi.mock('../index.js', () => ({ prisma: database }));
vi.mock('../lib/emailService.js', () => ({
  sendOrderConfirmationEmail: vi.fn(), sendOrderStatusEmail: vi.fn(),
  sendNewOrderAdminEmail: vi.fn(), sendReviewRequestEmail: vi.fn(),
}));

describe('editar total del pedido', () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it('solo permite a personal autorizado cambiar el total y rechaza valores inválidos o desactualizados', async () => {
    vi.stubEnv('JWT_SECRET', 'test-secret');
    database.user.findUnique.mockImplementation(async ({ where }) => ({
      id: where.id, email: 'test@example.invalid', role: where.id === 'customer' ? 'CUSTOMER' : 'ADMIN',
    }));
    database.order.updateMany.mockResolvedValue({ count: 1 });
    const { default: router } = await import('./orders.js');
    const app = express();
    app.use(express.json());
    app.use('/orders', router);
    const server = app.listen(0);
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind');
    const request = (body: object, userId?: string) => fetch(`http://127.0.0.1:${address.port}/orders/order-1/total`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(userId ? { Authorization: `Bearer ${jwt.sign({ userId }, 'test-secret')}` } : {}),
      },
      body: JSON.stringify(body),
    });
    try {
      expect((await request({ total: 50000, expectedTotal: 55000 })).status).toBe(401);
      expect((await request({ total: 50000, expectedTotal: 55000 }, 'customer')).status).toBe(403);
      for (const total of [0, -1, 1.5, '50000', null]) {
        expect((await request({ total, expectedTotal: 55000 }, 'admin')).status).toBe(400);
      }
      expect(database.order.updateMany).not.toHaveBeenCalled();

      const response = await request({ total: 60000, expectedTotal: 55000 }, 'admin');
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ total: 60000 });
      expect(database.order.updateMany).toHaveBeenCalledWith({
        where: { id: 'order-1', total: 55000 }, data: { total: 60000 },
      });

      database.order.updateMany.mockResolvedValue({ count: 0 });
      database.order.findUnique.mockResolvedValue({ id: 'order-1' });
      expect((await request({ total: 1, expectedTotal: 55000 }, 'admin')).status).toBe(409);
      database.order.findUnique.mockResolvedValue(null);
      expect((await request({ total: 1, expectedTotal: 55000 }, 'admin')).status).toBe(404);
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});
