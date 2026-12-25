// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OrderTotalEditor } from './OrderTotalEditor';
import type { Order } from '../../lib/api';

const api = vi.hoisted(() => ({ updateTotal: vi.fn() }));
vi.mock('../../lib/api', () => ({ ordersAPI: api }));

const order: Order = {
  id: 'order-1', orderNumber: 'ORD-1', customerName: 'Cliente', customerEmail: '',
  createdAt: '2026-01-01', updatedAt: '2026-01-01T00:00:00.000Z', subtotal: 100000, tax: 0, shipping: 0, discount: 45000,
  total: 55000, status: 'PROCESSING', source: 'ONLINE', items: [],
  payments: [{ id: 'payment-1', method: 'TRANSFER', status: 'APPROVED', amount: 55000 }],
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('edición del total del pedido', () => {
  it('advierte que no cambia pagos y permite actualizar una orden pagada', async () => {
    const onSaved = vi.fn().mockResolvedValue(undefined);
    api.updateTotal.mockResolvedValue({ total: 50000 });
    render(<OrderTotalEditor order={order} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole('button', { name: /Editar total/ }));
    expect(screen.getByText(/pagos, incluidos los ya cobrados, no se modifican/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Nuevo total (CLP)'), { target: { value: '50000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar total' }));
    await waitFor(() => expect(api.updateTotal).toHaveBeenCalledWith('order-1', 50000, 55000));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  });

  it('muestra errores e impide guardar importes inválidos', async () => {
    render(<OrderTotalEditor order={order} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Editar total/ }));
    fireEvent.change(screen.getByLabelText('Nuevo total (CLP)'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar total' }));
    expect(screen.getByRole('alert').textContent).toContain('monto entero');
    expect(api.updateTotal).not.toHaveBeenCalled();
    api.updateTotal.mockRejectedValue(new Error('El total del pedido cambió.'));
    fireEvent.change(screen.getByLabelText('Nuevo total (CLP)'), { target: { value: '60000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar total' }));
    expect((await screen.findByRole('alert')).textContent).toContain('El total del pedido cambió.');
  });

  it('avisa cuando el desglose y los pagos no coinciden con el total', () => {
    render(<OrderTotalEditor order={{ ...order, total: 50000 }} onSaved={vi.fn()} />);
    expect(screen.getByRole('status').textContent).toContain('El total no coincide con el desglose');
    expect(screen.getByRole('status').textContent).toContain('La suma de los pagos no coincide');
  });
});
