// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { WorkState } from '@galacean/artis-workspace';
import { WorkSyncStatus } from './work-sync-status';
import { workSyncStatus } from './work-sync-state';

vi.mock('../../shared/api/service-connection', async () => {
  const { AppTransport } = await import('@galacean/artis-app-client');

  return { createAppTransport: () => new AppTransport({ baseURL: 'https://example.test/service' }) };
});
afterEach(() => vi.unstubAllGlobals());

it('does not report an old saved generation as the current change being saved', () => {
  const current = { workId: 'page', status: 'ready', generation: { id: 'new' }, synchronization: { status: 'saved', generationId: 'old' } } as WorkState;

  expect(workSyncStatus(current)).toBe('pending');
  expect(workSyncStatus({ ...current, status: 'invalid' })).toBe('invalid');
  expect(workSyncStatus({ ...current, synchronization: { status: 'conflict', generationId: 'new' } })).toBe('conflict');
  expect(workSyncStatus(undefined)).toBe('unavailable');
});

it('reads diagnostics with GET and aborts when closed without creating a workspace', async () => {
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json({ runtime: { status: 'ready', works: [{ workId: 'page', status: 'invalid', diagnostics: [{ message: '缺少配图，请让 Agent 修复。' }] }] } }));

  vi.stubGlobal('fetch', fetch);
  const container = document.createElement('div');
  const root = createRoot(container);

  try {
    await act(async () => root.render(<WorkSyncStatus projectId='P' conversationId='C' workId='page' />));
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]?.[0]).toBe('https://example.test/service/v1/projects/P/code-workspaces/C');
    const init = fetch.mock.calls[0]?.[1] as RequestInit;

    expect(init.method).toBeUndefined();
    expect(container.textContent).toContain('缺少配图');
    expect(container.textContent).toContain('修改需修复');
  } finally { act(() => root.unmount()); }
  expect((fetch.mock.calls[0]?.[1] as RequestInit).signal?.aborted).toBe(true);
});
