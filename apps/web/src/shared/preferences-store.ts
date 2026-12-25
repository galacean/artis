import { createAppTransport } from './api/service-connection';
import { PREFERENCES_VERSION } from './preferences-theme';
import { parseBrowserPreferences, PREFERENCES_KEY } from './preferences-schema';
import type { BrowserPreferences } from './preferences-schema';

function serviceKey(): string {
  return `${PREFERENCES_KEY}:${createAppTransport().namespace}`;
}

function separate(preferences: BrowserPreferences) {
  const { runtimeId, providerProfileByRuntime, runtimeModelByRuntime, activeConversationByProject, ...browser } = preferences;

  return { browser, service: { version: preferences.version, runtimeId, providerProfileByRuntime, runtimeModelByRuntime, activeConversationByProject } };
}

export function readBrowserPreferences (): BrowserPreferences {
  try {
    const browser = parseBrowserPreferences(globalThis.localStorage?.getItem(PREFERENCES_KEY) ?? null);
    const service = parseBrowserPreferences(globalThis.localStorage?.getItem(serviceKey()) ?? null);

    return { ...separate(browser).browser, ...separate(service).service };
  } catch {
    return { version: PREFERENCES_VERSION };
  }
}

export function writeBrowserPreferences (patch: Partial<Omit<BrowserPreferences, 'version'>>): BrowserPreferences {
  const next: BrowserPreferences = { ...readBrowserPreferences(), ...patch, version: PREFERENCES_VERSION };

  try {
    const key = serviceKey();
    const { browser, service } = separate(next);

    globalThis.localStorage?.setItem(PREFERENCES_KEY, JSON.stringify(browser));
    globalThis.localStorage?.setItem(key, JSON.stringify(service));
  } catch {
    // In-memory consumers can still use the returned preferences.
  }

  return next;
}

export function clearBrowserPreferences(): void {
  const storage = globalThis.localStorage;

  if (!storage) { return; }
  storage.removeItem(serviceKey());
  storage.removeItem(PREFERENCES_KEY);
}
