import { Router } from 'express';

const router = Router();
const REPORT_WINDOW_MS = 60_000;
const MAX_REPORTS_PER_WINDOW = 300;
let reportWindowStartedAt = Date.now();
let reportsInWindow = 0;

function clean(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/Bearer\s+[^\s"'`]+/gi, 'Bearer [REDACTED]')
    .replace(/[\w.+-]+@[\w.-]+\.[A-Z]{2,}/gi, '[EMAIL]')
    .replace(/\b(?:\+?\d[\d ().-]{7,}\d)\b/g, '[PHONE]')
    .replace(/\b\d{12,19}\b/g, '[NUMBER]')
    .slice(0, maxLength);
}

router.post('/', (req, res) => {
  const now = Date.now();
  if (now - reportWindowStartedAt >= REPORT_WINDOW_MS) {
    reportWindowStartedAt = now;
    reportsInWindow = 0;
  }

  if (reportsInWindow >= MAX_REPORTS_PER_WINDOW) {
    return res.status(429).json({ received: false });
  }

  const body = req.body as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ received: false });
  }

  const incidentId = clean(body.incidentId, 50);
  const route = clean(body.route, 250);
  const message = clean(body.message, 1000);
  if (
    !/^[A-Z0-9-]{8,50}$/.test(incidentId)
    || !route.startsWith('/')
    || route.includes('?')
    || route.includes('#')
    || !message
  ) {
    return res.status(400).json({ received: false });
  }

  reportsInWindow += 1;
  console.error('[client-error]', JSON.stringify({
    incidentId,
    occurredAt: clean(body.occurredAt, 40),
    route,
    name: clean(body.name, 100),
    message,
    stack: clean(body.stack, 5000),
    userAgent: clean(body.userAgent, 300),
  }));

  return res.status(202).json({ received: true });
});

export default router;
