import { expect, it, vi } from 'vitest';
import { createPageLoader } from './page-loader';

it('starts a direct page immediately and reuses the same module load', async () => {
  const load = vi.fn(async () => ({ default: 'App' }));
  const page = createPageLoader(load, true);

  expect(load).toHaveBeenCalledOnce();
  expect(page()).toBe(page());
  await expect(page()).resolves.toEqual({ default: 'App' });
});

it('does not initialize service-bound clients until the pairing gate requests the page', async () => {
  const load = vi.fn(async () => ({ default: 'Paired App' }));
  const page = createPageLoader(load, false);

  expect(load).not.toHaveBeenCalled();
  await expect(page()).resolves.toEqual({ default: 'Paired App' });
  expect(load).toHaveBeenCalledOnce();
});
