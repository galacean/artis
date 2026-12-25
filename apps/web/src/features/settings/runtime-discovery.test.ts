import { afterEach, expect, it, vi } from 'vitest';
import { RuntimeDiscovery } from './runtime-discovery';
import type { AppClient } from '../../shared/api/app-client';

afterEach(() => { vi.useRealTimers(); });

it('publishes a usable Agent and service health before the slower Agent or profiles finish', async () => {
  vi.useFakeTimers();
  const profiles = Promise.withResolvers<{ protocolVersion: 1; profiles: [] }>();
  const client = {
    getHealth: vi.fn(async () => ({})),
    getProviderProfiles: vi.fn(() => profiles.promise),
    getRuntimes: vi.fn().mockResolvedValueOnce({ runtimes: [
      { runtimeId: 'codex', available: true }, { runtimeId: 'agy', available: false, detecting: true },
    ] }).mockResolvedValue({ runtimes: [{ runtimeId: 'codex', available: true }, { runtimeId: 'agy', available: false }] }),
  };
  const discovery = new RuntimeDiscovery(client as unknown as AppClient);
  const pending = discovery.refresh();

  await vi.advanceTimersByTimeAsync(0);
  expect(discovery.snapshot()).toMatchObject({ daemonOnline: true, profilesReady: false, runtimes: [{ available: true }, { detecting: true }] });
  expect(discovery.refresh()).toBe(pending);
  profiles.resolve({ protocolVersion: 1, profiles: [] });
  await vi.advanceTimersByTimeAsync(200);
  await pending;
  await discovery.refresh();
  expect(client.getRuntimes).toHaveBeenCalledTimes(2);
  await discovery.refresh(true);
  expect(client.getRuntimes).toHaveBeenLastCalledWith(expect.any(AbortSignal), { background: true, refresh: true });
});

it('keeps local Agent availability when provider profiles fail', async () => {
  const discovery = new RuntimeDiscovery({
    getHealth: async () => ({}),
    getProviderProfiles: async () => { throw new Error('Profiles unavailable'); },
    getRuntimes: async () => ({ runtimes: [{ runtimeId: 'codex', available: true }] }),
  } as unknown as AppClient);

  await discovery.refresh();
  expect(discovery.snapshot()).toMatchObject({ daemonOnline: true, profilesReady: false, runtimes: [{ available: true }] });
});

it('shares on-demand catalogs and drops a response from before a manual refresh', async () => {
  const old = Promise.withResolvers<{ models: { id: string; label: string }[] }>();
  const current = { models: [{ id: 'current', label: 'Current' }], modelsSource: 'live' };
  const getRuntimeModels = vi.fn().mockReturnValueOnce(old.promise).mockResolvedValue(current);
  const discovery = new RuntimeDiscovery({
    getHealth: async () => ({}),
    getProviderProfiles: async () => ({ profiles: [] }),
    getRuntimes: async () => ({ runtimes: [{ runtimeId: 'cli', available: true, modelsOnDemand: true }] }),
    getRuntimeModels,
  } as unknown as AppClient);

  await discovery.refresh();
  expect(getRuntimeModels).not.toHaveBeenCalled();
  const pending = discovery.loadModels('cli');

  expect(discovery.loadModels('cli')).toBe(pending);
  await discovery.refresh(true);
  await discovery.loadModels('cli');
  old.resolve({ models: [{ id: 'stale', label: 'Stale' }] });
  await pending;
  expect(discovery.snapshot().runtimes[0]).toMatchObject(current);
  expect(getRuntimeModels).toHaveBeenCalledTimes(2);
});

it('retains the completed model list while another agent is still being detected', async () => {
  vi.useFakeTimers();
  const cli = { runtimeId: 'cli', available: true, modelsOnDemand: true, version: '1' };
  const models = [{ id: 'model', label: 'Model' }];
  const discovery = new RuntimeDiscovery({
    getHealth: async () => ({}),
    getProviderProfiles: async () => ({ profiles: [] }),
    getRuntimes: vi.fn().mockResolvedValueOnce({ runtimes: [cli, { runtimeId: 'slow', detecting: true }] })
      .mockResolvedValue({ runtimes: [cli, { runtimeId: 'slow', available: true }] }),
    getRuntimeModels: async () => ({ models }),
  } as unknown as AppClient);
  const pending = discovery.refresh();

  await vi.advanceTimersByTimeAsync(0);
  await discovery.loadModels('cli');
  await vi.advanceTimersByTimeAsync(200);
  await pending;
  expect(discovery.snapshot().runtimes[0].models).toEqual(models);
});
