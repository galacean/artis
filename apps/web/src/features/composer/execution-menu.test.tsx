// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ChatMessageRecord, RuntimeListResponse } from '@galacean/artis-app-protocol';
import { translate as t } from '../../shared/i18n';
import { resolveAssistantIdentity } from '../chat/model/assistant-identity';
import { ExecutionAvatarMenu } from './execution-menu';

type Runtime = RuntimeListResponse['runtimes'][number];
const codex: Runtime = { icon: 'https://registry.npmmirror.com/@lobehub/icons-static-svg/latest/files/icons/codex-color.svg', id: 'codex', runtimeId: 'codex', displayName: 'Codex App Server', available: true, capabilities: [], protocolVersion: 1 };
const agy: Runtime = { ...codex, icon: 'https://registry.npmmirror.com/@lobehub/icons-static-svg/latest/files/icons/antigravity-color.svg', id: 'agy', runtimeId: 'agy', displayName: 'agy CLI' };
const host = document.createElement('div');
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function renderMenu (runtimeId: string, runtimes: Runtime[]) {
  const onRuntimeChange = vi.fn();

  act(() => root.render(<ExecutionAvatarMenu runtimeId={runtimeId} runtimes={runtimes} profiles={[]} daemonOnline
    onOpenSettings={vi.fn()} onRefreshRuntimes={vi.fn()} onProviderProfileChange={vi.fn()} onRuntimeChange={onRuntimeChange} />));
  const trigger = host.querySelector<HTMLButtonElement>('.avatar-agent-trigger')!;

  if (trigger.getAttribute('aria-expanded') !== 'true') { act(() => trigger.click()); }

  return { trigger, rows: Array.from(host.querySelectorAll<HTMLButtonElement>('.avatar-runtime-item')), onRuntimeChange };
}

it('keeps the trigger, agent list and fallback history identity aligned with the selected CLI', () => {
  const { trigger, rows, onRuntimeChange } = renderMenu('codex', [codex, agy]);

  expect(trigger.querySelector('img')?.getAttribute('src')).toBe(codex.icon);
  expect(rows.map(row => row.querySelector('img')?.getAttribute('src'))).toEqual([codex.icon, agy.icon]);
  act(() => rows[1].click());
  expect(onRuntimeChange).toHaveBeenCalledWith('agy');
  renderMenu('agy', [codex, agy]);
  expect(trigger.querySelector('img')?.getAttribute('src')).toBe(agy.icon);
  expect(resolveAssistantIdentity({ runtimeId: 'agy' } as ChatMessageRecord, [], [agy])).toEqual({ icon: agy.icon, displayName: 'agy CLI' });
});

it('distinguishes detection, an incompatible installed CLI and a successful refresh', () => {
  const pending = { ...agy, available: false, detecting: true, version: '1.5.27' };
  const { rows } = renderMenu('codex', [codex, pending]);

  expect(rows[1].textContent).toContain(t('settings:aboutSettings.underDetection'));
  renderMenu('codex', [codex, { ...pending, detecting: false }]);
  expect(rows[1].textContent).toContain('1.5.27');
  expect(rows[1].disabled).toBe(true);
  renderMenu('codex', [codex, agy]);
  expect(rows[1].disabled).toBe(false);
});

it('uses a generic remote identity and does not describe a remote agent as locally installed', () => {
  const remote = { ...codex, icon: undefined, id: 'external', runtimeId: 'external', kind: 'remote-agent' as const, displayName: 'Remote' };
  const { trigger, rows } = renderMenu('external', [remote]);

  expect(trigger.querySelector('img')).toBeNull();
  expect(rows[0].querySelector('img')).toBeNull();
  expect(rows[0].textContent).toContain(t('chat:providerProfilesPanel.available'));
  expect(rows[0].textContent).not.toContain(t('chat:providerProfilesPanel.installedAndAvailable'));
  expect(host.querySelector('.avatar-section-label')?.textContent).not.toContain('CLI');
  expect(resolveAssistantIdentity({ runtimeId: 'external' } as ChatMessageRecord, [], [remote]).icon).toBe('remote');
});

it('does not brand an unknown CLI as Codex', () => {
  const { trigger, rows } = renderMenu('other', [{ ...codex, icon: undefined, id: 'other', runtimeId: 'other', displayName: 'Other' }]);

  expect(trigger.querySelector('img')).toBeNull();
  expect(rows[0].querySelector('img')).toBeNull();
});

it('uses the host priority and image of an unfamiliar agent and falls back if decoding fails', () => {
  const custom = { ...agy, runtimeId: 'new-agent', id: 'new-agent', priority: 1, displayName: 'New Agent' };
  const { rows, trigger } = renderMenu(custom.runtimeId, [codex, custom]);

  expect(rows[0].textContent).toContain('New Agent');
  const image = trigger.querySelector('img')!;

  expect(image.getAttribute('src')).toBe(custom.icon);
  act(() => { image.dispatchEvent(new Event('error')); });
  expect(trigger.querySelector('img')).toBeNull();
});

it.each(['http://cdn.example/icon.svg', 'javascript:alert(1)', 'file:///icon.svg', '//cdn.example/icon.svg', 'not-a-url', 'https://user:password@cdn.example/icon.svg'])('falls back for an unsupported icon reference: %s', icon => {
  const { trigger, rows } = renderMenu('codex', [{ ...codex, icon }]);

  expect(trigger.querySelector('img')).toBeNull();
  expect(rows[0].querySelector('img')).toBeNull();
});
