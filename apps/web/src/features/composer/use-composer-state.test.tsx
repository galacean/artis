// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useComposerState } from './use-composer-state';
import type { ComposerState } from './use-composer-state';

describe('useComposerState', () => {
  let root: Root;
  let container: HTMLDivElement;
  let state: ComposerState;

  function Harness () {
    state = useComposerState({ enabled: true });

    return null;
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  });

  it('clears on submit start and restores the draft when the handler fails', async () => {
    await act(async () => { root.render(<Harness />); });
    await act(async () => { state.setMessage('keep this'); });

    await act(async () => {
      await state.submit(async () => { throw new Error('offline'); }, { clearOn: 'start' });
    });

    expect(state.message).toBe('keep this');
    expect(state.error).toBe('offline');
    expect(state.sending).toBe(false);
  });

  it('clears only after a successful submit when clearOn is success', async () => {
    await act(async () => { root.render(<Harness />); });
    await act(async () => { state.setMessage('send this'); });
    const handler = vi.fn(async () => {});

    await act(async () => { await state.submit(handler, { clearOn: 'success' }); });

    expect(handler).toHaveBeenCalledWith('send this', []);
    expect(state.message).toBe('');
    expect(state.error).toBeUndefined();
  });

  it.each(['resolve', 'reject'] as const)('releases a stopped submission and ignores its late %s', async outcome => {
    await act(async () => { root.render(<Harness />); });
    await act(async () => { state.setMessage('first'); });
    const first = Promise.withResolvers<void>();
    const next = Promise.withResolvers<void>();
    let pending!: Promise<boolean>;
    let sendingNext!: Promise<boolean>;

    await act(async () => { pending = state.submit(() => first.promise, { clearOn: 'success' }); });
    expect(state.sending).toBe(true);
    await act(async () => { state.cancelSubmission(); state.setMessage('next'); });
    expect(state.sending).toBe(false);
    expect(state.canSubmit).toBe(true);
    await act(async () => { sendingNext = state.submit(() => next.promise, { clearOn: 'success' }); });
    await act(async () => {
      if (outcome === 'resolve') { first.resolve(); } else { first.reject(new Error('late failure')); }
      await pending;
    });
    expect(state.message).toBe('next');
    expect(state.error).toBeUndefined();
    expect(state.sending).toBe(true);
    await act(async () => { next.resolve(); await sendingNext; });
    expect(state.sending).toBe(false);
  });
});
