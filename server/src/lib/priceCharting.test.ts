import { afterEach, describe, expect, it, vi } from 'vitest';
import { searchPriceCharting } from './priceCharting.js';

afterEach(() => vi.unstubAllGlobals());

describe('PriceCharting search', () => {
  it('maps candidate IDs and collection names without exposing the token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: 'success',
      products: [{
        id: '123',
        'product-name': 'Charizard #4',
        'console-name': 'Pokemon Base Set English',
        'loose-price': '1250',
        'graded-price': 4500,
      }],
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(searchPriceCharting('charizard #4', 'private-token')).resolves.toEqual([
      {
        id: '123',
        name: 'Charizard #4',
        collection: 'Pokemon Base Set English',
        number: '4',
        language: 'EN',
        loosePriceCents: 1250,
        gradedPriceCents: 4500,
      },
    ]);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0][0])).toContain('q=charizard');
  });

  it('leaves unavailable provider prices unset instead of inventing a value', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: 'success',
      products: [{ id: '456', 'product-name': 'Pikachu', 'console-name': 'Pokemon Japanese' }],
    }), { status: 200 })));
    await expect(searchPriceCharting('Pikachu', 'private-token')).resolves.toMatchObject([
      { id: '456', language: 'JP', loosePriceCents: null, gradedPriceCents: null },
    ]);
  });

  it('rejects missing credentials before calling the provider', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(searchPriceCharting('pikachu', '')).rejects.toThrow('no está configurado');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});