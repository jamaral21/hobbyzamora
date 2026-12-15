import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getMarketProvider: vi.fn(),
  setMarketProvider: vi.fn(),
  searchPokeWallet: vi.fn(),
  searchPriceCharting: vi.fn(),
}));

vi.mock('../lib/marketProviderSettings.js', () => ({
  getMarketProvider: mocks.getMarketProvider,
  setMarketProvider: mocks.setMarketProvider,
  providerAvailability: () => ({ POKEWALLET: !!process.env.POKEWALLET_API_KEY, PRICECHARTING: !!process.env.PRICECHARTING_API_TOKEN }),
}));
vi.mock('../lib/pokeWalletProvider.js', () => ({ searchPokeWallet: mocks.searchPokeWallet, PokeWalletError: class extends Error {} }));
vi.mock('../lib/priceCharting.js', () => ({ searchPriceCharting: mocks.searchPriceCharting, PriceChartingError: class extends Error {} }));
vi.mock('../middleware/auth.js', () => ({
  authenticate: (req: any, _res: unknown, next: () => void) => { req.user = { role: req.headers['x-test-role'] || 'STAFF' }; next(); },
  requireRole: (...roles: string[]) => (req: any, res: any, next: () => void) => roles.includes(req.user.role) ? next() : res.sendStatus(403),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('POKEWALLET_API_KEY', 'test-key');
  vi.stubEnv('PRICECHARTING_API_TOKEN', '');
});
afterEach(() => vi.unstubAllEnvs());

async function createApp() {
  const { default: router } = await import('./priceCharting.js');
  const app = express();
  app.use(express.json());
  app.use('/prices', router);
  const server = app.listen(0);
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind');
  return { server, base: `http://127.0.0.1:${address.port}/prices` };
}

describe('sitewide market provider', () => {
  it('uses PokéWallet for appraisal and preserves currency without inventing graded prices', async () => {
    mocks.getMarketProvider.mockResolvedValue('POKEWALLET');
    mocks.searchPokeWallet.mockResolvedValue([{ id: 'poke-1', name: 'Carta', collection: 'Set', marketPrice: 1.25, currency: 'EUR' }]);
    const { server, base } = await createApp();
    try {
      const response = await fetch(`${base}/search?q=Carta&game=one-piece&lang=ALL`);
      expect(response.status).toBe(200);
      expect(mocks.searchPokeWallet).toHaveBeenCalledWith('one-piece', 'Carta', 'test-key', expect.any(String));
      expect(await response.json()).toMatchObject({ provider: 'POKEWALLET', candidates: [{ id: 'poke-1', loosePriceCents: 125, gradedPriceCents: null, currency: 'EUR', provider: 'POKEWALLET' }] });
      expect(mocks.searchPriceCharting).not.toHaveBeenCalled();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('allows only an admin to select a configured provider', async () => {
    const { server, base } = await createApp();
    try {
      const options = { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: 'POKEWALLET' }) };
      expect((await fetch(`${base}/provider`, options)).status).toBe(403);
      expect((await fetch(`${base}/provider`, { ...options, headers: { ...options.headers, 'x-test-role': 'ADMIN' } })).status).toBe(200);
      expect(mocks.setMarketProvider).toHaveBeenCalledWith('POKEWALLET');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});