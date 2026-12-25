import { useSyncExternalStore } from 'react';
import { getTheme, getThemePreference, subscribeTheme } from './theme-store';
import type { ThemeMode } from '../../../shared/product';
import type { ThemePreference } from '../../shared/preferences-theme';

export function useTheme (): ThemeMode {
  return useSyncExternalStore(subscribeTheme, getTheme, getTheme);
}

export function useThemePreference (): ThemePreference {
  return useSyncExternalStore(subscribeTheme, getThemePreference, getThemePreference);
}
