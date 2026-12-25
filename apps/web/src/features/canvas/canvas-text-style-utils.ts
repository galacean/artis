/**
 * Pure canvas text/rich-text style helpers: RGBA and HEX/CSS conversion, multi-run aggregation, selection comparison, and underline metrics.
 */
import type { RichTextOptions, spec } from '@galacean/artis';

export type RgbaColor = [number, number, number, number];

export type RichTextSelectionState = {
  runs: RichTextOptions[];
  hasRange: boolean;
  underlineFollowsFont: boolean;
};

export const DEFAULT_TEXT_COLOR: RgbaColor = [0, 0, 0, 1];
export const DEFAULT_OUTLINE_COLOR: RgbaColor = [255, 255, 255, 1];
export const DEFAULT_TEXT_FONT_SIZE = 24;
export const DEFAULT_RICH_TEXT_FONT_SIZE = 40;
export const DEFAULT_RICH_TEXT_LINE_HEIGHT = 0.571;

const HEX6_RE = /^#?([0-9a-f]{6})$/i;

function formatHex (r: number, g: number, b: number): string {
  const v = (n: number): string => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

  return `#${v(r)}${v(g)}${v(b)}`;
}

/** Extract hex from a vec4 color array (RGB values 0-255). */
export function colorToHex (color: RgbaColor | undefined | null): string {
  if (!color || color.length < 3) {
    return '#000000';
  }

  return formatHex(color[0], color[1], color[2]);
}

/** Read alpha from the fourth vec4 entry (0~1). */
export function colorToAlpha (color: RgbaColor | undefined | null): number {
  if (!color || color.length < 4) {
    return 1;
  }

  return typeof color[3] === 'number' ? color[3] : 1;
}

/** Convert an RGBA tuple to a CSS color string. */
export function colorToCss (color: RgbaColor): string {
  return `rgb(${color[0]} ${color[1]} ${color[2]} / ${colorToAlpha(color)})`;
}

export function hexToColorTuple (hex: string, alpha: number): RgbaColor {
  const match = HEX6_RE.exec(hex.trim());

  if (!match) {
    return [0, 0, 0, alpha];
  }
  const clean = match[1];
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);

  return [r, g, b, alpha];
}

export function uniformValue<T extends string | number | boolean> (values: readonly T[], fallback: T): T | 'mixed' {
  const first = values[0] ?? fallback;

  return values.some(value => value !== first) ? 'mixed' : first;
}

export function resolveUniformColor (
  colors: readonly (RgbaColor | undefined)[],
  fallback: RgbaColor,
): { isMixed: boolean; color: RgbaColor } {
  const serialized = uniformValue(colors.map(item => (item ?? fallback).join(',')), fallback.join(','));

  if (serialized === 'mixed') {
    return { isMixed: true, color: fallback };
  }

  return { isMixed: false, color: colors[0] ?? fallback };
}

function isSameTuple (a?: readonly number[], b?: readonly number[]): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b || a.length !== b.length) {
    return false;
  }

  return a.every((value, index) => value === b[index]);
}

function isSameRichTextRun (a: RichTextOptions, b: RichTextOptions): boolean {
  if (a === b) {
    return true;
  }
  const ua = a.underlineStyle;
  const ub = b.underlineStyle;
  const sameUnderline = ua === ub || (
    Boolean(ua) && Boolean(ub)
    && ua?.style === ub?.style
    && ua?.skipInk === ub?.skipInk
    && ua?.thickness?.value === ub?.thickness?.value
    && ua?.thickness?.unit === ub?.thickness?.unit
    && ua?.offset?.value === ub?.offset?.value
    && ua?.offset?.unit === ub?.offset?.unit
    && isSameTuple(ua?.color, ub?.color)
  );

  return a.fontFamily === b.fontFamily
    && a.fontSize === b.fontSize
    && a.fontWeight === b.fontWeight
    && a.fontStyle === b.fontStyle
    && isSameTuple(a.fontColor, b.fontColor)
    && sameUnderline;
}

export function isSameRichTextSelection (
  a: RichTextSelectionState | undefined,
  b: RichTextSelectionState | undefined,
): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b || a.hasRange !== b.hasRange || a.underlineFollowsFont !== b.underlineFollowsFont || a.runs.length !== b.runs.length) {
    return false;
  }

  return a.runs.every((run, index) => isSameRichTextRun(run, b.runs[index]));
}

const UNDERLINE_MEASURE_RE = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|%)?$/;

export function formatUnderlineMeasure (value: spec.RichTextUnderlineMeasure | undefined, key: 'thickness' | 'offset'): string {
  if (value && (key !== 'thickness' || value.value >= 0)) {
    return `${value.value}${value.unit === 'percent' ? '%' : ''}`;
  }

  return 'auto';
}

export function parseUnderlineMeasure (
  raw: string,
  key: 'thickness' | 'offset',
): { valid: true; value: spec.RichTextUnderlineMeasure | undefined } | { valid: false } {
  if (!raw || raw.toLowerCase() === 'auto') {
    return { valid: true, value: undefined };
  }
  const match = UNDERLINE_MEASURE_RE.exec(raw);
  const amount = Number(match?.[1]);

  if (!match || !Number.isFinite(amount) || (key === 'thickness' && amount < 0)) {
    return { valid: false };
  }

  return { valid: true, value: { value: amount, unit: match[2] === '%' ? 'percent' : 'px' } };
}
