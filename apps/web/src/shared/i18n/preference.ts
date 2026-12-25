import { readBrowserPreferences, writeBrowserPreferences } from '../preferences-store';
import { parseBrowserPreferences, PREFERENCES_KEY } from '../preferences-schema';
import { i18n, loadLocale } from './instance';
import { isLocalePreference, localeDirection } from './locales';
import type { LocalePreference } from './locales';
import { resolveLocale } from './resolve-locale';

export type LocaleState = { preference: LocalePreference; pending: boolean; failed: boolean }
let state: LocaleState = { preference: 'system', pending: false, failed: false };
let desired = { preference: 'system' as LocalePreference, persist: false };
let initialization: Promise<() => void> | undefined;
const listeners = new Set<() => void>();

export const getLocaleState = (): LocaleState => state;
export function subscribeLocaleState (listener: () => void): () => void {
  listeners.add(listener);

  return () => { listeners.delete(listener); };
}
function publish (next: LocaleState): void {
  state = next;
  listeners.forEach(listener => listener());
}
export async function setLocalePreference (preference: LocalePreference, persist = true): Promise<void> {
  if (!isLocalePreference(preference)) { return; }
  const request = { preference, persist };

  desired = request;
  const locale = resolveLocale(preference, globalThis.navigator?.languages ?? [globalThis.navigator?.language ?? 'zh-CN']);

  publish({ ...state, pending: true, failed: false });
  try {
    await loadLocale(locale);
    if (desired !== request) { return; }
    // Bundles are ready, so changeLanguage commits synchronously before subscribers render.
    document.documentElement.lang = locale;
    document.documentElement.dir = localeDirection(locale);
    await i18n.changeLanguage(locale);
    if (desired !== request) { return; }
    if (persist) { writeBrowserPreferences({ locale: preference }); }
    publish({ preference, pending: false, failed: false });
  } catch {
    if (desired === request) { publish({ ...state, pending: false, failed: true }); }
  }
}
export function retryLocale (): void {
  void setLocalePreference(desired.preference, desired.persist);
}

export function initializeLocale (): Promise<() => void> {
  if (initialization) { return initialization; }

  const storage = (event: StorageEvent): void => {
    if (event.storageArea && event.storageArea !== window.localStorage) { return; }
    if (event.key !== null) {
      if (event.key !== PREFERENCES_KEY) { return; }
      // Other features write to the same key while a language may be loading.
      if (parseBrowserPreferences(event.oldValue).locale === parseBrowserPreferences(event.newValue).locale) { return; }
    }
    const preference = readBrowserPreferences().locale ?? 'system';

    if (preference !== desired.preference || state.failed) { void setLocalePreference(preference, false); }
  };
  const system = (): void => {
    if (desired.preference === 'system') { void setLocalePreference('system', (state.pending || state.failed) && desired.persist); }
  };

  window.addEventListener('storage', storage);
  window.addEventListener('languagechange', system);
  const dispose = (): void => {
    if (initialization !== ready) { return; }
    window.removeEventListener('storage', storage);
    window.removeEventListener('languagechange', system);
    initialization = undefined;
    desired = { preference: state.preference, persist: false };
  };
  // A storage or languagechange event can supersede the initial bundle load.
  const ready = new Promise<() => void>(resolve => {
    const unsubscribe = subscribeLocaleState(() => {
      if (!state.pending) {
        unsubscribe();
        resolve(dispose);
      }
    });
  });

  initialization = ready;
  void setLocalePreference(readBrowserPreferences().locale ?? 'system', false);

  return ready;
}
