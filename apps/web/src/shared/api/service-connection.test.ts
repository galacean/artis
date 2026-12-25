// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { createAppTransport } from './service-connection';
import { clearBrowserPreferences, readBrowserPreferences, writeBrowserPreferences } from '../preferences-store';
import { PREFERENCES_KEY } from '../preferences-schema';

afterEach(() => { delete window.artisService; localStorage.clear(); });

it('keeps project and conversation selections separate across service connections', () => {
  window.artisService = { baseURL: 'https://service-a.test/artis' };
  writeBrowserPreferences({ theme: 'dark', activeConversationByProject: { sameId: 'conversation-a' } });
  window.artisService = { baseURL: 'https://service-b.test/artis' };
  expect(readBrowserPreferences().activeConversationByProject).toBeUndefined();
  expect(readBrowserPreferences().theme).toBe('dark');
  writeBrowserPreferences({ activeConversationByProject: { sameId: 'conversation-b' } });
  window.artisService = { baseURL: 'https://service-a.test/artis' };
  expect(readBrowserPreferences().activeConversationByProject?.sameId).toBe('conversation-a');
});

it('clears the current connection and global display settings without clearing local or other service choices', () => {
  writeBrowserPreferences({ runtimeId: 'codex', theme: 'dark' });
  window.artisService = { baseURL: 'https://service-a.test' };
  writeBrowserPreferences({ runtimeId: 'remote-a' });
  window.artisService = { baseURL: 'https://service-b.test' };
  writeBrowserPreferences({ runtimeId: 'remote-b' });
  clearBrowserPreferences();
  expect(readBrowserPreferences()).toEqual({ version: 1 });
  window.artisService = { baseURL: 'https://service-a.test' };
  expect(readBrowserPreferences().runtimeId).toBe('remote-a');
  delete window.artisService;
  expect(readBrowserPreferences().runtimeId).toBe('codex');
});

it('keeps service selections out of the shared browser preferences', () => {
  writeBrowserPreferences({ theme: 'dark', runtimeId: 'codex' });
  expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!)).toEqual({ version: 1, theme: 'dark' });
  expect(readBrowserPreferences()).toMatchObject({ theme: 'dark', runtimeId: 'codex' });
});

it('isolates services sharing an address and retains choices when the address changes', () => {
  const baseURL = 'https://service.test/artis';
  const choices = { runtimeId: 'codex', runtimeModelByRuntime: { codex: { model: 'model-a' } } };

  window.artisService = { baseURL, namespace: 'service-a' };
  writeBrowserPreferences(choices);
  window.artisService = { baseURL, namespace: 'service-b' };
  expect(readBrowserPreferences()).toEqual({ version: 1 });
  writeBrowserPreferences({ runtimeId: 'agy' });
  window.artisService = { baseURL: 'https://other.test/artis', namespace: 'service-a' };
  expect(readBrowserPreferences()).toMatchObject(choices);
});

it('resolves a same-origin API prefix for runtime proxies and resource URLs', () => {
  window.artisService = { baseURL: '/artis-api' };
  const connection = createAppTransport();

  expect(connection.url('/v1/projects/P/code-workspaces/C/runtime')).toBe(`${location.origin}/artis-api/v1/projects/P/code-workspaces/C/runtime`);
  expect(connection.url('/v1/projects/P/resources/hash')).toBe(`${location.origin}/artis-api/v1/projects/P/resources/hash`);
});
