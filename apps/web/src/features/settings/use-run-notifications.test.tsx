// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRunNotifications } from './use-run-notifications';

const { notifyRunTerminal } = vi.hoisted(() => ({ notifyRunTerminal: vi.fn() }));

vi.mock('./notifications', () => ({ notifyRunTerminal }));

describe('useRunNotifications', () => {
  let root: Root;
  let container: HTMLDivElement;

  function Harness ({ state }: { state: string }) {
    useRunNotifications(state, { completionSound: true, successSound: 'soft', failureSound: 'warm', desktop: false });

    return null;
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    notifyRunTerminal.mockReset();
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  });

  it('notifies only on transitions into completed or failed', async () => {
    await act(async () => { root.render(<Harness state='idle' />); });
    await act(async () => { root.render(<Harness state='streaming' />); });
    await act(async () => { root.render(<Harness state='completed' />); });
    await act(async () => { root.render(<Harness state='completed' />); });
    await act(async () => { root.render(<Harness state='idle' />); });
    await act(async () => { root.render(<Harness state='failed' />); });

    expect(notifyRunTerminal).toHaveBeenCalledTimes(2);
    expect(notifyRunTerminal.mock.calls.map(([state]) => state)).toEqual(['completed', 'failed']);
  });
});
