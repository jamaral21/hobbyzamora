import type { TradeInSettings } from './api';

export function roundToIncrement(value: number, increment: number): number {
  if (!Number.isFinite(value) || value <= 0 || !Number.isSafeInteger(increment) || increment <= 0) return 0;
  return Math.round(value / increment) * increment;
}

export function calculateTcgTradeInOffer(input: {
  marketPriceCents: number | null | undefined;
  settings: TradeInSettings | null;
  condition: keyof TradeInSettings['tcgConditionPercentages'];
  inStock: number;
}): number | null {
  const { marketPriceCents, settings, condition, inStock } = input;
  if (!settings || !settings.usdClpRate || !marketPriceCents || marketPriceCents <= 0) return null;
  const exchangePercent = inStock >= settings.highStockThreshold
    ? settings.tcgHighStockTradeInPercent
    : settings.tcgTradeInPercent;
  const clpMarketValue = (marketPriceCents / 100) * settings.usdClpRate;
  return roundToIncrement(
    clpMarketValue * settings.tcgConditionPercentages[condition] / 100 * exchangePercent / 100,
    settings.roundingIncrement,
  );
}

export function calculateStoreTradeInOffer(input: {
  salePrice: number;
  settings: TradeInSettings | null;
  condition: keyof TradeInSettings['storeConditionPercentages'];
}): number | null {
  const { salePrice, settings, condition } = input;
  if (!settings || !Number.isFinite(salePrice) || salePrice <= 0) return null;
  return roundToIncrement(
    salePrice * settings.storeConditionPercentages[condition] / 100 * settings.storeTradeInPercent / 100,
    settings.roundingIncrement,
  );
}

export function expectedTradeInMargin(resaleValue: number | null | undefined, offer: number): number | null {
  if (resaleValue == null || !Number.isFinite(resaleValue) || !Number.isFinite(offer)) return null;
  return Math.round(resaleValue - offer);
}
