// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { AnnotationSurfaceRegistry } from './surface';

it('keeps the same virtual ID scoped to a single viewer and invalidates disposed registrations', async () => {
  const registry = new AnnotationSurfaceRegistry();
  const open = vi.fn(() => true);

  registry.bind(open);
  const api = registry.forItem('card-a', 'Annotate');
  const old = api.registerSurface({ id: 'deck', hitTest: () => undefined });
  const hit = { id: 'title', rect: [.25, .4, .5, .2] as [number, number, number, number], metadata: { page: 3 } };
  const current = api.registerSurface({ id: 'deck', hitTest: () => hit });

  old.dispose();
  expect(old.request({ target: hit })).toBe(false);
  expect(current.request({ target: hit })).toBe(true);
  expect(open).toHaveBeenCalledWith('card-a', expect.objectContaining({ subject: { ...hit, surfaceId: 'deck' } }), [.5, .5], '');
  const signal = new AbortController().signal;
  const selected = await registry.pick('card-a', [.3, .5], signal);

  expect(selected?.subject.metadata).toEqual({ page: 3 });
  expect(await registry.pick('card-b', [.3, .5], signal)).toBeUndefined();
  current.dispose();
  expect(selected?.alive()).toBe(false);
});

it('ignores late picks, malformed controls and oversized context', async () => {
  const registry = new AnnotationSurfaceRegistry();
  const api = registry.forItem('card', 'Annotate');
  const abort = new AbortController();
  const hit = { id: 'title' };

  registry.bind(() => true);
  const old = api.registerSurface({ id: 'one', hitTest: async () => hit });
  const pending = registry.pick('card', [0, 0], abort.signal);

  old.dispose();
  expect(await pending).toBeUndefined();
  const current = api.registerSurface({ id: 'two', hitTest: () => new Promise(() => {}) });

  expect(current.request({ target: { ...hit, metadata: { value: 'x'.repeat(257) } } })).toBe(false);
  expect(current.request({ target: { ...hit, controls: [{ id: 'a', type: 'color', currentValue: 'invalid', label: 'Color' }] } })).toBe(false);
  const waiting = registry.pick('card', [0, 0], abort.signal);

  abort.abort();
  expect(await waiting).toBeUndefined();
});

it('bounds picking latency even if a viewer never replies', async () => {
  vi.useFakeTimers();
  try {
    const registry = new AnnotationSurfaceRegistry();

    registry.forItem('item', 'Annotate').registerSurface({ id: 'bad', hitTest: () => new Promise(() => {}) });
    const pending = registry.pick('item', [.2, .1], new AbortController().signal);

    await vi.advanceTimersByTimeAsync(350);
    expect(await pending).toBeUndefined();
  } finally { vi.useRealTimers(); }
});
