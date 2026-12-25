// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProviderProfileListResponse, RuntimeListResponse } from '@galacean/artis-app-protocol';
import { AppClient } from '../../shared/api/app-client';
import { readBrowserPreferences, writeBrowserPreferences } from '../../shared/preferences-store';
import { useRuntimeSettings } from './use-runtime-settings';
import type { RuntimeSettingsState } from './use-runtime-settings';
import { lastRuntimeIdentity } from './runtime-identity';

let nextServicePort = 20_000;

describe('useRuntimeSettings', () => {
  let root: Root;
  let container: HTMLDivElement;
  let state: RuntimeSettingsState;

  function Harness () {
    state = useRuntimeSettings();

    return null;
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    localStorage.clear();
    window.artisService = { baseURL: `http://127.0.0.1:${nextServicePort++}` };
    vi.spyOn(AppClient.prototype, 'getHealth').mockResolvedValue({ protocolVersion: 1 } as Awaited<ReturnType<AppClient['getHealth']>>);
    vi.spyOn(AppClient.prototype, 'getRuntimes').mockResolvedValue({
      protocolVersion: 1,
      runtimes: [{ runtimeId: 'codex', available: true }, { runtimeId: 'openai', available: true }],
    } as RuntimeListResponse);
    vi.spyOn(AppClient.prototype, 'getProviderProfiles').mockResolvedValue({
      protocolVersion: 1,
      profiles: [{ id: 'provider-a', apiKeyConfigured: true }],
    } as ProviderProfileListResponse);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete window.artisService;
  });

  it('selects an available runtime and configured provider when no provider is saved', async () => {
    writeBrowserPreferences({ runtimeId: 'missing' });

    await act(async () => { root.render(<Harness />); });

    expect(state.daemonOnline).toBe(true);
    expect(state.runtimeId).toBe('codex');
    expect(state.providerProfileId).toBe('provider-a');
    expect(readBrowserPreferences().runtimeId).toBe('codex');
    expect(readBrowserPreferences().providerProfileByRuntime?.openai).toBe('provider-a');
  });

  it('selects an external executor without requiring a known local CLI ID', async () => {
    vi.mocked(AppClient.prototype.getRuntimes).mockResolvedValue({ protocolVersion: 1, runtimes: [{
      id: 'external', runtimeId: 'external', displayName: 'External Agent', kind: 'remote-agent', available: true, protocolVersion: 1, capabilities: ['file-workspace'],
    }] });
    await act(async () => { root.render(<Harness />); });
    expect(state.runtimeId).toBe('external');
    expect(state.runtimes.map(runtime => runtime.runtimeId)).toEqual(['external']);
  });

  it('shows a disconnected remote service without storing it as a successful selection', async () => {
    vi.mocked(AppClient.prototype.getRuntimes).mockResolvedValue({ protocolVersion: 1, runtimes: [{
      id: 'external', runtimeId: 'external', displayName: 'Remote', kind: 'remote-agent', available: false, protocolVersion: 1, capabilities: [],
    }] });
    await act(async () => { root.render(<Harness />); });
    expect(state.runtimeId).toBe('external');
    expect(readBrowserPreferences().runtimeId).toBeUndefined();
    expect(state.runtimes[0].available).toBe(false);
  });

  it('persists runtime, provider, and model selections through the single settings owner', async () => {
    await act(async () => { root.render(<Harness />); });
    await act(async () => {
      state.chooseRuntime('openai');
      state.chooseProviderProfile('provider-a');
      state.chooseRuntimeModel('codex', { model: 'gpt-test', reasoning: 'high' });
    });

    expect(readBrowserPreferences()).toMatchObject({
      runtimeId: 'openai',
      providerProfileByRuntime: { openai: 'provider-a' },
      runtimeModelByRuntime: { codex: { model: 'gpt-test', reasoning: 'high' } },
    });
  });

  it('keeps detected agy metadata in settings without selecting it as an available runtime', async () => {
    vi.mocked(AppClient.prototype.getRuntimes).mockResolvedValue({
      protocolVersion: 1,
      runtimes: [
        { id: 'agy', runtimeId: 'agy', displayName: 'agy CLI', protocolVersion: 1, capabilities: [], available: false, version: '1.5.27', reason: 'Could not start agy CLI.' },
        { id: 'codex', runtimeId: 'codex', displayName: 'Codex CLI', protocolVersion: 1, capabilities: [], available: true },
      ],
    });
    writeBrowserPreferences({ runtimeId: 'agy' });

    await act(async () => { root.render(<Harness />); });

    expect(state.runtimes.find(runtime => runtime.runtimeId === 'agy')).toMatchObject({ version: '1.5.27', available: false });
    expect(state.runtimeId).toBe('codex');
  });

  it('keeps an available agy selection and its model preferences', async () => {
    vi.mocked(AppClient.prototype.getRuntimes).mockResolvedValue({
      protocolVersion: 1,
      runtimes: [{ id: 'agy', runtimeId: 'agy', displayName: 'agy CLI', protocolVersion: 1, capabilities: ['canvas-command-proposals'], available: true, models: [{ id: 'gemini-test', label: 'Gemini Test' }] }],
    });
    writeBrowserPreferences({ runtimeId: 'agy', runtimeModelByRuntime: { agy: { model: 'gemini-test' } } });

    await act(async () => { root.render(<Harness />); });

    expect(state.runtimeId).toBe('agy');
    expect(state.runtimeModelByRuntime.agy.model).toBe('gemini-test');
    expect(readBrowserPreferences().runtimeId).toBe('agy');
  });

  it('falls back to agy ahead of a configured API even when agy finishes later', async () => {
    vi.useFakeTimers();
    const api = { runtimeId: 'openai', available: true };
    const codex = { runtimeId: 'codex', available: false };

    vi.mocked(AppClient.prototype.getRuntimes)
      .mockResolvedValueOnce({ protocolVersion: 1, runtimes: [api, codex, { runtimeId: 'agy', available: false, detecting: true }] } as RuntimeListResponse)
      .mockResolvedValue({ protocolVersion: 1, runtimes: [api, codex, { runtimeId: 'agy', available: true }] } as RuntimeListResponse);
    try {
      await act(async () => { root.render(<Harness />); });
      expect(readBrowserPreferences().runtimeId).not.toBe('openai');
      await act(async () => { await vi.advanceTimersByTimeAsync(200); });
      expect(state.runtimeId).toBe('agy');
      expect(readBrowserPreferences().runtimeId).toBe('agy');
    } finally { vi.useRealTimers(); }
  });

  it('preserves an explicit API choice while local agents are available', async () => {
    writeBrowserPreferences({ runtimeId: 'openai' });
    await act(async () => { root.render(<Harness />); });
    expect(state.runtimeId).toBe('openai');
    expect(state.providerProfileId).toBe('provider-a');
  });

  it('uses the API after every agent finishes unavailable', async () => {
    vi.mocked(AppClient.prototype.getRuntimes).mockResolvedValue({ protocolVersion: 1, runtimes: [
      { runtimeId: 'openai', available: true }, { runtimeId: 'codex', available: false }, { runtimeId: 'agy', available: false },
    ] } as RuntimeListResponse);
    await act(async () => { root.render(<Harness />); });
    expect(state.runtimeId).toBe('openai');
  });

  it('keeps discovery ready when Home unmounts and Workspace mounts on the same connection', async () => {
    await act(async () => { root.render(<Harness key='home' />); });
    await act(async () => { root.render(<Harness key='workspace' />); });

    expect(state.daemonOnline).toBe(true);
    expect(state.runtimes.find(runtime => runtime.runtimeId === 'codex')?.available).toBe(true);
    expect(AppClient.prototype.getRuntimes).toHaveBeenCalledOnce();
    expect(AppClient.prototype.getHealth).toHaveBeenCalledOnce();
  });

  it('does not clear a saved API provider while profiles are still loading', async () => {
    const profiles = Promise.withResolvers<ProviderProfileListResponse>();

    vi.mocked(AppClient.prototype.getProviderProfiles).mockReturnValue(profiles.promise);
    writeBrowserPreferences({ runtimeId: 'openai', providerProfileByRuntime: { openai: 'provider-a' } });
    await act(async () => { root.render(<Harness />); });
    expect(state.daemonOnline).toBe(true);
    expect(state.providerProfileId).toBe('provider-a');
    await act(async () => { profiles.resolve({ protocolVersion: 1, profiles: [{ id: 'provider-a', apiKeyConfigured: true }] } as ProviderProfileListResponse); });
    expect(state.providerProfileId).toBe('provider-a');
  });

  it('uses the host priority for new agents and keeps history identities scoped to the current service', async () => {
    const preferred = { runtimeId: 'new', id: 'new', priority: 1, available: true, displayName: 'New CLI', icon: 'https://cdn.example/new-agent.svg' };

    vi.mocked(AppClient.prototype.getRuntimes).mockResolvedValueOnce({ protocolVersion: 1, runtimes: [
      { runtimeId: 'other', priority: 10, available: true }, preferred,
    ] } as RuntimeListResponse);
    await act(async () => { root.render(<Harness />); });
    expect(state.runtimeId).toBe('new');
    expect(lastRuntimeIdentity('new')).toMatchObject({ displayName: 'New CLI', icon: preferred.icon });
    window.artisService = { baseURL: 'http://127.0.0.1:' + nextServicePort++ };
    expect(lastRuntimeIdentity('new')).toBeUndefined();
  });

  it('keeps the preferred Agent selected while it is being detected', async () => {
    vi.useFakeTimers();
    vi.mocked(AppClient.prototype.getRuntimes).mockResolvedValueOnce({ protocolVersion: 1, runtimes: [
      { runtimeId: 'codex', available: false, detecting: true }, { runtimeId: 'openai', available: true },
    ] } as RuntimeListResponse);

    try {
      await act(async () => { root.render(<Harness />); });
      expect(state.runtimeId).toBe('codex');
      await act(async () => { await vi.advanceTimersByTimeAsync(200); });
      expect(state.runtimeId).toBe('codex');
      expect(state.runtimes.find(runtime => runtime.runtimeId === 'codex')?.available).toBe(true);
    } finally { vi.useRealTimers(); }
  });
});
