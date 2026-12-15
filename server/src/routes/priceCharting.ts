import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { PriceChartingError, searchPriceCharting } from '../lib/priceCharting.js';
import { PokeWalletError, searchPokeWallet } from '../lib/pokeWalletProvider.js';
import { getMarketProvider, providerAvailability, setMarketProvider } from '../lib/marketProviderSettings.js';

const router = Router();

router.get('/provider', authenticate, requireRole('ADMIN', 'STAFF'), async (_req, res) => {
  try {
    return res.json({ provider: await getMarketProvider(), configured: providerAvailability() });
  } catch {
    return res.status(500).json({ error: 'No se pudo cargar el proveedor de precios.' });
  }
});

router.put('/provider', authenticate, requireRole('ADMIN'), async (req, res) => {
  const provider = req.body?.provider;
  if (provider !== 'PRICECHARTING' && provider !== 'POKEWALLET') return res.status(400).json({ error: 'Proveedor de precios inválido.' });
  const configured = providerAvailability();
  const selectedProvider = provider as keyof typeof configured;
  if (!configured[selectedProvider]) return res.status(400).json({ error: 'El proveedor seleccionado no tiene credenciales configuradas.' });
  try {
    await setMarketProvider(provider);
    return res.json({ provider, configured });
  } catch {
    return res.status(500).json({ error: 'No se pudo guardar el proveedor de precios.' });
  }
});

router.get('/search', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const language = typeof req.query.lang === 'string' ? req.query.lang.toUpperCase() : 'ALL';
  if (query.length < 3 || query.length > 200) {
    return res.status(400).json({ error: 'Ingresa al menos 3 caracteres para buscar.' });
  }
  if (!['ALL', 'EN', 'JP'].includes(language)) {
    return res.status(400).json({ error: 'El idioma debe ser ALL, EN o JP.' });
  }
  try {
    const provider = await getMarketProvider();
    if (provider === 'POKEWALLET') {
      const key = process.env.POKEWALLET_API_KEY?.trim();
      if (!key) return res.status(503).json({ error: 'PokéWallet no está configurado. Puedes tasar manualmente.' });
      const game = typeof req.query.game === 'string' ? req.query.game : 'pokemon';
      if (!['pokemon', 'one-piece', 'mtg', 'yugioh', 'lorcana', 'star-wars-unlimited'].includes(game)) return res.status(400).json({ error: 'Juego TCG inválido.' });
      const candidates = await searchPokeWallet(game, query, key, process.env.POKEWALLET_API_BASE_URL || 'https://api.pokewallet.io');
      return res.json({ provider, candidates: candidates.map((candidate) => ({
        id: candidate.id, name: candidate.name, collection: candidate.collection, number: null, language: null,
        loosePriceCents: candidate.marketPrice == null || !candidate.currency ? null : Math.round(candidate.marketPrice * 100),
        gradedPriceCents: null, currency: candidate.currency ?? null, provider,
      })) });
    }
    const token = process.env.PRICECHARTING_API_TOKEN?.trim();
    if (!token) return res.status(503).json({ error: 'PriceCharting no está configurado. Puedes tasar manualmente.' });
    const candidates = await searchPriceCharting(query, token);
    const filtered = language === 'ALL' ? candidates : candidates.filter((candidate) => candidate.language === language);
    return res.json({ provider, candidates: filtered.slice(0, 20).map((candidate) => ({ ...candidate, currency: 'USD', provider })) });
  } catch (error) {
    if (!(error instanceof PriceChartingError) && !(error instanceof PokeWalletError)) console.error('Trade-in market search failed');
    return res.status(502).json({ error: error instanceof PriceChartingError || error instanceof PokeWalletError ? error.message : 'No se pudo consultar el proveedor de precios.' });
  }
});

export default router;
