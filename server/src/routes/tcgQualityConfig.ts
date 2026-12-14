import { Router } from 'express';
import { prisma } from '../index.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { DEFAULT_TCG_QUALITIES, validateTcgQualities } from '../lib/tcgQualityConfig.js';

const router = Router();
const SETTINGS_KEY = 'tcg_quality_examples';

async function ensureSettingsTable() {
  await prisma.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
  );
}

router.get('/', authenticate, requireRole('ADMIN', 'STAFF'), async (_req, res) => {
  try {
    await ensureSettingsTable();
    const rows = await prisma.$queryRawUnsafe<Array<{ value: string }>>(
      'SELECT value FROM site_settings WHERE key = ? LIMIT 1',
      SETTINGS_KEY,
    );

    if (!rows[0]) {
      return res.json({ provisional: true, qualities: DEFAULT_TCG_QUALITIES });
    }

    const qualities = validateTcgQualities(JSON.parse(rows[0].value));
    if (!qualities) return res.status(500).json({ error: 'La configuración de calidades TCG guardada no es válida' });
    return res.json({ provisional: false, qualities });
  } catch (error) {
    console.error('Get TCG quality config error:', error);
    return res.status(500).json({ error: 'No se pudo cargar la configuración de calidades TCG' });
  }
});

router.put('/', authenticate, requireRole('ADMIN', 'STAFF'), async (req, res) => {
  const qualities = validateTcgQualities(req.body?.qualities);
  if (!qualities) {
    return res.status(400).json({ error: 'Revisa nombres, códigos únicos y estados de las calidades' });
  }

  try {
    await ensureSettingsTable();
    await prisma.$executeRawUnsafe(
      `INSERT INTO site_settings (key, value, updatedAt)
       VALUES (?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = CURRENT_TIMESTAMP`,
      SETTINGS_KEY,
      JSON.stringify(qualities),
    );
    return res.json({ provisional: false, qualities });
  } catch (error) {
    console.error('Save TCG quality config error:', error);
    return res.status(500).json({ error: 'No se pudo guardar la configuración de calidades TCG' });
  }
});

export default router;
