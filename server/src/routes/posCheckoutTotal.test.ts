import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  product: { findUnique: vi.fn(), update: vi.fn() },
  order: { create: vi.fn() },
  user: { findUnique: vi.fn() },
  presaleReservation: { findUnique: vi.fn(), aggregate: vi.fn(), upsert: vi.fn() },
}));
vi.mock('../index.js', () => ({ prisma: db }));
vi.mock('../middleware/auth.js', () => ({
  authenticate: (_req: unknown, _res: unknown, next: () => void) => next(),
  requireRole: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const product = { id: 'p1', name: 'Carta', sku: 'CARD-1', price: 10000, cost: 4000, discountPercent: 0, stock: 5, isPresale: false, variants: [] };

describe('ajuste del total POS', () => {
  let server: ReturnType<ReturnType<typeof express>['listen']>;
  let url: string;
  beforeEach(async () => {
    vi.clearAllMocks();
    db.product.findUnique.mockResolvedValue(product);
    db.order.create.mockImplementation(async ({ data }) => ({ ...data, id: 'order-1', items: data.items.create, payments: [data.payments.create] }));
    db.product.update.mockResolvedValue({});
    db.user.findUnique.mockResolvedValue({ id: 'customer-1', presaleBanned: false });
    db.presaleReservation.findUnique.mockResolvedValue({ status: 'NOTIFIED', quantity: 1, reservedPrice: 12000 });
    db.presaleReservation.aggregate.mockResolvedValue({ _sum: { quantity: 1 } });
    db.presaleReservation.upsert.mockResolvedValue({});
    const { default: router } = await import('./pos.js');
    const app = express();
    app.use(express.json());
    app.use('/pos', router);
    server = app.listen(0);
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind');
    url = `http://127.0.0.1:${address.port}/pos/sale`;
  });
  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const post = (url: string, extra: object) => fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: [{ productId: 'p1', quantity: 1 }], ...extra }),
  });

  it('registra el descuento en la orden y cobra el importe ajustado', async () => {
    const response = await post(url, { paymentMethod: 'CASH', amountPaid: 10000, expectedTotal: 10000, checkoutTotal: 7500 });
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ subtotal: 10000, discount: 2500, total: 7500, change: 2500 });
    expect(db.order.create.mock.calls[0][0].data.payments.create.amount).toBe(7500);
    expect(db.product.update).toHaveBeenCalledOnce();
  });

  it('rechaza ajustes inválidos, pago insuficiente y precios desactualizados sin crear la venta', async () => {
    for (const data of [
      { expectedTotal: 10000, checkoutTotal: 0, amountPaid: 10000 },
      { expectedTotal: 10000, checkoutTotal: 10001, amountPaid: 10000 },
      { expectedTotal: 10000, checkoutTotal: 7500.5, amountPaid: 10000 },
      { expectedTotal: 10000, checkoutTotal: 7500, amountPaid: 7000 },
      { expectedTotal: 12000, checkoutTotal: 7500, amountPaid: 10000 },
    ]) {
      const response = await post(url, { paymentMethod: 'CASH', ...data });
      expect(response.status).toBe(data.expectedTotal === 12000 ? 409 : 400);
    }
    expect(db.order.create).not.toHaveBeenCalled();
  });

  it('cotiza la preventa por su precio reservado y permite el descuento sin alterar la reserva', async () => {
    db.product.findUnique.mockResolvedValue({ ...product, isPresale: true });
    const quote = await post(url, { preview: true, customerId: 'customer-1' });
    expect(await quote.json()).toEqual({ total: 12000 });
    expect(db.order.create).not.toHaveBeenCalled();
    const response = await post(url, { customerId: 'customer-1', paymentMethod: 'TRANSFER', expectedTotal: 12000, checkoutTotal: 9000 });
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ subtotal: 12000, discount: 3000, total: 9000 });
    expect(db.presaleReservation.upsert.mock.calls[0][0].update).not.toHaveProperty('reservedPrice');
  });
});
