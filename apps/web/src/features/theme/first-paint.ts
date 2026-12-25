import { readThemePreference, resolveThemePreference } from '../../shared/preferences-theme';
import type { ThemeMode } from '../../../shared/product';

/** Supplied by the HTML plugin when it bundles this classic script. */
declare const __DEFAULT_THEME__: ThemeMode;

let mode = __DEFAULT_THEME__;

try {
  mode = resolveThemePreference(readThemePreference() ?? mode);
} catch {
  // Browsers can deny storage before the application starts.
}

document.documentElement.dataset.theme = mode;
