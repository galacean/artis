import type { ThemeMode } from '../../../shared/product';
import { isThemePreference, resolveThemePreference, SYSTEM_THEME_QUERY } from '../../shared/preferences-theme';
import type { ThemePreference } from '../../shared/preferences-theme';
import { readStoredTheme, subscribeStoredTheme, writeStoredTheme } from './theme-preference';

const listeners = new Set<() => void>();
let currentTheme: ThemeMode | undefined;
let currentPreference: ThemePreference | undefined;
let cleanup: (() => void) | undefined;

export function getTheme (): ThemeMode {
  return currentTheme ??= resolveThemePreference(getThemePreference());
}

export function getThemePreference (): ThemePreference {
  return currentPreference ??= readStoredTheme();
}

function applyTheme (preference: ThemePreference): void {
  const mode = resolveThemePreference(preference);
  const changed = currentTheme !== mode || currentPreference !== preference;

  currentPreference = preference;
  currentTheme = mode;
  document.documentElement.dataset.theme = mode;
  if (changed) {
    listeners.forEach(listener => listener());
  }
}

export function subscribeTheme (listener: () => void): () => void {
  listeners.add(listener);

  return () => { listeners.delete(listener); };
}

export function setTheme (mode: ThemePreference): void {
  if (!isThemePreference(mode)) {
    return;
  }
  applyTheme(mode);
  writeStoredTheme(mode);
}

/** Initialize once per page, returning an idempotent disposer for tests and HMR. */
export function initializeTheme (): () => void {
  if (cleanup) {
    return cleanup;
  }
  const unsubscribe = subscribeStoredTheme(() => {
    const latest = readStoredTheme(currentPreference);

    if (latest !== currentPreference) {
      applyTheme(latest);
    }
  });
  const systemTheme = globalThis.matchMedia?.(SYSTEM_THEME_QUERY);
  const onSystemThemeChange = (): void => {
    if (currentPreference === 'system') {
      applyTheme('system');
    }
  };

  systemTheme?.addEventListener('change', onSystemThemeChange);
  applyTheme(readStoredTheme(currentPreference));
  const dispose = (): void => {
    if (cleanup !== dispose) {
      return;
    }
    unsubscribe();
    systemTheme?.removeEventListener('change', onSystemThemeChange);
    cleanup = undefined;
    currentTheme = undefined;
    currentPreference = undefined;
  };

  cleanup = dispose;

  return dispose;
}
