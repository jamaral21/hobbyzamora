import { afterEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({ $executeRaw: vi.fn(), $queryRaw: vi.fn() }));
vi.mock('../index.js', () => ({ prisma: database }));

import { getMarketProvider, setMarketProvider } from './marketProviderSettings.js';

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe('market provider settings', () => {
  it('uses the saved provider', async () => {
    database.$queryRaw.mockResolvedValue([{ value: 'POKEWALLET' }]);
    expect(await getMarketProvider()).toBe('POKEWALLET');
  });

  it('defaults to the only configured provider', async () => {
    database.$queryRaw.mockResolvedValue([]);
    vi.stubEnv('POKEWALLET_API_KEY', 'test');
    vi.stubEnv('PRICECHARTING_API_TOKEN', '');
    expect(await getMarketProvider()).toBe('POKEWALLET');
  });

  it('persists the selected provider', async () => {
    await setMarketProvider('PRICECHARTING');
    expect(database.$executeRaw).toHaveBeenCalledTimes(2);
    expect(database.$executeRaw.mock.calls[1]).toContain('PRICECHARTING');
  });
});