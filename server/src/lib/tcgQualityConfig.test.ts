import { describe, expect, it } from 'vitest';
import { DEFAULT_TCG_QUALITIES, validateTcgQualities } from './tcgQualityConfig.js';

describe('TCG quality configuration', () => {
  it('provides provisional example qualities without treating them as a barcode scheme', () => {
    expect(DEFAULT_TCG_QUALITIES.map(({ code }) => code)).toEqual(['NM', 'LP', 'MP', 'HP', 'DMG']);
    expect(validateTcgQualities(DEFAULT_TCG_QUALITIES)).toEqual(DEFAULT_TCG_QUALITIES);
  });

  it('normalizes codes and rejects duplicate or malformed entries', () => {
    expect(validateTcgQualities([{ name: ' Near Mint ', code: 'nm', active: true }])).toEqual([
      { name: 'Near Mint', code: 'NM', active: true },
    ]);
    expect(validateTcgQualities([
      { name: 'Near Mint', code: 'NM', active: true },
      { name: 'Mint', code: 'NM', active: false },
    ])).toBeNull();
    expect(validateTcgQualities([{ name: 'Mint', code: 'NM 1', active: true }])).toBeNull();
    expect(validateTcgQualities([])).toBeNull();
  });
});
