// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { AppRequestError } from '../../shared/api/app-client';
import { getLocale, i18n, loadLocale } from '../../shared/i18n';
import { ProviderProfilesContent } from './provider-profiles-panel';

it('selects an available agy CLI and enables its model configuration', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const onRuntimeChange = vi.fn();

  try {
    await act(async () => root.render(<ProviderProfilesContent activeRuntimeId='codex'
      profiles={[]} runtimes={[
        { id: 'codex', runtimeId: 'codex', displayName: 'Codex CLI', protocolVersion: 1, capabilities: [], available: true },
        { icon: 'data:image/png;base64,BBBB', id: 'agy', runtimeId: 'agy', displayName: 'agy CLI', protocolVersion: 1, capabilities: ['canvas-command-proposals'], available: true, version: '1.5.28', models: [{ id: 'default', label: 'Default (CLI config)' }, { id: 'gemini-test', label: 'Gemini Test' }] },
      ]} localRuntimeModels={{}} daemonOnline onLoadModels={vi.fn()}
      onLocalRuntimeModelChange={vi.fn()} onRefreshRuntimes={vi.fn()} onRuntimeChange={onRuntimeChange} onSave={vi.fn()} onSelect={vi.fn()} />));
    const card = Array.from(host.querySelectorAll<HTMLButtonElement>('.local-cli-card')).find(button => button.textContent?.includes('agy CLI'))!;

    await act(async () => { card.click(); });
    expect(onRuntimeChange).toHaveBeenCalledWith('agy');
    expect(host.querySelector('#local-cli-model')?.hasAttribute('disabled')).toBe(false);
    expect(host.querySelector('.settings-status')).toBeNull();
  } finally {
    act(() => root.unmount());
  }
});

it('shows an agy discovery failure without enabling task execution', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const onRuntimeChange = vi.fn();
  const diagnostic = 'Could not start agy CLI: permission denied.';

  try {
    await act(async () => root.render(<ProviderProfilesContent activeRuntimeId='codex'
      profiles={[]} runtimes={[
        { id: 'codex', runtimeId: 'codex', displayName: 'Codex CLI', protocolVersion: 1, capabilities: [], available: true },
        { icon: 'data:image/png;base64,BBBB', id: 'agy', runtimeId: 'agy', displayName: 'agy CLI', protocolVersion: 1, capabilities: [], available: false, version: '1.5.27', reason: diagnostic },
      ]} localRuntimeModels={{}} daemonOnline onLoadModels={vi.fn()}
      onLocalRuntimeModelChange={vi.fn()} onRefreshRuntimes={vi.fn()} onRuntimeChange={onRuntimeChange} onSave={vi.fn()} onSelect={vi.fn()} />));
    const card = Array.from(host.querySelectorAll<HTMLButtonElement>('.local-cli-card')).find(button => button.textContent?.includes('agy CLI'))!;

    expect(card.textContent).toContain('1.5.27');
    expect(card.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,BBBB');
    await act(async () => { card.click(); });
    expect(host.querySelector('.settings-status')?.textContent).toBe(diagnostic);
    expect(host.querySelector('#local-cli-model')?.hasAttribute('disabled')).toBe(true);
    expect(onRuntimeChange).not.toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
  }
});

it('keeps model discovery diagnostics visible when the language changes', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const previousLocale = getLocale();
  const diagnostic = 'Provider model discovery failed with HTTP 401.';
  const loadModels = vi.fn().mockRejectedValue(new AppRequestError('PROVIDER_REQUEST_FAILED', diagnostic, 502));
  const profile = {
    id: 'openai', presetId: 'openai', displayName: 'OpenAI', protocol: 'openai-compatible' as const,
    baseUrl: 'https://api.openai.com/v1', model: 'example', apiKeyConfigured: true, updatedAt: '2026-11-26T00:00:00Z',
  };

  try {
    await act(async () => root.render(<ProviderProfilesContent activeRuntimeId='openai' activeProfileId={profile.id}
      profiles={[profile]} runtimes={[]} localRuntimeModels={{}} daemonOnline onLoadModels={loadModels}
      onLocalRuntimeModelChange={vi.fn()} onRefreshRuntimes={vi.fn()} onRuntimeChange={vi.fn()} onSave={vi.fn()} onSelect={vi.fn()} />));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(diagnostic);
    await loadLocale('de');
    await act(async () => { await i18n.changeLanguage('de'); });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(diagnostic);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(i18n.t('common:error.unknown'));
    expect(host.querySelector('#settings-api-tab')?.textContent).toContain('Benutzerdefinierter Anbieter');
    expect(loadModels).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root.unmount());
    await i18n.changeLanguage(previousLocale);
  }
});
