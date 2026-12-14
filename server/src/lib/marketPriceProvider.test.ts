import { describe, expect, it } from 'vitest';
import { ManualMarketPriceProvider } from './marketPriceProvider.js';

describe('manual market price provider', () => {
  it('does not make external requests or invent candidate prices', async () => {
    const provider = new ManualMarketPriceProvider();
    expect(await provider.search('Charizard')).toEqual([]);
    expect(await provider.getMarketPrice('manual-1')).toBeNull();
  });
});
