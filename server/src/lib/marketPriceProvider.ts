export type MarketPriceProviderName = 'MANUAL' | 'PRICECHARTING' | 'POKEWALLET' | 'TCGPLAYER';

export interface MarketPriceResult {
  externalId: string;
  provider: MarketPriceProviderName;
  marketPrice: number;
  currency: 'USD' | 'CLP';
  sourceStatus: 'LIVE' | 'MANUAL' | 'STALE';
}

export interface MarketPriceProvider {
  name: MarketPriceProviderName;
  search(query: string): Promise<Array<{ id: string; name: string; collection: string }>>;
  getMarketPrice(externalId: string): Promise<MarketPriceResult | null>;
}

export class ManualMarketPriceProvider implements MarketPriceProvider {
  name: MarketPriceProviderName = 'MANUAL';

  async search(_query: string) {
    return [];
  }

  async getMarketPrice(_externalId: string) {
    return null;
  }
}
