import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../middleware/auth.js', () => ({
  authenticate: (req: any, _res: unknown, next: () => void) => {
    req.user = { id: 'staff-1', email: 'staff@example.invalid', role: 'STAFF' };
    next();
  },
  requireRole: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

afterEach(() => vi.unstubAllEnvs());

describe('trade-in settings endpoint', () => {
  it('returns environment values and HOB-36 defaults', async () => {
    vi.stubEnv('POS_USD_CLP_RATE', '950');
    vi.stubEnv('POS_TRADE_IN_PERCENT', '72');
    vi.stubEnv('POS_TRADE_IN_HIGH_STOCK_PERCENT', '61');
    vi.stubEnv('POS_TRADE_IN_HIGH_STOCK_THRESHOLD', '4');
    vi.resetModules();
    const { default: router } = await import('./tradeInSettings.js');
    const app = express();
    app.use('/settings/trade-in', router);
    const server = app.listen(0);
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind');
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/settings/trade-in`);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        usdClpRate: 950,
        tcgTradeInPercent: 72,
        tcgHighStockTradeInPercent: 61,
        highStockThreshold: 4,
        tcgConditionPercentages: { NM: 100, LP: 85, MP: 70, HP: 50, DMG: 30 },
        storeTradeInPercent: 60,
        roundingIncrement: 500,
      });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
