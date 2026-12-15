// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TradeInAppraisal } from './TradeInAppraisal';
import { marketProviderAPI, posAPI, tradeInAPI, type TradeInSettings } from '../../lib/api';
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

beforeEach(() => {
  vi.spyOn(marketProviderAPI, 'get').mockResolvedValue({ provider: 'PRICECHARTING', configured: { PRICECHARTING: true, POKEWALLET: true } });
});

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
    expect(searchCards).toHaveBeenCalledWith('Charizard', 'ALL', 'pokemon');

    fireEvent.click(screen.getByRole('button', { name: /Charizard/ }));
    await waitFor(() => expect(getLinkedStock).toHaveBeenCalledWith('12345'));
    expect(screen.queryByRole('button', { name: 'Sin resultados · Tasar a mano' })).toBeNull();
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

  it('uses the PokéWallet game, exact linked stock, and EUR exchange rate', async () => {
    vi.mocked(marketProviderAPI.get).mockResolvedValue({ provider: 'POKEWALLET', configured: { PRICECHARTING: false, POKEWALLET: true } });
    vi.spyOn(tradeInAPI, 'getSettings').mockResolvedValue({ ...settings, eurClpRate: 1200 });
    const searchCards = vi.spyOn(tradeInAPI, 'searchCards').mockResolvedValue({ candidates: [{
      ...candidate, id: 'poke-123', provider: 'POKEWALLET', currency: 'EUR', loosePriceCents: 1000, gradedPriceCents: null,
    }] });
    const getLinkedStock = vi.spyOn(tradeInAPI, 'getLinkedStock').mockResolvedValue({ stock: 0 });
    render(<TradeInAppraisal isOpen onClose={vi.fn()} onAdd={vi.fn()} items={[]} onMovePersonalToInventory={vi.fn()} />);

    fireEvent.change(await screen.findByLabelText('Juego TCG'), { target: { value: 'one-piece' } });
    fireEvent.change(screen.getByPlaceholderText(/Nombre o número/), { target: { value: 'Charizard' } });
    fireEvent.click(await screen.findByRole('button', { name: /Charizard/ }));
    expect(searchCards).toHaveBeenCalledWith('Charizard', 'ALL', 'one-piece');
    await waitFor(() => expect(getLinkedStock).toHaveBeenCalledWith('poke-123', 'POKEWALLET'));
    await waitFor(() => expect((screen.getByLabelText('Oferta de intercambio en pesos chilenos') as HTMLInputElement).value).toBe('8500'));
  });

  it('allows searching and appraising a second store product after adding the first', async () => {
    vi.spyOn(tradeInAPI, 'getSettings').mockResolvedValue(settings);
    const firstProduct = { id: 'product-1', name: 'Producto A', price: 10000, cost: 5000, stock: 2, images: [], isPresale: false } as any;
    const secondProduct = { id: 'product-2', name: 'Producto B', price: 20000, cost: 10000, stock: 3, images: [], isPresale: false } as any;
    const searchProducts = vi.spyOn(posAPI, 'getProducts').mockImplementation(async (query) => query === 'Producto A' ? [firstProduct] : []);
    const onAdd = vi.fn<(item: POSTradeIn) => void>();
    render(<TradeInAppraisal isOpen onClose={vi.fn()} onAdd={onAdd} items={[]} saleTotal={30000} onMovePersonalToInventory={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Producto' }));
    const searchInput = screen.getByPlaceholderText(/Nombre del producto/);
    fireEvent.change(searchInput, { target: { value: 'Producto A' } });
    expect(await screen.findByText('Producto A')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Producto A/ }));
    await waitFor(() => expect((screen.getByLabelText('Oferta de intercambio en pesos chilenos') as HTMLInputElement).value).toBe('6000'));
    fireEvent.click(screen.getByRole('button', { name: /Agregar ·/ }));
    expect(onAdd).toHaveBeenCalledTimes(1);

    fireEvent.change(searchInput, { target: { value: 'Producto inexistente' } });
    expect(await screen.findByText('No se encontraron productos disponibles para esa búsqueda.')).toBeTruthy();
    expect(searchProducts).toHaveBeenCalledTimes(2);
    expect(searchProducts).toHaveBeenLastCalledWith('Producto inexistente');
  });

  it('starts a new search when editing the query after selecting a product', async () => {
    vi.spyOn(tradeInAPI, 'getSettings').mockResolvedValue(settings);
    const firstProduct = { id: 'product-1', name: 'Producto A', price: 10000, cost: 5000, stock: 2, images: [], isPresale: false } as any;
    const secondProduct = { id: 'product-2', name: 'Producto B', price: 20000, cost: 10000, stock: 3, images: [], isPresale: false } as any;
    const searchProducts = vi.spyOn(posAPI, 'getProducts').mockImplementation(async (query) => query === 'Producto A' ? [firstProduct] : [secondProduct]);
    render(<TradeInAppraisal isOpen onClose={vi.fn()} onAdd={vi.fn()} items={[]} onMovePersonalToInventory={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Producto' }));
    const searchInput = screen.getByPlaceholderText(/Nombre del producto/);
    fireEvent.change(searchInput, { target: { value: 'Producto A' } });
    expect(await screen.findByText('Producto A')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Producto A/ }));
    fireEvent.change(searchInput, { target: { value: 'Producto B' } });

    expect(await screen.findByText('Producto B')).toBeTruthy();
    expect(searchProducts).toHaveBeenLastCalledWith('Producto B');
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
