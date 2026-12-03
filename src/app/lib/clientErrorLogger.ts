interface ClientErrorReport {
  incidentId: string;
  route: string;
  name: string;
  message: string;
  stack: string;
  occurredAt: string;
  userAgent: string;
}

const reportedIncidents = new Set<string>();

function redact(value: string, maxLength: number): string {
  return value
    .replace(/Bearer\s+[^\s"'`]+/gi, 'Bearer [REDACTED]')
    .replace(/([?&](?:token|secret|password|authorization|email|phone|paymentId|orderId)=)[^&#\s]*/gi, '$1[REDACTED]')
    .replace(/(https?:\/\/[^\s)'"`?#]+)\?[^\s)'"`]*/gi, '$1?[REDACTED]')
    .replace(/[\w.+-]+@[\w.-]+\.[A-Z]{2,}/gi, '[EMAIL]')
    .replace(/\b(?:\+?\d[\d ().-]{7,}\d)\b/g, '[PHONE]')
    .replace(/\b\d{12,19}\b/g, '[NUMBER]')
    .slice(0, maxLength);
}

function sanitizeRoute(pathname: string): string {
  return pathname
    .split('/')
    .map((segment) => {
      if (/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(segment)) return ':id';
      if (segment.length > 32) return ':param';
      return segment;
    })
    .join('/')
    .slice(0, 250);
}

function describeError(error: unknown): { name: string; message: string; stack: string } {
  if (error instanceof Error) {
    return {
      name: redact(error.name || 'Error', 100),
      message: redact(error.message || 'Unknown route error', 1000),
      stack: redact(error.stack || '', 5000),
    };
  }

  if (error && typeof error === 'object') {
    const value = error as { status?: unknown; statusText?: unknown; message?: unknown };
    const status = typeof value.status === 'number' ? `HTTP ${value.status}` : 'RouteError';
    const message = typeof value.statusText === 'string'
      ? value.statusText
      : typeof value.message === 'string'
        ? value.message
        : 'Route failed without an Error object';
    return { name: status, message: redact(message, 1000), stack: '' };
  }

  return { name: 'UnknownError', message: redact(String(error), 1000), stack: '' };
}

export function createClientErrorIncidentId(): string {
  return `HZ-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

export async function reportClientError(error: unknown, pathname: string, incidentId: string): Promise<void> {
  if (reportedIncidents.has(incidentId)) return;
  reportedIncidents.add(incidentId);

  const details = describeError(error);
  const report: ClientErrorReport = {
    incidentId,
    route: sanitizeRoute(pathname),
    ...details,
    occurredAt: new Date().toISOString(),
    userAgent: navigator.userAgent.slice(0, 300),
  };

  try {
    await fetch('/api/client-errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
      keepalive: true,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    // Error reporting must not replace the original route error.
  }
}
