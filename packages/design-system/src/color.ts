import { argbFromHex, hexFromArgb, TonalPalette } from '@material/material-color-utilities';

import type { ToneStep } from './types';

const TONES = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100];

export function normalizeHex (raw: string): string | null {
  const match = /^#([0-9a-fA-F]{3,8})$/.exec(raw.trim());

  if (!match) {
    return null;
  }
  let hex = match[1] ?? '';

  if (hex.length === 3) {
    hex = hex.split('').map(char => char + char).join('');
  }
  if (hex.length === 4) {
    hex = hex.split('').map(char => char + char).join('').slice(0, 8);
  }
  if (hex.length !== 6 && hex.length !== 8) {
    return null;
  }

  return `#${hex.slice(0, 6).toLowerCase()}`;
}

export function pickReadableForeground (hex: string): string {
  return luminance(hex) > 0.6 ? '#0a0d12' : '#ffffff';
}

export function luminance (hex: string): number {
  const normalized = normalizeHex(hex) ?? '#ffffff';
  const r = Number.parseInt(normalized.slice(1, 3), 16);
  const g = Number.parseInt(normalized.slice(3, 5), 16);
  const b = Number.parseInt(normalized.slice(5, 7), 16);

  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function isNeutral (hex: string): boolean {
  const normalized = normalizeHex(hex);

  if (!normalized) {
    return false;
  }
  const r = Number.parseInt(normalized.slice(1, 3), 16);
  const g = Number.parseInt(normalized.slice(3, 5), 16);
  const b = Number.parseInt(normalized.slice(5, 7), 16);

  return Math.max(r, g, b) - Math.min(r, g, b) < 12;
}

export function buildToneRamp (hex: string): ToneStep[] {
  const normalized = normalizeHex(hex);

  if (!normalized) {
    return [{ tone: 50, value: hex }];
  }
  const palette = TonalPalette.fromInt(argbFromHex(normalized));

  return TONES.map(tone => ({ tone, value: hexFromArgb(palette.tone(tone)) }));
}
