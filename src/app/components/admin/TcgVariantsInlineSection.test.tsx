// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TcgVariantsInlineSection } from './TcgVariantsInlineSection';
import { PriceChartingLink } from './PriceChartingLink';
import { exchangeRateAPI, marketProviderAPI, productsAPI, tcgQualityConfigAPI, tcgVariantAPI, type Product, type TcgVariant } from '../../lib/api';

const product: Product = {
  id: 'product-1', sku: 'CARD-1', name: 'Pikachu', category: 'TCG', price: 5000,
  cost: 0, stock: 0, initialStock: 0, images: [], description: null, status: 'ACTIVE',
};
const variant: TcgVariant = {
  id: 'variant-1', productId: product.id, name: 'Calidad', options: ['Near Mint'],
  qualityCode: 'NM', sku: 'CARD-1-NM', barcode: 'CARD-1-NM', barcodeFormat: 'CODE128',
  imageUrl: '/uploads/products/card.jpg', stock: 1, price: 7500,
};

describe('variantes TCG en el editor de producto', () => {
  beforeEach(() => {
    vi.spyOn(tcgQualityConfigAPI, 'get').mockResolvedValue({ provisional: false, qualities: [{ name: 'Near Mint', code: 'NM', active: true }] });
    vi.spyOn(marketProviderAPI, 'get').mockResolvedValue({ provider: 'POKEWALLET', configured: { POKEWALLET: true, PRICECHARTING: true } });
    vi.spyOn(exchangeRateAPI, 'get').mockResolvedValue({ rates: { USD: 1000, EUR: 1200, CLP: 1 } });
    vi.spyOn(tcgVariantAPI, 'listAdmin').mockResolvedValue({ variants: [] });
    vi.spyOn(productsAPI, 'uploadImage').mockResolvedValue({ url: variant.imageUrl, filename: 'card.jpg' });
    vi.spyOn(tcgVariantAPI, 'searchPokeWallet').mockResolvedValue({
      candidates: [{ id: 'card-123', name: 'Pikachu', collection: 'Base Set', marketPrice: 12, currency: 'USD' }],
    });
    vi.spyOn(tcgVariantAPI, 'searchPriceCharting').mockResolvedValue({
      candidates: [{ id: '456', name: 'Pikachu', collection: 'Base Set', number: null, language: 'EN', loosePriceCents: 1500, gradedPriceCents: null }],
    });
    vi.spyOn(tcgVariantAPI, 'create').mockResolvedValue({ variant });
    vi.spyOn(tcgVariantAPI, 'update').mockResolvedValue({ variant });
    vi.spyOn(tcgVariantAPI, 'setPokeWalletId').mockResolvedValue({ provider: 'POKEWALLET', externalId: 'card-123' });
    vi.spyOn(tcgVariantAPI, 'setPriceChartingId').mockResolvedValue({ priceChartingId: '456' });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  async function fillDraft(manualPrice = true) {
    await screen.findByRole('option', { name: 'Near Mint (NM)' });
    await waitFor(() => expect((screen.getByLabelText('Proveedor de precios') as HTMLSelectElement).value).toBe('POKEWALLET'));
    fireEvent.change(screen.getByLabelText('Juego PokéWallet'), { target: { value: 'one-piece' } });
    fireEvent.change(screen.getByLabelText('Buscar por nombre'), { target: { value: 'Pikachu prueba' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    fireEvent.click(await screen.findByRole('button', { name: /Pikachu.*Base Set/ }));
    await waitFor(() => expect((screen.getByLabelText('Precio de la variante (CLP)') as HTMLInputElement).value).toBe('12000'));
    fireEvent.change(screen.getByLabelText('Calidad'), { target: { value: 'NM' } });
    fireEvent.change(screen.getByLabelText('Stock'), { target: { value: '1' } });
    if (manualPrice) fireEvent.change(screen.getByLabelText('Precio de la variante (CLP)'), { target: { value: '7500' } });
    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!fileInput) throw new Error('No se encontró el selector de imagen');
    fireEvent.change(fileInput, { target: { files: [new File(['card'], 'card.jpg', { type: 'image/jpeg' })] } });
    await screen.findByAltText('Foto de la variante');
  }

  it('busca antes de crear y guarda el precio y vínculo seleccionados', async () => {
    const createParent = vi.fn().mockResolvedValue(product);
    render(<TcgVariantsInlineSection productName="Pikachu" productPrice={5000} onCreateParent={createParent} />);
    await fillDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Crear variante' }));
    await waitFor(() => expect(tcgVariantAPI.setPokeWalletId).toHaveBeenCalledWith(
      product.id, variant.id, 'card-123', { searchQuery: 'Pikachu prueba', searchGame: 'one-piece' },
    ));
    expect(tcgVariantAPI.searchPokeWallet).toHaveBeenCalledWith('one-piece', 'Pikachu prueba');
    expect(tcgVariantAPI.create).toHaveBeenCalledWith(product.id, {
      qualityCode: 'NM', stock: 1, imageUrl: variant.imageUrl, price: 7500,
    });
    expect(createParent).toHaveBeenCalledOnce();
  });

  it('aplica y guarda automáticamente el precio convertido de PokéWallet', async () => {
    render(<TcgVariantsInlineSection productName="Pikachu" productPrice={5000} onCreateParent={async () => product} />);
    await fillDraft(false);
    fireEvent.click(screen.getByRole('button', { name: 'Crear variante' }));
    await waitFor(() => expect(tcgVariantAPI.create).toHaveBeenCalledWith(product.id, {
      qualityCode: 'NM', stock: 1, imageUrl: variant.imageUrl, price: 12000,
    }));
  });

  it('reintenta la vinculación sin volver a crear la variante', async () => {
    vi.mocked(tcgVariantAPI.setPokeWalletId)
      .mockRejectedValueOnce(new Error('Error al vincular'))
      .mockResolvedValueOnce({ provider: 'POKEWALLET', externalId: 'card-123' });
    render(<TcgVariantsInlineSection productName="Pikachu" productPrice={5000} onCreateParent={async () => product} />);
    await fillDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Crear variante' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(tcgVariantAPI.setPokeWalletId).toHaveBeenCalledTimes(2));
    expect(tcgVariantAPI.create).toHaveBeenCalledOnce();
    expect(tcgVariantAPI.update).toHaveBeenCalledOnce();
  });

  it('permite cambiar a PriceCharting antes de crear la variante', async () => {
    render(<TcgVariantsInlineSection productName="Pikachu" productPrice={5000} onCreateParent={async () => product} />);
    await fillDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar vínculo' }));
    fireEvent.change(screen.getByLabelText('Proveedor de precios'), { target: { value: 'PRICECHARTING' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    fireEvent.click(await screen.findByRole('button', { name: /Pikachu.*ID 456/ }));
    await waitFor(() => expect((screen.getByLabelText('Precio de la variante (CLP)') as HTMLInputElement).value).toBe('15000'));
    fireEvent.click(screen.getByRole('button', { name: 'Crear variante' }));
    await waitFor(() => expect(tcgVariantAPI.setPriceChartingId).toHaveBeenCalledWith(product.id, variant.id, '456'));
    expect(tcgVariantAPI.create).toHaveBeenCalledWith(product.id, expect.objectContaining({ price: 15000 }));
    expect(tcgVariantAPI.setPokeWalletId).not.toHaveBeenCalled();
  });

  it('avisa cuando no hay tipo de cambio y permite ingresar el precio manualmente', async () => {
    vi.mocked(exchangeRateAPI.get).mockResolvedValue({ rates: { USD: 0, EUR: 0, CLP: 1 } });
    render(<TcgVariantsInlineSection productName="Pikachu" productPrice={5000} onCreateParent={async () => product} />);
    await screen.findByRole('option', { name: 'Near Mint (NM)' });
    await waitFor(() => expect((screen.getByLabelText('Proveedor de precios') as HTMLSelectElement).value).toBe('POKEWALLET'));
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    fireEvent.click(await screen.findByRole('button', { name: /Pikachu.*Base Set/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('No hay tipo de cambio disponible');
    fireEvent.change(screen.getByLabelText('Precio de la variante (CLP)'), { target: { value: '8000' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('no reemplaza el precio ingresado mientras se consulta el tipo de cambio', async () => {
    let resolveRates: (value: { rates: { USD: number; EUR: number; CLP: number } }) => void = () => {};
    vi.mocked(exchangeRateAPI.get).mockReturnValue(new Promise((resolve) => { resolveRates = resolve; }));
    render(<TcgVariantsInlineSection productName="Pikachu" productPrice={5000} onCreateParent={async () => product} />);
    await screen.findByRole('option', { name: 'Near Mint (NM)' });
    await waitFor(() => expect((screen.getByLabelText('Proveedor de precios') as HTMLSelectElement).value).toBe('POKEWALLET'));
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    fireEvent.click(await screen.findByRole('button', { name: /Pikachu.*Base Set/ }));
    fireEvent.change(screen.getByLabelText('Precio de la variante (CLP)'), { target: { value: '8000' } });
    resolveRates({ rates: { USD: 1000, EUR: 1200, CLP: 1 } });
    await waitFor(() => expect((screen.getByLabelText('Precio de la variante (CLP)') as HTMLInputElement).value).toBe('8000'));
  });

  it('actualiza el precio al vincular PriceCharting a una variante ya creada', async () => {
    const savePrice = vi.spyOn(tcgVariantAPI, 'setManualMarketPrice').mockResolvedValue({
      market: { provider: 'PRICECHARTING', externalId: null, price: 15, priceClp: 15000, currency: 'USD', updatedAt: '2026-01-01T00:00:00Z' },
    });
    const updated = vi.fn();
    window.addEventListener('tcg-market-price-updated', updated);
    try {
      render(<PriceChartingLink productId={product.id} variantId={variant.id} productName="Pikachu" initialId="123" />);
      fireEvent.click(screen.getByRole('button', { name: 'Cambiar vínculo' }));
      fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
      fireEvent.click(await screen.findByRole('button', { name: /Pikachu.*ID 456/ }));
      await waitFor(() => expect(savePrice).toHaveBeenCalledWith(product.id, variant.id, {
        marketPrice: 15, currency: 'USD', externalId: null,
      }));
      await waitFor(() => expect(updated).toHaveBeenCalledOnce());
    } finally {
      window.removeEventListener('tcg-market-price-updated', updated);
    }
  });
});
