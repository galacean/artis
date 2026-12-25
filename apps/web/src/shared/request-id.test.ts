import { expect, it, vi } from 'vitest';
import { requestId } from './request-id';

it('can submit independent mutations on an HTTP development domain without randomUUID', () => {
  const getRandomValues = globalThis.crypto.getRandomValues.bind(globalThis.crypto);

  vi.stubGlobal('crypto', { getRandomValues });
  try {
    const id = requestId();

    expect(id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    expect(requestId()).not.toBe(id);
  } finally {
    vi.unstubAllGlobals();
  }
});
