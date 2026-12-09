import express from 'express';
import jwt from 'jsonwebtoken';
import { afterEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  order: { findUnique: vi.fn(), create: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock('../index.js', () => ({ prisma: database }));
vi.mock('../lib/emailService.js', () => ({
  sendOrderConfirmationEmail: vi.fn(), sendOrderStatusEmail: vi.fn(),
  sendNewOrderAdminEmail: vi.fn(), sendReviewRequestEmail: vi.fn(),
}));

describe('checkout order access and retries', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('returns an existing attempt only to its owner without creating another order', async () => {
    vi.stubEnv('JWT_SECRET', 'test-secret');
    const checkoutId = 'c596c170-194e-47ee-ab61-659854083c36';
    database.order.findUnique.mockResolvedValue({ id: checkoutId, userId: 'owner', items: [] });
    database.user.findUnique.mockImplementation(async ({ where }) => ({ id: where.id, email: 'test@example.invalid', role: 'CUSTOMER' }));
    const { default: router } = await import('./orders.js');
    const app = express();
    app.use(express.json());
    app.use('/orders', router);
    const server = app.listen(0);
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind');
    try {
      const request = (userId?: string) => fetch(`http://127.0.0.1:${address.port}/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(userId ? { Authorization: `Bearer ${jwt.sign({ userId }, 'test-secret')}` } : {}),
        },
        body: JSON.stringify({ checkoutId }),
      });
      expect((await request()).status).toBe(401);
      expect((await request('other')).status).toBe(403);
      const response = await request('owner');
      expect(response.status).toBe(200);
      expect((await response.json()).id).toBe(checkoutId);
      expect(database.$transaction).not.toHaveBeenCalled();
      expect(database.order.create).not.toHaveBeenCalled();
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});