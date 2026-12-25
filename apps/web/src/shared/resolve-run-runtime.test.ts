import { describe, expect, it } from 'vitest';
import type { RuntimeListResponse } from '@galacean/artis-app-protocol';
import { resolveRunRuntime } from './resolve-run-runtime';

const runtimes: RuntimeListResponse['runtimes'] = [
  { id: 'codex', displayName: 'Codex', protocolVersion: 1, capabilities: [], runtimeId: 'codex', available: true, models: [{ id: 'model-a', label: 'Model A', reasoningOptions: [{ id: 'high', label: 'High' }] }], reasoningOptions: [{ id: 'low', label: 'Low' }] },
];

describe('resolveRunRuntime', () => {
  it('keeps only a configured model and reasoning option offered by the runtime', () => {
    expect(resolveRunRuntime({ runtimeId: 'codex', runtimeModelByRuntime: { codex: { model: 'model-a', reasoning: 'high' } } }, runtimes))
      .toEqual({ runtimeId: 'codex', runtimeModel: { model: 'model-a', reasoning: 'high' } });
    expect(resolveRunRuntime({ runtimeId: 'codex', runtimeModelByRuntime: { codex: { model: 'missing', reasoning: 'invalid' } } }, runtimes))
      .toEqual({ runtimeId: 'codex' });
  });

  it('sends provider profile only for the openai runtime', () => {
    expect(resolveRunRuntime({ runtimeId: 'openai', providerProfileId: 'provider-a', runtimeModelByRuntime: {} }, runtimes))
      .toEqual({ runtimeId: 'openai', providerProfileId: 'provider-a' });
    expect(resolveRunRuntime({ runtimeId: 'codex', providerProfileId: 'provider-a', runtimeModelByRuntime: {} }, runtimes))
      .toEqual({ runtimeId: 'codex' });
  });
});

it('preserves an explicit choice until a live on-demand list can validate it', () => {
  const selection = { runtimeId: 'cli', runtimeModelByRuntime: { cli: { model: 'saved' } } };
  const cli = { ...runtimes[0], runtimeId: 'cli', modelsOnDemand: true, models: undefined };
  const fallback = { ...cli, modelsSource: 'fallback' as const, models: [{ id: 'default', label: 'Default' }] };

  for (const runtime of [cli, fallback]) {
    expect(resolveRunRuntime(selection, [runtime]).runtimeModel).toEqual({ model: 'saved' });
  }
  expect(resolveRunRuntime(selection, [{ ...fallback, modelsSource: 'live' }]).runtimeModel).toBeUndefined();
});
