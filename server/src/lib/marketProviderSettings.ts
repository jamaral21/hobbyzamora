import { prisma } from '../index.js';

export type MarketProvider = 'PRICECHARTING' | 'POKEWALLET';

export function providerAvailability() {
  return {
    PRICECHARTING: Boolean(process.env.PRICECHARTING_API_TOKEN?.trim()),
    POKEWALLET: Boolean(process.env.POKEWALLET_API_KEY?.trim()),
  };
}

async function ensureSettingsTable() {
  await prisma.$executeRaw`CREATE TABLE IF NOT EXISTS site_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`;
}

export async function getMarketProvider(): Promise<MarketProvider> {
  await ensureSettingsTable();
  const rows = await prisma.$queryRaw<Array<{ value: string }>>`SELECT value FROM site_settings WHERE key = ${'market_price_provider'} LIMIT 1`;
  if (rows[0]?.value === 'PRICECHARTING' || rows[0]?.value === 'POKEWALLET') return rows[0].value;
  const availability = providerAvailability();
  return availability.POKEWALLET && !availability.PRICECHARTING ? 'POKEWALLET' : 'PRICECHARTING';
}

export async function setMarketProvider(provider: MarketProvider) {
  await ensureSettingsTable();
  await prisma.$executeRaw`INSERT INTO site_settings (key, value, updatedAt)
    VALUES (${'market_price_provider'}, ${provider}, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = CURRENT_TIMESTAMP`;
}