import { productConfig } from 'virtual:product-config';
import { isThemeMode } from '../../../shared/product';
import { writeBrowserPreferences } from '../../shared/preferences-store';
import { parseThemePreference, PREFERENCES_KEY, readThemePreference } from '../../shared/preferences-theme';
import type { ThemePreference } from '../../shared/preferences-theme';

export function readStoredTheme (currentTheme?: ThemePreference): ThemePreference {
  try {
    return readThemePreference() ?? productConfig.theme.defaultMode;
  } catch {
    const initial = typeof document === 'undefined' ? undefined : document.documentElement.dataset.theme;

    return currentTheme ?? (isThemeMode(initial) ? initial : productConfig.theme.defaultMode);
  }
}

export function writeStoredTheme (mode: ThemePreference): void {
  writeBrowserPreferences({ theme: mode });
}

export function subscribeStoredTheme (listener: () => void): () => void {
  const onStorage = (event: StorageEvent): void => {
    try {
      if (event.storageArea !== window.localStorage || (event.key !== PREFERENCES_KEY && event.key !== null)) {
        return;
      }
    } catch {
      return;
    }
    if (event.key !== null && parseThemePreference(event.oldValue) === parseThemePreference(event.newValue)) {
      return;
    }
    // Read current storage in the listener because newer writes can precede this event.
    listener();
  };

  window.addEventListener('storage', onStorage);

  return () => window.removeEventListener('storage', onStorage);
}
