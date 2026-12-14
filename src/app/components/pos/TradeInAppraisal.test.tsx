// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TradeInAppraisal } from './TradeInAppraisal';
import { posAPI, tradeInAPI, type TradeInSettings } from '../../lib/api';
import type { POSTradeIn } from '../../lib/store';

const settings: TradeInSettings = {
  usdClpRate: 1000,
  tcgTradeInPercent: 70,
  tcgHighStockTradeInPercent: 60,
  highStockThreshold: 3,
  tcgConditionPercentages: { NM: 100, LP: 85, MP: 70, HP: 50, DMG: 30 },
  storeConditionPercentages: { SEALED: 100, OPENED_COMPLETE: 70, INCOMPLETE: 40 },
  storeTradeInPercent: 60,
  roundingIncrement: 500,
};

const candidate = {
  id: '12345',
  name: 'Charizard',
  collection: 'Base Set',
  number: '4',
  language: 'EN' as const,
  loosePriceCents: 5000,
  gradedPriceCents: 10000,
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('trade-in appraisal flow', () => {
  it('debounces card search, calculates offer, and adds the appraisal to the lot', async () => {
    vi.spyOn(tradeInAPI, 'getSettings').mockResolvedValue(settings);
    const searchCards = vi.spyOn(tradeInAPI, 'searchCards').mockResolvedValue({ candidates: [candidate] });
    const getLinkedStock = vi.spyOn(tradeInAPI, 'getLinkedStock').mockResolvedValue({ stock: 0 });
    const onAdd = vi.fn<(item: POSTradeIn) => void>();
    render(<TradeInAppraisal isOpen onClose={vi.fn()} onAdd={onAdd} items={[]} saleTotal={30000} onMovePersonalToInventory={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText(/Nombre o número/), { target: { value: 'Ch' } });
    expect(screen.getByText('Escribe al menos 3 caracteres. Buscaremos 400 ms después de dejar de escribir.')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/Nombre o número/), { target: { value: 'Charizard' } });
    expect(await screen.findByText('Charizard')).toBeTruthy();
    expect(searchCards).toHaveBeenCalledWith('Charizard', 'ALL');

    fireEvent.click(screen.getByRole('button', { name: /Charizard/ }));
    await waitFor(() => expect(getLinkedStock).toHaveBeenCalledWith('12345'));
    await waitFor(() => expect((screen.getByLabelText('Oferta de intercambio en pesos chilenos') as HTMLInputElement).value).toBe('35000'));
    fireEvent.click(screen.getByRole('button', { name: /Lote/ }));
    expect(screen.getByText('Lote recibido · 0 artículos')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tasar' }));
    fireEvent.click(screen.getByRole('button', { name: /Agregar ·/ }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({
      name: expect.stringContaining('Charizard'),
      value: 35000,
      destination: 'inventory',
    }));
  });

  it('offers manual appraisal when PriceCharting is unavailable', async () => {
    vi.spyOn(tradeInAPI, 'getSettings').mockResolvedValue(settings);
    vi.spyOn(tradeInAPI, 'searchCards').mockRejectedValue(new Error('PriceCharting no está configurado.'));
    const onAdd = vi.fn<(item: POSTradeIn) => void>();
    render(<TradeInAppraisal isOpen onClose={vi.fn()} onAdd={onAdd} items={[]} onMovePersonalToInventory={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText(/Nombre o número/), { target: { value: 'Pikachu' } });
    expect((await screen.findAllByText('PriceCharting no está configurado.')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Tasar a mano' }));
    fireEvent.change(screen.getByLabelText('Carta para tasar a mano'), { target: { value: 'Pikachu' } });
    fireEvent.change(screen.getByLabelText('Oferta de intercambio en pesos chilenos'), { target: { value: '2500' } });
    fireEvent.click(screen.getByRole('button', { name: /Agregar ·/ }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({
      name: expect.stringContaining('Pikachu'),
      value: 2500,
      destination: 'inventory',
    }));
  });

  it('requires resale price before adding a generic item to inventory', () => {
    vi.spyOn(tradeInAPI, 'getSettings').mockResolvedValue(settings);
    const onAdd = vi.fn();
    render(<TradeInAppraisal isOpen onClose={vi.fn()} onAdd={onAdd} items={[]} onMovePersonalToInventory={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Otra cosa' }));
    fireEvent.change(screen.getByLabelText('Descripción'), { target: { value: 'Reloj' } });
    fireEvent.change(screen.getByLabelText(/Oferta editable/), { target: { value: '1000' } });
    const addButton = screen.getByRole('button', { name: /Agregar ·/ });
    expect(addButton?.disabled).toBe(true);
    expect(onAdd).not.toHaveBeenCalled();
  });
});
