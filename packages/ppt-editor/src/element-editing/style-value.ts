import type { ElementEditorSession } from '@galacean/design-system/element-editor';
import { splitFontFamilies } from '@galacean/design-system/fonts';
import { PPT_FIELD_HANDLERS } from './field-handlers';

/** @hidden */
export const TEXT_ANCHOR_TO_ALIGN: Record<string, 'left' | 'center' | 'right'> = {
  start: 'left',
  middle: 'center',
  end: 'right',
  left: 'left',
  center: 'center',
  right: 'right',
};

const FONT_WEIGHT_KEYWORDS: Record<string, string> = {
  thin: '100',
  hairline: '100',
  extralight: '200',
  ultralight: '200',
  light: '300',
  normal: '400',
  regular: '400',
  medium: '500',
  semibold: '600',
  'semi-bold': '600',
  demibold: '600',
  bold: '700',
  extrabold: '800',
  ultrabold: '800',
  black: '900',
  heavy: '900',
};

const NAMED_HEX: Record<string, string> = {
  black: '#000',
  white: '#fff',
  red: '#f00',
  lime: '#0f0',
  blue: '#00f',
  yellow: '#ff0',
  cyan: '#0ff',
  aqua: '#0ff',
  magenta: '#f0f',
  fuchsia: '#f0f',
  silver: '#c0c0c0',
  gray: '#808080',
  grey: '#808080',
  maroon: '#800000',
  olive: '#808000',
  green: '#008000',
  purple: '#800080',
  teal: '#008080',
  navy: '#000080',
  orange: '#ffa500',
  pink: '#ffc0cb',
  brown: '#a52a2a',
  transparent: '#0000',
};

function parseRgba(raw: string): [number, number, number, number] | null {
  const text = raw.trim().toLowerCase();
  const normalized = NAMED_HEX[text] ?? text;
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(normalized);

  if (hex) {
    const d = hex[1];
    const short = d.length <= 4;
    const at = (i: number) => parseInt(short ? d[i] + d[i] : d.slice(i * 2, i * 2 + 2), 16);

    return [at(0), at(1), at(2), d.length === 4 || d.length === 8 ? at(3) / 255 : 1];
  }
  const rgb = /^rgba?\(\s*([^)]+)\s*\)$/.exec(normalized);

  if (!rgb) {
    return null;
  }
  const parts = rgb[1].split(/[\s,/]+/).filter(Boolean);

  if (parts.length !== 3 && parts.length !== 4) {
    return null;
  }
  const ch = (token: string) =>
    token.endsWith('%') ? Math.round((parseFloat(token) / 100) * 255) : Math.round(parseFloat(token));
  const a = parts.length === 4 ? (parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3])) : 1;
  const nums = [ch(parts[0]), ch(parts[1]), ch(parts[2]), a];

  return nums.every(Number.isFinite)
    ? [
        Math.max(0, Math.min(255, nums[0])),
        Math.max(0, Math.min(255, nums[1])),
        Math.max(0, Math.min(255, nums[2])),
        Math.max(0, Math.min(1, nums[3])),
      ]
    : null;
}

