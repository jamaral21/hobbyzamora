import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  product: { findUnique: vi.fn(), update: vi.fn() },
  productVariant: { findFirst: vi.fn(), update: vi.fn() },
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
    db.productVariant.findFirst.mockResolvedValue({ id: 'variant-1' });
    db.productVariant.update.mockResolvedValue({});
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

  it('rechaza cambios al precio unitario reservado de preventa', async () => {
    db.product.findUnique.mockResolvedValue({ ...product, isPresale: true });
    const response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: 'p1', quantity: 1, finalPrice: 9000 }],
        customerId: 'customer-1', preview: true,
      }),
    });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain('precio unitario reservado');
    expect(db.order.create).not.toHaveBeenCalled();
  });

  it('aplica el precio unitario negociado a todas las unidades de una venta normal', async () => {
    const response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: 'p1', quantity: 2, finalPrice: 7000 }],
        paymentMethod: 'TRANSFER', expectedTotal: 14000,
      }),
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ subtotal: 20000, discount: 6000, total: 14000 });
    expect(db.order.create.mock.calls[0][0].data.items.create[0]).toMatchObject({ price: 7000, quantity: 2 });
  });

  it('permite subir el precio de una variante sin cambiar el precio de catálogo', async () => {
    db.product.findUnique.mockResolvedValue({
      ...product,
      variants: [{ id: 'variant-1', qualityCode: 'NM', price: 12000, stock: 3, sku: 'CARD-NM' }],
    });
    const response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: 'p1', variantId: 'variant-1', quantity: 1, finalPrice: 15000 }],
        paymentMethod: 'TRANSFER', expectedTotal: 15000,
      }),
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ subtotal: 12000, discount: -3000, total: 15000 });
    expect(db.order.create.mock.calls[0][0].data.items.create[0]).toMatchObject({
      variantId: 'variant-1', price: 15000, listPrice: 12000,
    });
  });
});
