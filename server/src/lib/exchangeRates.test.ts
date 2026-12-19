import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearExchangeRateCache, convertToClp, getClpRates } from './exchangeRates.js';

afterEach(() => {
  clearExchangeRateCache();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('CLP exchange rates', () => {
  it('uses Frankfurter to convert USD and EUR to rounded CLP', async () => {
    vi.stubEnv('POS_USD_CLP_RATE', '900');
    vi.stubEnv('POS_EUR_CLP_RATE', '1000');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      rates: { USD: 0.001, EUR: 0.0009 },
    }), { status: 200 })));

    await expect(convertToClp(10, 'USD')).resolves.toBe(10000);
    await expect(convertToClp(10, 'EUR')).resolves.toBe(11000);
  });

  it('falls back to configured local rates when the service fails', async () => {
    vi.stubEnv('POS_USD_CLP_RATE', '950');
    vi.stubEnv('POS_EUR_CLP_RATE', '1050');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network unavailable')));

    await expect(getClpRates()).resolves.toEqual({ CLP: 1, USD: 950, EUR: 1050 });
  });

  it('returns exact CLP without conversion', async () => {
    await expect(convertToClp(12345, 'CLP')).resolves.toBe(12345);
  });
});
