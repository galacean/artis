// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { takePendingLaunch, writePendingLaunch } from './pending-launch';
import { usePendingLaunch } from './use-pending-launch';

describe('pending launch', () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    sessionStorage.clear();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  });

  it('removes the handoff before returning it', () => {
    const launch = { message: 'Create a page', agentId: 'ui-design' as const, pluginPreferences: { 'ui-design': { output: 'html' as const, device: 'mobile' as const, viewport: { width: 390, height: 844 } } }, attachments: [{ path: 'image/a.png', fileName: 'a.png', mimeType: 'image/png', size: 12 }] };

    writePendingLaunch('project-1', launch);
    expect(takePendingLaunch('project-1')).toEqual(launch);
    expect(takePendingLaunch('project-1')).toBeUndefined();
  });

  it('sends a ready project handoff only once across rerenders', async () => {
    writePendingLaunch('project-1', { message: 'Run once', attachments: [], agentId: 'agent' });
    const send = vi.fn(async () => {});

    function Harness ({ ready }: { ready: boolean }) {
      usePendingLaunch('project-1', ready, send);

      return null;
    }

    await act(async () => { root.render(<Harness ready={false} />); });
    expect(send).not.toHaveBeenCalled();
    await act(async () => { root.render(<Harness ready />); });
    await act(async () => { root.render(<Harness ready />); });
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith({ message: 'Run once', attachments: [], agentId: 'agent' });
  });
});
