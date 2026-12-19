// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProductEditor } from './ProductEditor';
import { exchangeRateAPI, marketProviderAPI, productsAPI, tcgQualityConfigAPI, tcgVariantAPI, type Product, type TcgVariant } from '../../lib/api';

vi.mock('../../hooks/useData', () => ({
  useStoreSections: () => ({ data: [] }),
}));

const variant: TcgVariant = {
  id: 'variant-1', productId: 'product-1', name: 'Calidad', options: ['Near Mint'],
  qualityCode: 'NM', sku: 'CARD-1-NM', barcode: 'CARD-1-NM', barcodeFormat: 'CODE128',
  imageUrl: '/uploads/products/card.jpg', stock: 1, price: 12000,
};

describe('crear una variante desde el editor de producto', () => {
  beforeEach(() => {
    vi.spyOn(productsAPI, 'getSuggestedSku').mockResolvedValue({ sku: 'HBZ-PKM-001', prefix: 'PKM' });
    vi.spyOn(productsAPI, 'uploadImage').mockResolvedValue({ url: variant.imageUrl, filename: 'card.jpg' });
    vi.spyOn(tcgQualityConfigAPI, 'get').mockResolvedValue({
      provisional: false,
      qualities: [{ name: 'Near Mint', code: 'NM', active: true }],
    });
    vi.spyOn(marketProviderAPI, 'get').mockResolvedValue({ provider: 'PRICECHARTING', configured: { PRICECHARTING: true, POKEWALLET: true } });
    vi.spyOn(exchangeRateAPI, 'get').mockResolvedValue({ rates: { USD: 1000, EUR: 1200, CLP: 1 } });
    vi.spyOn(tcgVariantAPI, 'searchPriceCharting').mockResolvedValue({
      candidates: [{ id: '123', name: 'Pikachu', collection: 'Base Set', number: null, language: 'EN', loosePriceCents: 1200, gradedPriceCents: null }],
    });
    vi.spyOn(tcgVariantAPI, 'setPriceChartingId').mockResolvedValue({ priceChartingId: '123' });
    vi.spyOn(tcgVariantAPI, 'listAdmin').mockResolvedValue({ variants: [] });
    vi.spyOn(tcgVariantAPI, 'create').mockResolvedValue({ variant });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  async function fillVariant(manualPrice = true) {
    fireEvent.click(screen.getByLabelText('Este producto se vende por calidad TCG'));
    await screen.findByRole('option', { name: 'Near Mint (NM)' });
    fireEvent.change(screen.getByLabelText('Calidad'), { target: { value: 'NM' } });
    fireEvent.change(screen.getAllByLabelText('Stock', { selector: 'input', exact: true })[1], { target: { value: '1' } });
    if (manualPrice) fireEvent.change(screen.getByLabelText('Precio de la variante (CLP)'), { target: { value: '12000' } });
    const fileInput = document.querySelector<HTMLInputElement>('input[accept="image/png,image/jpeg,image/webp"]');
    if (!fileInput) throw new Error('No se encontró el selector de imagen de variante');
    fireEvent.change(fileInput, { target: { files: [new File(['card'], 'card.jpg', { type: 'image/jpeg' })] } });
    await screen.findByAltText('Foto de la variante');
  }

  it('crea el producto padre con los datos ingresados y no falla si la API devuelve imágenes serializadas', async () => {
    const saved = vi.fn(async (data: Partial<Product>) => JSON.parse(JSON.stringify({
      ...data, id: 'product-1', images: '["/uploads/products/card.jpg"]',
    })));
    function Editor() {
      const [product, setProduct] = useState<Product | undefined>();
      return <ProductEditor product={product} onCancel={() => {}} onSave={async (data) => {
        const result = await saved(data);
        setProduct(result);
        return result;
      }} />;
    }

    render(<Editor />);
    fireEvent.change(screen.getByLabelText('Nombre del Producto'), { target: { value: 'Pikachu' } });
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: 'Pokémon TCG' } });
    await fillVariant(false);
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    fireEvent.click(await screen.findByRole('button', { name: /Pikachu.*ID 123/ }));
    await waitFor(() => expect((screen.getByLabelText('Precio de la variante (CLP)') as HTMLInputElement).value).toBe('12000'));
    fireEvent.click(screen.getByRole('button', { name: 'Crear variante' }));
    await waitFor(() => expect(tcgVariantAPI.create).toHaveBeenCalledWith('product-1', {
      qualityCode: 'NM', stock: 1, imageUrl: variant.imageUrl, price: 12000,
    }));
    expect(saved).toHaveBeenCalledOnce();
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ name: 'Pikachu', category: 'Pokémon TCG', price: 12000 }));
    await waitFor(() => expect(tcgVariantAPI.setPriceChartingId).toHaveBeenCalledWith('product-1', 'variant-1', '123'));
    expect(screen.getByAltText('Product 1').getAttribute('src')).toBe(variant.imageUrl);
    expect((screen.getByLabelText('Nombre del Producto') as HTMLInputElement).value).toBe('Pikachu');
  });

  it('muestra los campos requeridos sin enviar el producto incompleto', async () => {
    const onSave = vi.fn();
    render(<ProductEditor onSave={onSave} onCancel={() => {}} />);
    await fillVariant();
    fireEvent.click(screen.getByRole('button', { name: 'Crear variante' }));
    expect((await screen.findByRole('alert')).textContent).toContain('nombre, categoría');
    expect(onSave).not.toHaveBeenCalled();
    expect(tcgVariantAPI.create).not.toHaveBeenCalled();
  });

  it('mantiene abierto el producto TCG nuevo y permite terminar al guardar nuevamente', async () => {
    const savedProduct: Product = {
      id: 'product-1', sku: 'HBZ-PKM-001', name: 'Pikachu', category: 'Pokémon TCG',
      price: 12000, cost: 0, stock: 0, initialStock: 0, images: [], description: null, status: 'ACTIVE',
    };
    const onSave = vi.fn().mockResolvedValue(savedProduct);
    render(<ProductEditor onSave={onSave} onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText('Nombre del Producto'), { target: { value: 'Pikachu' } });
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: 'Pokémon TCG' } });
    fireEvent.click(screen.getByLabelText('Este producto se vende por calidad TCG'));
    await waitFor(() => expect((screen.getByLabelText('SKU') as HTMLInputElement).value).toBe('HBZ-PKM-001'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar producto y continuar con variantes' }));
    await screen.findByText('Producto guardado. Ahora puedes agregar las variantes TCG.');
    expect(onSave).toHaveBeenNthCalledWith(1, expect.anything(), { keepOpenForTcg: true });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar Producto' }));
    await waitFor(() => expect(onSave).toHaveBeenNthCalledWith(2, expect.anything(), { keepOpenForTcg: false }));
    expect(await screen.findByText('Producto guardado correctamente.')).toBeTruthy();
  });

  it('muestra junto al botón los campos inválidos y errores del guardado', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('No se pudo guardar en el servidor.'));
    render(<ProductEditor onSave={onSave} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Producto' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Revisa los campos obligatorios');
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Nombre del Producto'), { target: { value: 'Pikachu' } });
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: 'Pokémon TCG' } });
    await waitFor(() => expect((screen.getByLabelText('SKU') as HTMLInputElement).value).toBe('HBZ-PKM-001'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Producto' }));
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo guardar en el servidor.');
  });
});
