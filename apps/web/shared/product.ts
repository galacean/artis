export const THEME_MODES = ['light', 'dark'] as const;
export type ThemeMode = typeof THEME_MODES[number]

export function isThemeMode (value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

/** The hexadecimal subset used by theme tokens consumed by the canvas. */
export function isHexColor (value: string): boolean {
  return /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(value.trim());
}

/** Resolve a public asset against Vite's base path without touching external URLs. */
export function resolveProductAsset (reference: string, base = '/'): string {
  if (/^(?:https?:)?\/\//.test(reference) || reference.startsWith('data:')) {
    return reference;
  }
  const cleanBase = base.endsWith('/') ? base : `${base}/`;

  return `${cleanBase}${reference.replace(/^\//, '')}`;
}
