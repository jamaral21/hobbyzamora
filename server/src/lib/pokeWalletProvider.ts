export interface PokeWalletCandidate {
  id: string;
  name: string;
  collection: string;
  imageUrl?: string;
  marketPrice?: number;
  currency?: 'USD' | 'EUR';
}

export class PokeWalletError extends Error {}

export function normalizePokeWalletGame(game: string): string {
  const normalized = game
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const aliases: Record<string, string> = {
    pokemon: 'pokemon',
    'one-piece': 'one-piece',
    mtg: 'mtg',
    'magic-the-gathering': 'mtg',
    'yu-gi-oh': 'yugioh',
    yugioh: 'yugioh',
    lorcana: 'lorcana',
    'star-wars-unlimited': 'star-wars-unlimited',
  };

  return aliases[normalized] || normalized;
}

function priceFromArray(value: unknown): number | null {
  if (!Array.isArray(value)) return null;
  for (const entry of value) {
    if (typeof entry === 'number') {
      if (Number.isFinite(entry)) return entry;
      continue;
    }
    if (entry && typeof entry === 'object') {
      const record = entry as Record<string, unknown>;
      const candidate = firstNumber(record.market_price, record.market, record.trend, record.avg, record.price, record.value, record.amount, record.usd, record.eur);
      if (candidate !== null) return candidate;
    }
  }
  return null;
}

function firstNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
      const parsed = Number(value.replace(/[$€,\s]/g, ''));
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

export async function searchPokeWallet(game: string, query: string, apiKey: string, baseUrl: string): Promise<PokeWalletCandidate[]> {
  if (!apiKey.trim()) throw new PokeWalletError('PokéWallet no está configurado.');
  const gameSlug = normalizePokeWalletGame(game);
  if (!gameSlug) throw new PokeWalletError('Selecciona un juego válido.');

  const url = new URL('/search', baseUrl);
  url.searchParams.set('q', query);
  url.searchParams.set('game', gameSlug);

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { 'X-API-Key': apiKey },
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new PokeWalletError('No se pudo conectar con PokéWallet.');
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new PokeWalletError('La clave de PokéWallet no es válida o no tiene acceso.');
    if (response.status === 429) throw new PokeWalletError('PokéWallet excedió su límite de peticiones.');
    throw new PokeWalletError(`PokéWallet respondió con HTTP ${response.status}.`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new PokeWalletError('PokéWallet devolvió una respuesta inválida.');
  }

  const items = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object'
      ? ((payload as Record<string, unknown>).results
        || (payload as Record<string, unknown>).data
        || (payload as Record<string, unknown>).items
        || [])
      : [];

  if (!Array.isArray(items)) throw new PokeWalletError('PokéWallet devolvió una respuesta inesperada.');

  return items.flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return [];
    const record = item as Record<string, unknown>;
    const cardInfo = record.card_info && typeof record.card_info === 'object'
      ? record.card_info as Record<string, unknown>
      : record;
    const images = record.images && typeof record.images === 'object'
      ? record.images as Record<string, unknown>
      : {};
    const tcgplayer = record.tcgplayer && typeof record.tcgplayer === 'object'
      ? record.tcgplayer as Record<string, unknown>
      : {};
    const cardmarket = record.cardmarket && typeof record.cardmarket === 'object'
      ? record.cardmarket as Record<string, unknown>
      : {};

    const id = String(record.id ?? cardInfo.id ?? record.cardId ?? record.sku ?? '');
    const name = typeof cardInfo.name === 'string'
      ? cardInfo.name
      : typeof record.name === 'string'
        ? record.name
        : typeof record.cardName === 'string'
          ? record.cardName
          : '';
    if (!id || !name) return [];

    const collection = typeof cardInfo.set_name === 'string'
      ? cardInfo.set_name
      : typeof cardInfo.set === 'string'
        ? cardInfo.set
        : typeof record.setName === 'string'
          ? record.setName
          : typeof record.collection === 'string'
            ? record.collection
            : typeof record.set === 'string'
              ? record.set
              : '';
    const usd = firstNumber(
      priceFromArray(tcgplayer.prices),
      tcgplayer.market_price,
      tcgplayer.price,
      tcgplayer.low,
      record.marketPriceUsd,
      record.tcgplayerPrice,
      record.usdPrice,
      record.priceUsd,
    );
    const eur = firstNumber(
      priceFromArray(cardmarket.prices),
      cardmarket.market_price,
      cardmarket.price,
      cardmarket.low,
      record.marketPriceEur,
      record.cardmarketPrice,
      record.eurPrice,
      record.priceEur,
    );

    return [{
      id,
      name,
      collection,
      imageUrl: typeof images.large === 'string'
        ? images.large
        : typeof images.small === 'string'
          ? images.small
          : typeof record.imageUrl === 'string'
            ? record.imageUrl
            : typeof record.image === 'string'
              ? record.image
              : undefined,
      marketPrice: usd ?? eur ?? undefined,
      currency: usd !== null ? 'USD' as const : eur !== null ? 'EUR' as const : undefined,
    }];
  }).slice(0, 20);
}
