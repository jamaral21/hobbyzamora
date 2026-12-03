import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import clientErrorRoutes from './clientErrors.js';

describe('client error reporting endpoint', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('accepts a sanitized incident report without persisting it to the database', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = express();
    app.use(express.json({ limit: '8kb' }));
    app.use('/api/client-errors', clientErrorRoutes);

    const server = app.listen(0);
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Test server did not bind');

      const response = await fetch(`http://127.0.0.1:${address.port}/api/client-errors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          incidentId: 'HZ-ABC123-XYZ789',
          occurredAt: '2026-12-01T10:00:00.000Z',
          route: '/store/checkout',
          name: 'NotFoundError',
          message: 'insertBefore failed for customer@example.com, phone 56912345678',
          stack: 'NotFoundError: insertBefore',
          userAgent: 'Mobile browser',
        }),
      });

      expect(response.status).toBe(202);
      expect(await response.json()).toEqual({ received: true });
      expect(log).toHaveBeenCalledOnce();
      expect(log.mock.calls[0][1]).not.toContain('customer@example.com');
      expect(log.mock.calls[0][1]).not.toContain('56912345678');
      expect(log.mock.calls[0][1]).toContain('[EMAIL]');
      expect(log.mock.calls[0][1]).toContain('[PHONE]');
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it('rejects a route containing query parameters', async () => {
    const app = express();
    app.use(express.json({ limit: '8kb' }));
    app.use('/api/client-errors', clientErrorRoutes);

    const server = app.listen(0);
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Test server did not bind');

      const response = await fetch(`http://127.0.0.1:${address.port}/api/client-errors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          incidentId: 'HZ-ABC123-QUERY1',
          route: '/store/checkout?token=secret',
          message: 'route failed',
        }),
      });

      expect(response.status).toBe(400);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});
