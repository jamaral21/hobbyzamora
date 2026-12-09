const STORAGE_KEY = 'hobbyzamora.checkoutAttempt';

export async function getCheckoutAttempt(data: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
    if (saved?.fingerprint === fingerprint && typeof saved.id === 'string') return saved.id;
  } catch {
    sessionStorage.removeItem(STORAGE_KEY);
  }
  const id = crypto.randomUUID();
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ id, fingerprint }));
  return id;
}

export function clearCheckoutAttempt(orderId: string): void {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
    if (saved?.id === orderId) sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    sessionStorage.removeItem(STORAGE_KEY);
  }
}