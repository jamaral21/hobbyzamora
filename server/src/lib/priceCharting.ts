export interface PriceChartingCandidate {
  id: string;
  name: string;
  collection: string;
  number: string | null;
  language: 'EN' | 'JP' | null;
  loosePriceCents: number | null;
  gradedPriceCents: number | null;
}

export class PriceChartingError extends Error {}

function parsePriceCents(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const parsed = Number(String(value).replace(/[,$\s]/g, ''));
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseLanguage(product: Record<string, unknown>): 'EN' | 'JP' | null {
  const value = [product.language, product.region, product['console-name']]
    .filter((entry): entry is string => typeof entry === 'string')
    .join(' ')
    .toLowerCase();
  if (/japan|japanese|\bjpn\b|\bjp\b/.test(value)) return 'JP';
  if (/english|\beng\b|\busa\b|united states/.test(value)) return 'EN';
  return null;
}

function parseCardNumber(name: string): string | null {
  return name.match(/(?:#|\bno\.?\s*)([a-z0-9-]+)/i)?.[1] ?? null;
}

let nextRequestAt = 0;
let queue: Promise<void> = Promise.resolve();

async function reserveRequestSlot(): Promise<void> {
  const previous = queue;
  let release: () => void = () => {};
  queue = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    const delay = Math.max(0, nextRequestAt - Date.now());
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    nextRequestAt = Date.now() + 1100;
  } finally {
    release();
  }
}

export async function searchPriceCharting(query: string, token: string): Promise<PriceChartingCandidate[]> {
  if (!token.trim()) throw new PriceChartingError('PriceCharting no está configurado.');

  await reserveRequestSlot();
  const url = new URL('https://www.pricecharting.com/api/products');
  url.searchParams.set('t', token);
  url.searchParams.set('q', query);

  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  } catch {
    throw new PriceChartingError('No se pudo conectar con PriceCharting.');
  }
  if (!response.ok) throw new PriceChartingError(`PriceCharting respondió con HTTP ${response.status}.`);

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new PriceChartingError('PriceCharting devolvió una respuesta inválida.');
  }
  if (!payload || typeof payload !== 'object') throw new PriceChartingError('PriceCharting devolvió una respuesta inválida.');
  const result = payload as { status?: unknown; products?: unknown };
  if (result.status !== 'success' || !Array.isArray(result.products)) {
    throw new PriceChartingError('PriceCharting no pudo completar la búsqueda.');
  }

  return result.products.flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return [];
    const product = item as Record<string, unknown>;
    const id = String(product.id ?? '');
    if (!/^\d+$/.test(id) || typeof product['product-name'] !== 'string') return [];
    const name = product['product-name'];
    return [{
      id,
      name,
      collection: typeof product['console-name'] === 'string' ? product['console-name'] : '',
      number: typeof product.number === 'string' || typeof product.number === 'number'
        ? String(product.number)
        : parseCardNumber(name),
      language: parseLanguage(product),
      loosePriceCents: parsePriceCents(product['loose-price'] ?? product.loosePrice),
      gradedPriceCents: parsePriceCents(product['graded-price'] ?? product.gradedPrice),
    }];
  }).slice(0, 20);
}