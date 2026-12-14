import { describe, expect, it } from 'vitest';
import { calculateStoreTradeInOffer, calculateTcgTradeInOffer, expectedTradeInMargin } from './tradeInPricing';
import type { TradeInSettings } from './api';

const settings: TradeInSettings = {
  usdClpRate: 1000,
  tcgTradeInPercent: 70,
  tcgHighStockTradeInPercent: 60,
  highStockThreshold: 3,
  tcgConditionPercentages: { NM: 100, LP: 85, MP: 70, HP: 50, DMG: 30 },
  storeConditionPercentages: { SEALED: 100, OPENED_COMPLETE: 70, INCOMPLETE: 40 },
  storeTradeInPercent: 60,
  roundingIncrement: 500,
};

describe('trade-in appraisal formulas', () => {
  it('converts PriceCharting USD cents, applies condition/stock rates and rounds to 500', () => {
    expect(calculateTcgTradeInOffer({ marketPriceCents: 1000, settings, condition: 'NM', inStock: 0 })).toBe(7000);
    expect(calculateTcgTradeInOffer({ marketPriceCents: 1000, settings, condition: 'NM', inStock: 3 })).toBe(6000);
  });

  it('does not invent a TCG appraisal without a configured exchange rate or provider price', () => {
    expect(calculateTcgTradeInOffer({ marketPriceCents: null, settings, condition: 'NM', inStock: 0 })).toBeNull();
    expect(calculateTcgTradeInOffer({ marketPriceCents: 1000, settings: { ...settings, usdClpRate: null }, condition: 'NM', inStock: 0 })).toBeNull();
  });

  it('applies store condition and trade-in percentages before rounding', () => {
    expect(calculateStoreTradeInOffer({ salePrice: 10000, settings, condition: 'OPENED_COMPLETE' })).toBe(4000);
    expect(calculateStoreTradeInOffer({ salePrice: 10000, settings, condition: 'INCOMPLETE' })).toBe(2500);
  });

  it('calculates margin against resale value', () => {
    expect(expectedTradeInMargin(10000, 7000)).toBe(3000);
    expect(expectedTradeInMargin(null, 7000)).toBeNull();
  });
});
