export type SupportedCurrency = 'USD' | 'EUR' | 'CLP';

interface ExchangeRateCache {
  expiresAt: number;
  rates: Partial<Record<SupportedCurrency, number>>;
}

let cache: ExchangeRateCache | null = null;

function configuredRate(currency: SupportedCurrency): number | null {
  if (currency === 'CLP') return 1;
  const key = currency === 'USD' ? 'POS_USD_CLP_RATE' : 'POS_EUR_CLP_RATE';
  const configured = Number(process.env[key] || '0');
  return Number.isFinite(configured) && configured > 0 ? configured : null;
}

export function roundTo500(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value / 500) * 500;
}

export function clearExchangeRateCache(): void {
  cache = null;
}

export async function getClpRates(): Promise<Record<SupportedCurrency, number>> {
  if (cache && cache.expiresAt > Date.now()) {
    return {
      CLP: 1,
      USD: cache.rates.USD ?? configuredRate('USD') ?? 0,
      EUR: cache.rates.EUR ?? configuredRate('EUR') ?? 0,
    };
  }

  let usd = configuredRate('USD');
  let eur = configuredRate('EUR');

  try {
    const response = await fetch('https://api.frankfurter.app/latest?from=CLP&to=USD,EUR', {
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`Exchange-rate service returned HTTP ${response.status}`);
    const payload = await response.json() as { rates?: Partial<Record<'USD' | 'EUR', number>> };
    const usdPerClp = payload.rates?.USD;
    const eurPerClp = payload.rates?.EUR;
    if (usdPerClp != null && usdPerClp > 0) usd = 1 / usdPerClp;
    if (eurPerClp != null && eurPerClp > 0) eur = 1 / eurPerClp;
  } catch {
    try {
      const response = await fetch('https://open.er-api.com/v6/latest/CLP', {
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error(`Exchange-rate backup returned HTTP ${response.status}`);
      const payload = await response.json() as { result?: string; rates?: Partial<Record<'USD' | 'EUR', number>> };
      if (payload.result === 'success') {
        const usdPerClp = payload.rates?.USD;
        const eurPerClp = payload.rates?.EUR;
        if (usdPerClp != null && usdPerClp > 0) usd = 1 / usdPerClp;
        if (eurPerClp != null && eurPerClp > 0) eur = 1 / eurPerClp;
      }
    } catch {
      // Keep configured environment rates or null behavior below.
    }
  }

  cache = {
    expiresAt: Date.now() + (usd != null || eur != null ? 12 : 1) * 60 * 60 * 1000,
    rates: {
      USD: usd ?? 0,
      EUR: eur ?? 0,
    },
  };

  return {
    CLP: 1,
    USD: cache.rates.USD ?? 0,
    EUR: cache.rates.EUR ?? 0,
  };
}

export async function convertToClp(amount: number, currency: SupportedCurrency): Promise<number | null> {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (currency === 'CLP') return Math.round(amount);
  const rates = await getClpRates();
  const rate = rates[currency];
  return rate > 0 ? roundTo500(amount * rate) : null;
}
