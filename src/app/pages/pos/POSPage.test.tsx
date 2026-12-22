// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import POSPage from './POSPage';
import { usePOSCartStore } from '../../lib/store';
import { ApiError, posAPI, pricesAPI, tradeInAPI, type TradeInSettings } from '../../lib/api';

vi.mock('../../hooks/useData', () => ({
  usePOSProducts: () => ({ data: [], isLoading: false, error: null, refetch: vi.fn() }),
  useCustomers: () => ({ data: [], isLoading: false, refetch: vi.fn() }),
  useMutation: (fn: unknown) => ({ mutate: fn, isLoading: false }),
}));

const appraisalSettings: TradeInSettings = {
  usdClpRate: 1000,
  tcgTradeInPercent: 70,
  tcgHighStockTradeInPercent: 60,
  highStockThreshold: 3,
  tcgConditionPercentages: { NM: 100, LP: 85, MP: 70, HP: 50, DMG: 30 },
  storeConditionPercentages: { SEALED: 100, OPENED_COMPLETE: 70, INCOMPLETE: 40 },
  storeTradeInPercent: 60,
  roundingIncrement: 500,
};

function CurrentPath() {
  const { pathname } = useLocation();
  return <output data-testid="path">{pathname}</output>;
}

function renderPOS(path = '/pos/negociar') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <CurrentPath />
      <Routes>
        <Route path="/pos/*" element={<POSPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('negociación de precios en el POS', () => {
  beforeEach(() => {
    vi.spyOn(posAPI, 'quoteSale').mockResolvedValue({ total: 10000 });
    vi.spyOn(tradeInAPI, 'getSettings').mockResolvedValue(appraisalSettings);
    usePOSCartStore.getState().clearCart();
    usePOSCartStore.getState().addPOSItem({
      id: 'carta-1',
      productId: 'carta-1',
      variantId: null,
      name: 'Carta de prueba',
      sku: 'CARTA-1',
      price: 10000,
      originalPrice: 10000,
      listPrice: 10000,
      floorPrice: 6000,
      discountPercent: 0,
      quantity: 1,
    });
    usePOSCartStore.getState().setConventionSale(true);
    usePOSCartStore.getState().setNegotiationItemId('carta-1');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    usePOSCartStore.getState().clearCart();
  });

  it('aplica el precio y actualiza el saldo sin salir de la negociación', () => {
    renderPOS();

    fireEvent.change(screen.getByLabelText('Precio final en pesos chilenos'), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Volumen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar precio' }));

    expect(screen.getByRole('button', { name: 'Aplicar precio' })).toBeTruthy();
    expect(screen.getByText('Falta cobrar $5.000 · Agrega un pago o un intercambio')).toBeTruthy();
    expect(usePOSCartStore.getState().negotiationItemId).toBe('carta-1');
    expect(usePOSCartStore.getState().items[0]).toMatchObject({
      price: 5000,
      finalPrice: 5000,
      listPrice: 10000,
      reason: 'Volumen',
    });
  });

  it('aplica el precio en teléfono y mantiene intercambio y pagos en la misma vista', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    renderPOS();

    fireEvent.change(screen.getByLabelText('Precio final en pesos chilenos'), { target: { value: '7500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar precio' }));

    expect(screen.getByTestId('path').textContent).toBe('/pos/negociar');
    expect(screen.getByRole('button', { name: '+ Agregar artículo recibido' })).toBeTruthy();
    expect(screen.getByText('Pagos y saldo')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ir a pagos' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Negociar', exact: true })).toBeNull();
    expect(usePOSCartStore.getState().items[0]).toMatchObject({ price: 7500, finalPrice: 7500 });
  });

  it('muestra los artículos recibidos encima de pagos y saldo', () => {
    renderPOS();
    const addReceivedItem = screen.getByRole('button', { name: '+ Agregar artículo recibido' });
    const paymentsHeading = screen.getByText('Pagos y saldo');
    expect(addReceivedItem.compareDocumentPosition(paymentsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('muestra negociación, intercambio y saldo en una sola vista en tablet', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 });
    renderPOS();

    expect(document.querySelector('.backdrop-blur-sm')).toBeNull();
    expect(screen.getByRole('button', { name: '+ Agregar artículo recibido' })).toBeTruthy();
    expect(screen.getByText('Pagos y saldo')).toBeTruthy();
    expect(screen.getByLabelText('Precio final en pesos chilenos')).toBeTruthy();
  });

  it('no abre una pantalla modal adicional para negociar en tablet', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 });
    renderPOS();

    expect(document.querySelector('.backdrop-blur-sm')).toBeNull();
    expect(screen.getByText('Pagos y saldo')).toBeTruthy();
    expect(screen.getByLabelText('Precio final en pesos chilenos')).toBeTruthy();
  });

  it('iguala mercado convertido a CLP y marca una referencia de más de 24 horas', () => {
    usePOSCartStore.getState().updatePOSItem('carta-1', {
      marketPrice: 10,
      marketPriceClp: 12000,
      marketCurrency: 'USD',
      marketUpdatedAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
    });
    renderPOS();

    expect(screen.getByText('Mercado desactualizado')).toBeTruthy();
    expect(screen.getByText('$12.000')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Igualar mercado' }));
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar precio' }));
    expect(usePOSCartStore.getState().items[0].price).toBe(12000);
  });

  it('actualiza el mercado de la variante y coloca el precio CLP en el borrador', async () => {
    usePOSCartStore.getState().updatePOSItem('carta-1', { variantId: 'variant-1' });
    vi.spyOn(pricesAPI, 'sync').mockResolvedValue({
      synced: 1,
      partial: false,
      failed: 0,
      marketPrice: 12,
      marketPriceClp: 12000,
      marketCurrency: 'USD',
      marketUpdatedAt: new Date().toISOString(),
    });
    renderPOS();

    fireEvent.click(screen.getByRole('button', { name: 'Actualizar mercado' }));

    await screen.findByDisplayValue('12000');
    expect(pricesAPI.sync).toHaveBeenCalledWith('variant-1');
    expect(usePOSCartStore.getState().items[0].price).toBe(10000);
    expect(usePOSCartStore.getState().items[0].marketPriceClp).toBe(12000);
  });

  it('restaura el precio de lista y limpia un borrador sin cerrar el panel', () => {
    renderPOS();

    fireEvent.change(screen.getByLabelText('Precio final en pesos chilenos'), { target: { value: '8000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Volumen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Precio de lista' }));

    expect((screen.getByLabelText('Precio final en pesos chilenos') as HTMLInputElement).value).toBe('10000');
    expect(screen.getByRole('button', { name: 'Volumen' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'Aplicar precio' })).toBeTruthy();
    expect(usePOSCartStore.getState().items[0]).toMatchObject({ price: 10000, reason: null });
  });

  it('abre el selector en /pos y permite ir a negociar y volver sin perder la venta', () => {
    renderPOS('/pos');

    expect(screen.getByPlaceholderText('Buscar o escanear producto...')).toBeTruthy();
    expect(screen.queryByText('Pagos y saldo')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Aplicar precio' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Terminar orden' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Negociar' }));
    expect(screen.getByTestId('path').textContent).toBe('/pos/negociar');
    expect(screen.getByRole('button', { name: 'Aplicar precio' })).toBeTruthy();
    expect(screen.getByText('Pagos y saldo')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Volver al POS' }));
    expect(screen.getByTestId('path').textContent).toBe('/pos');
    expect(screen.getByPlaceholderText('Buscar o escanear producto...')).toBeTruthy();
    expect(usePOSCartStore.getState().items).toHaveLength(1);
  });

  it('dirige el checkout de convención a la vista integrada de negociación, intercambio y pagos', () => {
    renderPOS('/pos');
    fireEvent.click(screen.getByRole('button', { name: 'Terminar orden' }));
    expect(screen.getByTestId('path').textContent).toBe('/pos/negociar');
    expect(screen.getByRole('button', { name: '+ Agregar artículo recibido' })).toBeTruthy();
    expect(screen.getByText('Pagos y saldo')).toBeTruthy();
  });

  it('agrega tasación al intercambio, recalcula el saldo y bloquea tarjeta mientras C2C está pendiente', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    renderPOS('/pos/convencion');

    fireEvent.click(screen.getByRole('button', { name: '+ Agregar artículo recibido' }));
    fireEvent.click(screen.getByRole('button', { name: 'Otra cosa' }));
    expect(screen.getByRole('button', { name: 'Otra cosa' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(screen.getByLabelText('Descripción'), { target: { value: 'Reloj' } });
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: 'Reloj' } });
    fireEvent.change(screen.getByLabelText('Oferta de intercambio en pesos chilenos'), { target: { value: '4000' } });
    fireEvent.change(screen.getByLabelText(/Precio de venta estimado/), { target: { value: '7000' } });
    expect((screen.getByLabelText('Descripción') as HTMLInputElement).value).toBe('Reloj');
    expect((screen.getByLabelText('Oferta de intercambio en pesos chilenos') as HTMLInputElement).value).toBe('4000');
    expect((screen.getByLabelText(/Precio de venta estimado/) as HTMLInputElement).value).toBe('7000');
    expect((screen.getByLabelText('Descripción') as HTMLInputElement).value).toBe('Reloj');
    expect((screen.getByLabelText('Oferta de intercambio en pesos chilenos') as HTMLInputElement).value).toBe('4000');
    expect((screen.getByLabelText(/Precio de venta estimado/) as HTMLInputElement).value).toBe('7000');
    const addButton = screen.getByRole('button', { name: /Agregar ·/ }) as HTMLButtonElement;
    expect(addButton.disabled).toBe(false);
    fireEvent.click(addButton);

    expect(usePOSCartStore.getState().tradeIns).toHaveLength(1);
    expect(screen.getByText('Falta cobrar $6.000 · Agrega un pago o un intercambio')).toBeTruthy();
    expect((screen.getByLabelText('Monto de Tarjeta · Getnet') as HTMLInputElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Monto de Efectivo'), { target: { value: '6000' } });
    expect(screen.getByText('Cuadrado: se puede confirmar')).toBeTruthy();
  });

  it('mantiene el checkout normal disponible desde el selector', async () => {
    usePOSCartStore.getState().setConventionSale(false);
    renderPOS('/pos');
    fireEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    expect(screen.getByText('Método de Pago')).toBeTruthy();
    expect(await screen.findByLabelText('Total a cobrar (CLP)')).toBeTruthy();
    expect(screen.getByTestId('path').textContent).toBe('/pos');
  });

  it('edita el precio unitario en la selección y lo envía al cotizar y cobrar', async () => {
    usePOSCartStore.getState().setConventionSale(false);
    usePOSCartStore.getState().updateQuantity('carta-1', 2);
    usePOSCartStore.getState().addPOSItem({
      id: 'otro', productId: 'otro', variantId: null, name: 'Otro artículo', sku: 'OTRO',
      price: 2000, originalPrice: 2000, listPrice: 2000, floorPrice: 0, quantity: 1,
    });
    vi.mocked(posAPI.quoteSale).mockResolvedValue({ total: 16000 });
    const sale = vi.spyOn(posAPI, 'createSale').mockResolvedValue({ orderNumber: 'POS-1', change: 0 } as Awaited<ReturnType<typeof posAPI.createSale>>);
    renderPOS('/pos');
    fireEvent.click(screen.getByRole('button', { name: 'Editar precio de Carta de prueba' }));
    fireEvent.change(screen.getByLabelText('Precio unitario para esta venta'), { target: { value: '7000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(usePOSCartStore.getState().items[0]).toMatchObject({ price: 7000, finalPrice: 7000, quantity: 2 });
    expect(usePOSCartStore.getState().items[1].price).toBe(2000);
    fireEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    await screen.findByLabelText('Total a cobrar (CLP)');
    expect(posAPI.quoteSale).toHaveBeenCalledWith(expect.objectContaining({
      items: expect.arrayContaining([expect.objectContaining({ productId: 'carta-1', quantity: 2, finalPrice: 7000 })]),
    }));
    fireEvent.click(screen.getByRole('button', { name: /Transferencia \/ Digital/ }));
    await waitFor(() => expect(sale).toHaveBeenCalledWith(expect.objectContaining({
      items: expect.arrayContaining([expect.objectContaining({ productId: 'carta-1', quantity: 2, finalPrice: 7000 })]),
      expectedTotal: 16000,
    })));
  });

  it('rechaza precios inválidos y permite subir el precio sin editar preventas', () => {
    usePOSCartStore.getState().setConventionSale(false);
    usePOSCartStore.getState().addPOSItem({
      id: 'preventa', productId: 'preventa', variantId: null, name: 'Preventa',
      sku: 'PRE', price: 5000, originalPrice: 5000, listPrice: 5000,
      floorPrice: 0, quantity: 1, isPresale: true,
    });
    renderPOS('/pos');
    expect(screen.queryByRole('button', { name: 'Editar precio de Preventa' })).toBeNull();
    expect(screen.getByText('Preventa: se mantiene el precio reservado.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Editar precio de Carta de prueba' }));
    fireEvent.change(screen.getByLabelText('Precio unitario para esta venta'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(screen.getByRole('alert').textContent).toContain('mayor o igual a $1');
    expect(usePOSCartStore.getState().items[0].price).toBe(10000);
    fireEvent.change(screen.getByLabelText('Precio unitario para esta venta'), { target: { value: '12000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(usePOSCartStore.getState().items[0]).toMatchObject({ price: 12000, finalPrice: 12000 });
  });

  it('envía el total ajustado y la cotización del servidor al cobrar', async () => {
    vi.mocked(posAPI.quoteSale).mockResolvedValue({ total: 12000 });
    const sale = vi.spyOn(posAPI, 'createSale').mockResolvedValue({ orderNumber: 'POS-1', change: 0 } as Awaited<ReturnType<typeof posAPI.createSale>>);
    usePOSCartStore.getState().setConventionSale(false);
    renderPOS('/pos');
    fireEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    const input = await screen.findByLabelText('Total a cobrar (CLP)');
    expect((input as HTMLInputElement).value).toBe('12000');
    fireEvent.change(input, { target: { value: '9000' } });
    fireEvent.click(screen.getByRole('button', { name: /Transferencia \/ Digital/ }));
    await waitFor(() => expect(sale).toHaveBeenCalledWith(expect.objectContaining({
      paymentMethod: 'TRANSFER', checkoutTotal: 9000, expectedTotal: 12000,
    })));
  });

  it('permite recalcular si el precio cambia antes de cobrar', async () => {
    vi.spyOn(posAPI, 'createSale').mockRejectedValue(new ApiError(409, 'El total cambió en el servidor.'));
    usePOSCartStore.getState().setConventionSale(false);
    renderPOS('/pos');
    fireEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    await screen.findByLabelText('Total a cobrar (CLP)');
    fireEvent.click(screen.getByRole('button', { name: /Transferencia \/ Digital/ }));
    expect(await screen.findByText('El total cambió en el servidor.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar cálculo' }));
    await screen.findByLabelText('Total a cobrar (CLP)');
    expect(posAPI.quoteSale).toHaveBeenCalledTimes(2);
  });

  it('mantiene la negociación al recargar su ruta', () => {
    const { unmount } = renderPOS('/pos/negociar');
    unmount();
    renderPOS('/pos/negociar');
    expect(screen.getByTestId('path').textContent).toBe('/pos/negociar');
    expect(screen.getByRole('button', { name: 'Aplicar precio' })).toBeTruthy();
  });

  it('vuelve al selector cuando se quita el último artículo', () => {
    renderPOS();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar Carta de prueba' }));
    expect(screen.getByTestId('path').textContent).toBe('/pos');
    expect(screen.getByPlaceholderText('Buscar o escanear producto...')).toBeTruthy();
  });
});
