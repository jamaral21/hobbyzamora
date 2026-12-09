import express from 'express';
import jwt from 'jsonwebtoken';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  order: { findUnique: vi.fn(), updateMany: vi.fn() },
  orderItem: { findMany: vi.fn() },
  product: { update: vi.fn() },
  payment: { findFirst: vi.fn(), findUniqueOrThrow: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  getnetPaymentLog: { create: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock('../index.js', () => ({ prisma: database }));
vi.mock('../lib/emailService.js', () => ({ sendOrderStatusEmail: vi.fn() }));

const originalFetch = globalThis.fetch;
const order = {
  id: 'order-1', userId: 'owner', status: 'PENDING', orderNumber: 'ORD-1', total: 1000,
  customerName: 'Test User', customerEmail: 'test@example.invalid', customerPhone: null,
  shippingStreet: null, items: [],
};

async function createApp() {
  vi.resetModules();
  const { default: router } = await import('./payments.js');
  const app = express();
  app.set('trust proxy', 'loopback');
  app.use(express.json());
  app.use('/payments', router);
  const server = app.listen(0);
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind');
  return { server, base: `http://127.0.0.1:${address.port}/payments` };
}

function token(userId: string) {
  return jwt.sign({ userId }, 'test-secret');
}

describe('Getnet checkout security', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'test-secret';
    process.env.GETNET_LOGIN = 'test-login';
    process.env.GETNET_TRANKEY = 'test-key';
    process.env.GETNET_ENDPOINT = 'https://gateway.invalid';
    process.env.FRONTEND_URL = 'https://hobbyzamora.cl';
    process.env.API_URL = 'https://hobbyzamora.cl';
    database.user.findUnique.mockImplementation(async ({ where }) => ({ id: where.id, email: 'test@example.invalid', role: 'CUSTOMER' }));
    database.order.findUnique.mockResolvedValue({ ...order });
    database.getnetPaymentLog.create.mockResolvedValue({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('rejects anonymous and other customers before starting a checkout', async () => {
    const { server, base } = await createApp();
    try {
      const request = (authorization?: string) => originalFetch(`${base}/checkout`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(authorization ? { Authorization: authorization } : {}) },
        body: JSON.stringify({ orderId: order.id }),
      });
      expect((await request()).status).toBe(401);
      expect((await request(`Bearer ${token('other')}`)).status).toBe(403);
      expect(database.payment.create).not.toHaveBeenCalled();
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it('does not auto-approve in production without a login', async () => {
    process.env.GETNET_LOGIN = '';
    const { server, base } = await createApp();
    try {
      const response = await originalFetch(`${base}/checkout`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token('owner')}` },
        body: JSON.stringify({ orderId: order.id }),
      });
      expect(response.status).toBe(503);
      expect(database.payment.create).not.toHaveBeenCalled();
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it('forwards the proxy client IP, preserves www and reuses the created session', async () => {
    let payment: any = null;
    database.payment.findFirst.mockImplementation(async () => payment);
    database.payment.create.mockImplementation(async ({ data }) => (payment = { ...data }));
    database.payment.update.mockImplementation(async ({ data }) => (payment = { ...payment, ...data }));
    const gateway = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      requestId: 123, processUrl: 'https://gateway.invalid/pay', status: { status: 'OK' },
    }), { status: 200 }));
    const { server, base } = await createApp();
    try {
      const request = () => originalFetch(`${base}/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token('owner')}`, Origin: 'https://www.hobbyzamora.cl', 'X-Forwarded-For': '203.0.113.8' },
        body: JSON.stringify({ orderId: order.id }),
      });
      expect((await request()).status).toBe(200);
      expect((await request()).status).toBe(200);
      expect(gateway).toHaveBeenCalledOnce();
      const payload = JSON.parse(String(gateway.mock.calls[0][1]?.body));
      expect(payload.ipAddress).toBe('203.0.113.8');
      expect(payload.returnUrl).toBe('https://www.hobbyzamora.cl/store/order-confirmation?orderId=order-1');
      expect(database.payment.create).toHaveBeenCalledOnce();
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it('does not create another session after an ambiguous gateway failure', async () => {
    let payment: any = null;
    database.payment.findFirst.mockImplementation(async () => payment);
    database.payment.create.mockImplementation(async ({ data }) => (payment = { ...data }));
    const gateway = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('gateway timeout'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { server, base } = await createApp();
    try {
      const request = () => originalFetch(`${base}/checkout`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token('owner')}` },
        body: JSON.stringify({ orderId: order.id }),
      });
      expect((await request()).status).toBe(500);
      expect((await request()).status).toBe(409);
      expect(gateway).toHaveBeenCalledOnce();
      expect(database.payment.create).toHaveBeenCalledOnce();
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it('does not accept an unverified callback status when Getnet returns none', async () => {
    database.payment.findFirst.mockResolvedValue({ id: 'payment-1', orderId: order.id });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { server, base } = await createApp();
    try {
      const response = await originalFetch(`${base}/getnet/callback`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: 123, status: { status: 'APPROVED' } }),
      });
      expect(response.status).toBe(500);
      expect(database.payment.updateMany).not.toHaveBeenCalled();
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it('restores stock only once for repeated rejection callbacks', async () => {
    const payment = { id: 'payment-1', orderId: order.id, status: 'PENDING', getnetPaymentId: '123' } as any;
    const currentOrder = { ...order };
    database.payment.findFirst.mockResolvedValue(payment);
    database.order.findUnique.mockResolvedValue(currentOrder);
    database.$transaction.mockImplementation(async (callback) => callback(database));
    database.payment.updateMany.mockImplementation(async ({ data }) => {
      if (payment.status !== 'PENDING') return { count: 0 };
      Object.assign(payment, data);
      return { count: 1 };
    });
    database.order.updateMany.mockImplementation(async ({ data }) => {
      if (currentOrder.status !== 'PENDING') return { count: 0 };
      Object.assign(currentOrder, data);
      return { count: 1 };
    });
    database.payment.findUniqueOrThrow.mockImplementation(async () => payment);
    (database.order as any).findUniqueOrThrow = vi.fn().mockImplementation(async () => currentOrder);
    database.orderItem.findMany.mockResolvedValue([{ productId: 'product-1', quantity: 2, product: { isPresale: false } }]);
    database.product.update.mockResolvedValue({});
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ status: { status: 'REJECTED', reason: '?2' } }), { status: 200 }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { server, base } = await createApp();
    try {
      const request = () => originalFetch(`${base}/getnet/callback`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId: 123 }),
      });
      expect((await request()).status).toBe(200);
      expect((await request()).status).toBe(200);
      expect(database.product.update).toHaveBeenCalledOnce();
      expect(payment.status).toBe('DECLINED');
      expect(currentOrder.status).toBe('CANCELLED');
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});