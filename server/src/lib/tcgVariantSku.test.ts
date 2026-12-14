import { describe, expect, it } from 'vitest';
import { createTcgVariantSku } from './tcgVariantSku.js';

describe('TCG variant SKU generation', () => {
  it('creates a stable SKU using the provisional quality code', () => {
    expect(createTcgVariantSku('PKM-001', 'NM')).toBe('PKM-001-NM');
    expect(createTcgVariantSku(' pokémon / 001 ', 'LP')).toBe('POKEMON-001-LP');
  });

  it('rejects invalid product or quality segments', () => {
    expect(() => createTcgVariantSku('', 'NM')).toThrow();
    expect(() => createTcgVariantSku('PKM-001', 'NM 1')).toThrow();
  });
});
