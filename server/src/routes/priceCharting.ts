import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { PriceChartingError, searchPriceCharting } from '../lib/priceCharting.js';

const router = Router();

router.get('/search', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const language = typeof req.query.lang === 'string' ? req.query.lang.toUpperCase() : 'ALL';
  if (query.length < 3 || query.length > 200) {
    return res.status(400).json({ error: 'Ingresa al menos 3 caracteres para buscar.' });
  }
  if (!['ALL', 'EN', 'JP'].includes(language)) {
    return res.status(400).json({ error: 'El idioma debe ser ALL, EN o JP.' });
  }
  const token = process.env.PRICECHARTING_API_TOKEN?.trim();
  if (!token) return res.status(503).json({ error: 'PriceCharting no está configurado. Puedes tasar manualmente.' });

  try {
    const candidates = await searchPriceCharting(query, token);
    const filtered = language === 'ALL' ? candidates : candidates.filter((candidate) => candidate.language === language);
    return res.json({ candidates: filtered.slice(0, 20) });
  } catch (error) {
    if (!(error instanceof PriceChartingError)) console.error('Trade-in PriceCharting search failed');
    return res.status(502).json({ error: error instanceof Error ? error.message : 'PriceCharting no está disponible.' });
  }
});

export default router;