function formatRgba(r: number, g: number, b: number, a: number): string {
  const alpha = Number(Math.max(0, Math.min(1, a)).toFixed(6));

  return alpha === 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Apply the specified transparency to the color value. */
export function applyColorAlpha(raw: string, alpha: number): string {
  const parsed = parseRgba(raw);

  return parsed ? formatRgba(parsed[0], parsed[1], parsed[2], alpha) : raw;
}

/** Convert SVG text anchors to panel alignment. */
export function mapTextAnchorToAlign(anchor?: unknown): 'left' | 'center' | 'right' {
  const key = typeof anchor === 'string' ? anchor.trim().toLowerCase() : '';

  return TEXT_ANCHOR_TO_ALIGN[key] ?? 'left';
}

/** @hidden */
export function normalizeFontWeight(value: string): string {
  const trimmed = value.trim();

  return FONT_WEIGHT_KEYWORDS[trimmed.toLowerCase()] ?? trimmed;
}

/** Set the alignment of the text in the parsing interface to use SVG text. */
export function resolveSvgTextAlign(
  element: Element,
  session?: ElementEditorSession | null,
): 'left' | 'center' | 'right' {
  const sessionAnchor = session?.read().textAnchor;

  if (typeof sessionAnchor === 'string' && sessionAnchor.trim()) {
    return mapTextAnchorToAlign(sessionAnchor);
  }
  const target = element.localName.toLowerCase() === 'tspan' && element.parentElement ? element.parentElement : element;
  const readAnchor = (node: Element) =>
    ((node as SVGElement).style?.getPropertyValue('text-anchor') ||
      node.getAttribute('text-anchor') ||
      (node.ownerDocument.defaultView?.SVGGraphicsElement?.prototype.getBBox
        ? node.ownerDocument.defaultView.getComputedStyle(node).getPropertyValue('text-anchor')
        : '')).trim().toLowerCase();
  const direct = readAnchor(target);

  if (direct === 'middle' || direct === 'end') {
    return mapTextAnchorToAlign(direct);
  }
  const leaves = Array.from(target.querySelectorAll('text, tspan')).filter(
    node => !node.closest('defs,clipPath,mask,pattern,symbol'),
  );
  const anchors = new Set(leaves.map(node => readAnchor(node) || direct || 'start'));

  return mapTextAnchorToAlign(anchors.size === 1 ? [...anchors][0] : direct);
}

const NON_INHERITED = new Set(['opacity', 'filter', 'clip-path', 'baseline-shift']);
const INITIAL: Record<string, string> = {
  'text-anchor': 'start',
  'font-weight': '400',
  'font-style': 'normal',
  'font-family': '',
  'font-size': '',
  'letter-spacing': '0',
  'text-decoration': 'none',
  'baseline-shift': '0',
  fill: 'black',
  stroke: 'none',
  'stroke-width': '1',
  'stroke-dasharray': 'none',
  'fill-opacity': '1',
  'stroke-opacity': '1',
  opacity: '1',
  filter: 'none',
  'clip-path': 'none',
  'marker-start': 'none',
  'marker-end': 'none',
};
const TEXT_PROPS = new Set([
  'font-weight',
  'font-family',
  'font-size',
  'letter-spacing',
  'font-style',
  'text-decoration',
  'text-anchor',
]);
const baselineStyles = new WeakMap<Element, Map<string, string>>();

/** Read and save a set of style values for a target element. */
export function capturePPTStyleValues(source: Element, copy: Element): void {
  const view = source.ownerDocument.defaultView;

  if (!view?.SVGGraphicsElement?.prototype.getBBox || !(source instanceof view.SVGGraphicsElement)) {
    return;
  }
  const css = view.getComputedStyle(source);
  const values = new Map<string, string>();
  const isText = source.matches('text,tspan');

  for (const name of Object.keys(INITIAL)) {
    if (TEXT_PROPS.has(name) && !isText) {
      continue;
    }
    const value = css.getPropertyValue(name === 'text-decoration' ? 'text-decoration-line' : name);

    if (value && value !== INITIAL[name]) {
      values.set(name, value);
    }
  }
  baselineStyles.set(copy, values);
}

/** Read the valid value of an element's specified style. */
export function readPPTStyleValue(element: Element, property: string, fallback = ''): string {
  const snapshot = baselineStyles.get(element);

  if (snapshot) {
    return snapshot.get(property) ?? fallback;
  }
  const view = element.ownerDocument.defaultView;
  const cssProp = property === 'text-decoration' ? 'text-decoration-line' : property;
  const hasBBox = element.isConnected && Boolean(view?.SVGGraphicsElement?.prototype.getBBox);
  const readComputed = () => view?.getComputedStyle(element).getPropertyValue(cssProp) ?? '';

  if (hasBBox) {
    const value = readComputed();

    if (value) {
      return value;
    }
  }
  for (let node: Element | null = element; node; node = node.parentElement) {
    const raw = (node as SVGElement).style?.getPropertyValue(property) || node.getAttribute(property);

    if (raw && raw !== 'inherit') {
      return raw.trim();
    }
    if (NON_INHERITED.has(property)) {
      break;
    }
  }

  return (!hasBBox && readComputed()) || fallback;
}

const styleValue = (element: Element, property: string) => readPPTStyleValue(element, property, INITIAL[property]);

/** Read the color and resource references for SVG fill or stroke. */
export function readPPTPaint(element: Element, property: 'fill' | 'stroke'): string {
  const raw = styleValue(element, property);

  if (raw === 'none' || raw.startsWith('url(')) {
    return raw;
  }
  const opacity = styleValue(element, `${property}-opacity`);
  const factor = opacity.endsWith('%') ? Number.parseFloat(opacity) / 100 : Number(opacity);
  const parsed = parseRgba(raw);

  return parsed && Number.isFinite(factor) ? formatRgba(parsed[0], parsed[1], parsed[2], parsed[3] * factor) : raw;
}

function comparableValue(element: Element, property: string): string {
  if (property === 'fill' || property === 'stroke') {
    return readPPTPaint(element, property);
  }
  const raw = styleValue(element, property);

  if (property === 'font-weight') {
    return normalizeFontWeight(raw);
  }
  if (property === 'font-family') {
    return splitFontFamilies(raw)[0]?.toLowerCase() ?? '';
  }
  if (property === 'text-decoration') {
    return raw.split(/\s+/).sort().join(' ');
  }
  if (property === 'stroke-dasharray') {
    return raw.replace(/px\b/g, '').split(/[,\s]+/).join(' ');
  }
  if ((property === 'letter-spacing' && raw === 'normal') || (property === 'baseline-shift' && ['baseline', 'none'].includes(raw))) {
    return '0';
  }
  if (property.endsWith('opacity') && raw.endsWith('%')) {
    return String(parseFloat(raw) / 100);
  }
  const number = raw.replace(/px$/, '');

  return number && Number.isFinite(Number(number)) ? String(Number(number)) : raw;
}

/** @hidden */
export function samePPTStyle(element: Element, original: Element, property: string): boolean {
  const name = property === 'text-align' ? 'text-anchor' : property === 'color' ? 'fill' : property;

  if (property === 'fill-reference' || property === 'stroke-reference') {
    const paint = property.split('-')[0];
    const ref = (node: Element) => styleValue(node, paint).match(/^url\(.+\)/)?.[0];

    return ref(element) === ref(original);
  }
  if (!(name in INITIAL)) {
    return false;
  }
  if (property === 'color' || TEXT_PROPS.has(name)) {
    const targets = (node: Element) =>
      PPT_FIELD_HANDLERS['ppt.text-style'].targets(node, { kind: 'handler', name: 'ppt.text-style', property: name });
    const before = targets(original);
    const after = targets(element);

    return (
      before.length === after.length &&
      after.length > 0 &&
      after.every((target, i) => comparableValue(target, name) === comparableValue(before[i], name))
    );
  }

  return comparableValue(element, name) === comparableValue(original, name);
}
