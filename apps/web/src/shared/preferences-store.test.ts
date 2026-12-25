import { beforeEach, describe, expect, it } from 'vitest';
import { PREFERENCES_KEY } from './preferences-schema';
import { readBrowserPreferences, writeBrowserPreferences } from './preferences-store';

const serviceKey = `${PREFERENCES_KEY}:${__ARTIS_DEV_CONNECTION__!.namespace}`;
const values = new Map<string, string>();
const localStorage = {
  clear: () => values.clear(),
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => values.set(key, value),
  removeItem: (key: string) => values.delete(key),
  key: (index: number) => [...values.keys()][index] ?? null,
  get length () {
    return values.size;
  },
} satisfies Storage;

Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: localStorage });

describe('browser preferences', () => {
  beforeEach(() => localStorage.clear());

  it('persists only the versioned preference allowlist', () => {
    localStorage.setItem(serviceKey, JSON.stringify({ version: 1, runtimeId: 'codex', messages: ['secret'], agentIdByProject: { demo: 'ui-design' } }));
    writeBrowserPreferences({});
    expect(readBrowserPreferences()).toEqual({ version: 1, runtimeId: 'codex' });
    expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!)).toEqual({ version: 1 });
    expect(JSON.parse(localStorage.getItem(serviceKey)!)).toEqual({ version: 1, runtimeId: 'codex' });
  });

  it('retains valid preferences while filtering invalid entries in each field', () => {
    const notifications = { completionSound: true, successSound: 'soft', failureSound: 'warm', desktop: false };

    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({
      version: 1,
      theme: 'dark',
      homeSort: 'title',
      notifications,
    }));
    localStorage.setItem(serviceKey, JSON.stringify({
      version: 1,
      runtimeId: 'codex',
      providerProfileByRuntime: { codex: 'local', '../bad': 'local' },
      runtimeModelByRuntime: { codex: { model: 'gpt-5.6-sol', reasoning: 'high"' }, invalid: {} },
      activeConversationByProject: { demo: 'conversation-1', invalid: '--bad' },
      messages: ['secret'],
    }));
    expect(readBrowserPreferences()).toEqual({
      version: 1,
      theme: 'dark',
      homeSort: 'title',
      notifications,
      runtimeId: 'codex',
      providerProfileByRuntime: { codex: 'local' },
      runtimeModelByRuntime: { codex: { model: 'gpt-5.6-sol' } },
      activeConversationByProject: { demo: 'conversation-1' },
    });
  });

  it('does not persist agent mode selections', () => {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ version: 1, agentIdByProject: { demo: 'ui-design' } }));

    expect(writeBrowserPreferences({ runtimeId: 'codex' })).toEqual({ version: 1, runtimeId: 'codex' });
    expect(JSON.parse(localStorage.getItem(serviceKey) ?? '{}')).toEqual({ version: 1, runtimeId: 'codex' });
  });

  it('does not read legacy browser-state keys', () => {
    localStorage.setItem('legacy.artis-agent.messages.old', JSON.stringify([{ content: 'legacy' }]));
    expect(readBrowserPreferences()).toEqual({ version: 1 });
  });

  it('persists validated local CLI model choices', () => {
    expect(writeBrowserPreferences({
      runtimeModelByRuntime: { codex: { model: 'gpt-5.6-sol', reasoning: 'xhigh' } },
    }).runtimeModelByRuntime).toEqual({ codex: { model: 'gpt-5.6-sol', reasoning: 'xhigh' } });

    localStorage.setItem(serviceKey, JSON.stringify({
      version: 1,
      runtimeModelByRuntime: {
        codex: { model: '--bad', reasoning: 'high"' },
        '../bad': { model: 'gpt-5.6-sol' },
      },
    }));
    expect(readBrowserPreferences()).toEqual({ version: 1 });
  });

  it('persists validated home sort and notification preferences', () => {
    const notifications = { completionSound: true, successSound: 'soft' as const, failureSound: 'warm' as const, desktop: false };

    expect(writeBrowserPreferences({ homeSort: 'title', notifications })).toMatchObject({ homeSort: 'title', notifications });
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ version: 1, homeSort: 'unknown', notifications: { ...notifications, successSound: 'unknown' } }));
    expect(readBrowserPreferences()).toEqual({ version: 1 });
  });
});
