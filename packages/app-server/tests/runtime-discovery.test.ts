import { afterEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { RuntimeRegistry } from '../src/runtimes/registry.js';
import { createHealthRouter } from '../src/routes/health.js';
import { createRuntimesRouter } from '../src/routes/runtimes.js';
import type { AgentRuntimeAdapter } from '../src/runtimes/types.js';

function runtime(id: string, detect: AgentRuntimeAdapter['detect']): AgentRuntimeAdapter {
  return { descriptor: { id, displayName: id, protocolVersion: 1, capabilities: [] }, detect, start: vi.fn(), cancel: vi.fn() };
}
afterEach(() => { vi.restoreAllMocks(); });

describe('runtime discovery', () => {
  it('responds to health while a slow Agent is pending and shares probes across both routes', async () => {
    const slow = Promise.withResolvers<{ runtimeId: string; available: boolean }>();
    const fastDetect = vi.fn(async () => ({ runtimeId: 'fast', available: true, version: '1.5.28' }));
    const slowDetect = vi.fn(() => slow.promise);
    const registry = new RuntimeRegistry([runtime('fast', fastDetect), runtime('slow', slowDetect)]);
    const app = express();

    app.use(createHealthRouter(registry), createRuntimesRouter(registry));
    const server = app.listen(0, '127.0.0.1');

    await new Promise<void>(resolve => server.once('listening', resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    try {
      const health = await fetch(url + '/health', { signal: AbortSignal.timeout(2000) });

      expect(health.status).toBe(200);
      const partial = await (await fetch(url + '/v1/runtimes?background=1')).json();

      expect(partial.runtimes).toMatchObject([{ runtimeId: 'fast', available: true }, { runtimeId: 'slow', available: false, detecting: true }]);
      slow.resolve({ runtimeId: 'slow', available: true });
      const complete = await (await fetch(url + '/v1/runtimes')).json();

      expect(complete.runtimes.every((value: { available: boolean; detecting?: boolean }) => value.available && !value.detecting)).toBe(true);
      const ready = await (await fetch(url + '/health')).json();

      expect(ready.runtimes[0]).toMatchObject({ runtimeId: 'fast', available: true, version: '1.5.28' });
      expect(fastDetect).toHaveBeenCalledOnce();
      expect(slowDetect).toHaveBeenCalledOnce();
      const refreshed = await fetch(url + '/v1/runtimes?refresh=1');

      expect(refreshed.status).toBe(200);
      expect(fastDetect).toHaveBeenCalledTimes(2);
      expect(slowDetect).toHaveBeenCalledTimes(2);
    } finally {
      slow.resolve({ runtimeId: 'slow', available: true });
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it('expires discovery, refreshes on request, and always detects freshly for Run validation', async () => {
    let now = 100;
    const detect = vi.fn(async () => ({ runtimeId: 'codex', available: true }));
    const registry = new RuntimeRegistry([runtime('codex', detect)], 30_000, () => now);

    await registry.list();
    await registry.list();
    expect(detect).toHaveBeenCalledOnce();
    await registry.list({ refresh: true });
    expect(detect).toHaveBeenCalledTimes(2);
    now += 30_001;
    await registry.list();
    expect(detect).toHaveBeenCalledTimes(3);
    await registry.detect('codex');
    expect(detect).toHaveBeenCalledTimes(4);
    registry.setUnavailableReason('Service is unavailable');
    expect(registry.snapshot()[0]).toMatchObject({ available: false, reason: 'Service is unavailable' });
  });

  it('keeps another Agent usable when a probe throws', async () => {
    const registry = new RuntimeRegistry([
      runtime('fast', async () => ({ runtimeId: 'fast', available: true })),
      runtime('broken', async () => { throw new Error('Probe failed'); }),
    ]);

    expect(await registry.list()).toMatchObject([{ available: true }, { available: false, reason: 'Probe failed' }]);
  });
});

it('loads models on demand, reuses a pending readiness check, and discards stale catalogs', async () => {
  const detect = vi.fn(async () => ({ runtimeId: 'local', available: true }));
  const listModels = vi.fn(async () => ({ models: [{ id: 'new', label: 'New model' }] }));
  const registry = new RuntimeRegistry([{ ...runtime('local', detect), listModels }]);

  expect(detect).not.toHaveBeenCalled();
  expect(registry.snapshot()[0]).toMatchObject({ detecting: true, modelsOnDemand: true });
  await registry.detect('local');
  expect(detect).toHaveBeenCalledOnce();
  expect(listModels).not.toHaveBeenCalled();
  const [first, second] = await Promise.all([registry.models('local'), registry.models('local')]);

  expect(first).toEqual(second);
  expect(listModels).toHaveBeenCalledOnce();
  expect(detect).toHaveBeenCalledOnce();
  registry.invalidate('local');
  await registry.models('local');
  expect(listModels).toHaveBeenCalledTimes(2);
  expect(detect).toHaveBeenCalledTimes(2);
});

it('keeps discovery available after a catalog error and rejects mismatched agent IDs', async () => {
  const listModels = vi.fn().mockRejectedValueOnce(new Error('model list failed')).mockResolvedValue({ models: [] });
  const registry = new RuntimeRegistry([
    { ...runtime('local', async () => ({ runtimeId: 'local', available: true })), listModels },
    runtime('other', async () => ({ runtimeId: 'local', available: true })),
  ]);

  expect(await registry.list()).toMatchObject([{ available: true }, { runtimeId: 'other', available: false }]);
  expect(listModels).not.toHaveBeenCalled();
  await expect(registry.models('local')).rejects.toThrow('model list failed');
  expect(registry.snapshot()[0].available).toBe(true);
  expect(await registry.models('local')).toEqual({ models: [] });
  expect(await registry.models('other')).toBeUndefined();
});
