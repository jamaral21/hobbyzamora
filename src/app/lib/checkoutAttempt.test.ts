import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearCheckoutAttempt, getCheckoutAttempt } from './checkoutAttempt';

describe('checkout attempts', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reuses the same attempt until it is resolved or the request changes', async () => {
    const values = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    });
    const first = await getCheckoutAttempt({ userId: 'owner', items: [{ id: 'item', quantity: 1 }] });
    expect(await getCheckoutAttempt({ userId: 'owner', items: [{ id: 'item', quantity: 1 }] })).toBe(first);
    clearCheckoutAttempt('another-order');
    expect(await getCheckoutAttempt({ userId: 'owner', items: [{ id: 'item', quantity: 1 }] })).toBe(first);
    clearCheckoutAttempt(first);
    expect(await getCheckoutAttempt({ userId: 'owner', items: [{ id: 'item', quantity: 1 }] })).not.toBe(first);
    const next = await getCheckoutAttempt({ userId: 'owner', items: [{ id: 'item', quantity: 1 }] });
    expect(await getCheckoutAttempt({ userId: 'owner', items: [{ id: 'item', quantity: 2 }] })).not.toBe(next);
  });
});