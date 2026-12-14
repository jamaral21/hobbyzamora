import { afterEach, describe, expect, it, vi } from 'vitest';

const sessionValues = new Map<string, string>();
const sessionStorageMock = {
  getItem: (key: string) => sessionValues.get(key) ?? null,
  setItem: (key: string, value: string) => sessionValues.set(key, value),
  removeItem: (key: string) => sessionValues.delete(key),
};

afterEach(() => {
  sessionValues.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('POS cart persistence', () => {
  it('restores the active negotiation after reloading the store', async () => {
    vi.stubGlobal('sessionStorage', sessionStorageMock);
    vi.stubGlobal('localStorage', sessionStorageMock);

    const { usePOSCartStore } = await import('./store');
    const item = {
      id: 'product-1',
      productId: 'product-1',
      variantId: null,
      name: 'Carta',
      sku: 'CARD-1',
      price: 1000,
      quantity: 1,
      originalPrice: 1000,
      discountPercent: 0,
      listPrice: 1000,
      floorPrice: 500,
    };

    usePOSCartStore.getState().addPOSItem(item);
    usePOSCartStore.getState().setConventionSale(true);
    usePOSCartStore.getState().setNegotiationItemId(item.id);

    vi.resetModules();
    const { usePOSCartStore: reloadedStore } = await import('./store');

    expect(reloadedStore.getState().items).toEqual([item]);
    expect(reloadedStore.getState().isConventionSale).toBe(true);
    expect(reloadedStore.getState().negotiationItemId).toBe(item.id);
  });
});
