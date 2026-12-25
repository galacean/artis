// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppClient } from '../../shared/api/app-client';
import { useDaemonHealth } from './use-daemon-health';
import type { DaemonHealthState } from './use-daemon-health';

const health = {
  protocolVersion: 1 as const,
  workspaceProtocolVersion: 1,
  serviceVersion: '1.2.3',
  runtimes: [],
  storage: { ok: true, schemaVersion: 1, journalMode: 'wal' },
  environment: { dataDirectory: '/tmp/agent', platform: 'darwin', arch: 'arm64', nodeVersion: 'v22.0.0' },
};

describe('useDaemonHealth', () => {
  let root: Root;
  let container: HTMLDivElement;
  let state: DaemonHealthState;

  function Harness ({ enabled }: { enabled: boolean }) {
    state = useDaemonHealth(enabled);

    return null;
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    vi.spyOn(AppClient.prototype, 'getHealth').mockResolvedValue(health);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('fetches only while enabled and exposes a shared manual refresh', async () => {
    await act(async () => { root.render(<Harness enabled={false} />); });
    expect(AppClient.prototype.getHealth).not.toHaveBeenCalled();

    await act(async () => { root.render(<Harness enabled />); });
    expect(state.health).toEqual(health);
    expect(AppClient.prototype.getHealth).toHaveBeenCalledOnce();

    await act(async () => { await state.refresh(); });
    expect(AppClient.prototype.getHealth).toHaveBeenCalledTimes(2);
  });

  it('shows service health before Agent discovery completes and updates its pending status afterwards', async () => {
    const discovery = Promise.withResolvers<Awaited<ReturnType<AppClient['getRuntimes']>>>();

    vi.mocked(AppClient.prototype.getHealth).mockResolvedValue({ ...health, runtimes: [{ runtimeId: 'codex', available: false, detecting: true }] });
    vi.spyOn(AppClient.prototype, 'getRuntimes').mockReturnValue(discovery.promise);
    await act(async () => { root.render(<Harness enabled />); });
    expect(state.loading).toBe(false);
    expect(state.health?.environment).toEqual(health.environment);
    expect(state.health?.runtimes[0].detecting).toBe(true);
    await act(async () => { discovery.resolve({ protocolVersion: 1, runtimes: [{ id: 'codex', runtimeId: 'codex', displayName: 'Codex', protocolVersion: 1, capabilities: [], available: true }] }); });
    expect(state.health?.runtimes[0].available).toBe(true);
    expect(state.health?.runtimes[0].detecting).toBeUndefined();
  });
});
