import { isThemeMode } from '../../shared/product';
import type { ThemeMode } from '../../shared/product';

export const PREFERENCES_KEY = 'artis.preferences.v1';
export const PREFERENCES_VERSION = 1;
export const SYSTEM_THEME_QUERY = '(prefers-color-scheme: dark)';

export type ThemePreference = ThemeMode | 'system'

export function isThemePreference (value: unknown): value is ThemePreference {
  return value === 'system' || isThemeMode(value);
}

export function resolveThemePreference (preference: ThemePreference): ThemeMode {
  return preference === 'system' ? (globalThis.matchMedia?.(SYSTEM_THEME_QUERY).matches ? 'dark' : 'light') : preference;
}

export function parseThemePreference (raw: string | null): ThemePreference | undefined {
  try {
    const value = raw ? JSON.parse(raw) as Record<string, unknown> | null : null;

    return value?.version === PREFERENCES_VERSION && isThemePreference(value.theme) ? value.theme : undefined;
  } catch {
    return undefined;
  }
}

/** A storage access error lets each caller keep its current view. */
export function readThemePreference (): ThemePreference | undefined {
  return parseThemePreference(globalThis.localStorage?.getItem(PREFERENCES_KEY) ?? null);
}
