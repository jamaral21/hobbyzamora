// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PaymentSelector } from './PaymentSelector';

afterEach(cleanup);

describe('ajuste del total en Cobrar', () => {
  it('aplica el total a efectivo y calcula el vuelto', () => {
    const onSelectPayment = vi.fn();
    render(<PaymentSelector total={10000} onSelectPayment={onSelectPayment} onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText('Total a cobrar (CLP)'), { target: { value: '8000' } });
    expect(screen.getByText('Descuento adicional: $2.000 · Total original: $10.000')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Efectivo/ }));
    fireEvent.change(screen.getByPlaceholderText('Mínimo $8.000'), { target: { value: '10000' } });
    expect(screen.getByText('Vuelto').nextElementSibling?.textContent).toBe('$2.000');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar Pago en Efectivo' }));
    expect(onSelectPayment).toHaveBeenCalledWith('cash', 10000, 8000);
  });

  it('permite reducir el total después de seleccionar efectivo', () => {
    const onSelectPayment = vi.fn();
    render(<PaymentSelector total={6000} onSelectPayment={onSelectPayment} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Efectivo/ }));
    fireEvent.change(screen.getByPlaceholderText('Mínimo $6.000'), { target: { value: '5000' } });
    expect(screen.getByText('Monto insuficiente (faltan $1.000)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Total a cobrar (CLP)'), { target: { value: '5000' } });
    expect(screen.getByText('Vuelto').nextElementSibling?.textContent).toBe('$0');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar Pago en Efectivo' }));
    expect(onSelectPayment).toHaveBeenCalledWith('cash', 5000, 5000);
  });

  it('bloquea la confirmación de efectivo si el total es inválido', () => {
    render(<PaymentSelector total={6000} onSelectPayment={() => {}} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Efectivo/ }));
    fireEvent.change(screen.getByPlaceholderText('Mínimo $6.000'), { target: { value: '6000' } });
    fireEvent.change(screen.getByLabelText('Total a cobrar (CLP)'), { target: { value: '0' } });
    expect(screen.getByRole('alert')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Confirmar Pago en Efectivo' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText(/Monto insuficiente/)).toBeNull();
  });

  it('bloquea cero, aumentos y fracciones, y permite restablecer el total', () => {
    render(<PaymentSelector total={10000} onSelectPayment={() => {}} onCancel={() => {}} />);
    const input = screen.getByLabelText('Total a cobrar (CLP)');
    for (const value of ['0', '10001', '10.5', '']) {
      fireEvent.change(input, { target: { value } });
      expect((screen.getByRole('button', { name: /Tarjeta/ }) as HTMLButtonElement).disabled).toBe(true);
      expect(screen.getByRole('alert')).toBeTruthy();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Restablecer total' }));
    expect((input as HTMLInputElement).value).toBe('10000');
    expect((screen.getByRole('button', { name: /Tarjeta/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('envía el total ajustado al seleccionar tarjeta', () => {
    const onSelectPayment = vi.fn();
    render(<PaymentSelector total={10000} onSelectPayment={onSelectPayment} onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText('Total a cobrar (CLP)'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /Tarjeta/ }));
    expect(onSelectPayment).toHaveBeenCalledWith('card', undefined, 1);
  });
});
