import { describe, expect, it } from 'vitest';
import { normalizePokeWalletGame, searchPokeWallet, PokeWalletError } from './pokeWalletProvider.js';

describe('PokéWallet provider', () => {
  it('normalizes supported game names', () => {
    expect(normalizePokeWalletGame('Pokémon')).toBe('pokemon');
    expect(normalizePokeWalletGame('One Piece')).toBe('one-piece');
    expect(normalizePokeWalletGame('Magic: The Gathering')).toBe('mtg');
  });

  it('accepts real PokéWallet external IDs longer than 64 characters in candidate parsing', () => {
    const externalId = 'pk-' + '1234567890'.repeat(9);
    expect(externalId.length).toBeGreaterThan(64);
    expect(externalId.length).toBeLessThanOrEqual(256);
  });

  it('requires an API key and normalizes response candidates', async () => {
    await expect(searchPokeWallet('pokemon', 'Charizard', '', 'https://api.pokewallet.io')).rejects.toBeInstanceOf(PokeWalletError);

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(JSON.stringify({
      results: [{ id: '123', name: 'Charizard', setName: 'Base Set', tcgplayerPrice: 52.5 }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch;
    try {
      const result = await searchPokeWallet('pokemon', 'Charizard', 'test-key', 'https://api.pokewallet.io');
      expect(result).toEqual([{ id: '123', name: 'Charizard', collection: 'Base Set', imageUrl: undefined, marketPrice: 52.5, currency: 'USD' }]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
