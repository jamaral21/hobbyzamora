// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OrderItemPriceEditor } from './OrderItemPriceEditor';
import type { Order } from '../../lib/api';

const api = vi.hoisted(() => ({ updateItemPrice: vi.fn() }));
vi.mock('../../lib/api', () => ({ ordersAPI: api }));
const order: Order = {
  id: 'order-1', orderNumber: 'ORD-1', customerName: 'Cliente', customerEmail: '',
  createdAt: '2026-01-01', updatedAt: '2026-12-25T10:00:00.000Z',
  subtotal: 13000, tax: 0, shipping: 1000, discount: 500, total: 13500,
  status: 'PROCESSING', source: 'ONLINE',
  items: [
    { id: 'item-1', productId: 'p1', name: 'Carta', sku: 'A', price: 5000, cost: 1, quantity: 2 },
    { id: 'item-2', productId: 'p2', name: 'Caja', sku: 'B', price: 3000, cost: 1, quantity: 1 },
  ],
};

afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe('editor de precio de artículo', () => {
  it('muestra el total recalculado y exige confirmar antes de guardar', async () => {
    const onSaved = vi.fn().mockResolvedValue(undefined);
    api.updateItemPrice.mockResolvedValue({ total: 16000 });
    render(<OrderItemPriceEditor order={order} item={order.items[0]} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole('button', { name: 'Editar precio de Carta' }));
    fireEvent.change(screen.getByLabelText('Nuevo precio unitario (CLP)'), { target: { value: '6000' } });
    expect(screen.getByText('Nuevo total:').textContent).toContain('$16.000');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar precio' }));
    expect(screen.getByRole('alert').textContent).toContain('Confirma');
    expect(api.updateItemPrice).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar precio' }));
    await waitFor(() => expect(api.updateItemPrice).toHaveBeenCalledWith('order-1', 'item-1', {
      price: 6000, expectedPrice: 5000, expectedUpdatedAt: order.updatedAt,
    }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  });

  it('rechaza precios inválidos y muestra errores del servidor', async () => {
    render(<OrderItemPriceEditor order={order} item={order.items[0]} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Editar precio de Carta' }));
    fireEvent.change(screen.getByLabelText('Nuevo precio unitario (CLP)'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar precio' }));
    expect(screen.getByRole('alert').textContent).toContain('precio entero');
    api.updateItemPrice.mockRejectedValue(new Error('El pedido cambió.'));
    fireEvent.change(screen.getByLabelText('Nuevo precio unitario (CLP)'), { target: { value: '4000' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar precio' }));
    expect((await screen.findByRole('alert')).textContent).toContain('El pedido cambió.');
  });
});
