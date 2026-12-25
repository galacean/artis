import { PPTElementEditError } from '../../types';
import type { PPTElementValue, PPTTextStyleKey } from '../../types';

export const TEXT_STYLE_KEYS: readonly PPTTextStyleKey[] = [
  'fill',
  'font-size',
  'font-family',
  'font-weight',
  'letter-spacing',
  'text-anchor',
  'font-style',
  'text-decoration',
];
const TEXT_TAGS = new Set(['text', 'tspan']);

function textStyleLeaves(text: Element): Element[] {
  const tspans = Array.from(text.querySelectorAll('tspan'));

  if (!tspans.length) {return [text];}
  const hasOwnText = Array.from(text.childNodes).some(
    node => node.nodeType === 3 && Boolean(node.textContent?.trim()),
  );

  return hasOwnText ? [text, ...tspans] : tspans;
}

export function textTargets(element: Element): Element[] {
  // Apply styles to the tspans when present so their own attributes take effect.
  if (element.localName === 'tspan') {return [element];}
  if (element.localName === 'text') {return textStyleLeaves(element);}

  return Array.from(
    new Set(
      Array.from(element.querySelectorAll('text')).flatMap(text =>
        textStyleLeaves(text),
      ),
    ),
  );
}

type SolidPaint = { red: number; green: number; blue: number; alpha: number };

export function parseSolidTextPaint(value: string): SolidPaint | undefined {
  const paint = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(paint);

  if (hex) {
    const full = hex[1].length < 5 ? [...hex[1]].map(part => part + part).join('') : hex[1];

    return {
      red: Number.parseInt(full.slice(0, 2), 16),
      green: Number.parseInt(full.slice(2, 4), 16),
      blue: Number.parseInt(full.slice(4, 6), 16),
      alpha: full.length === 8 ? Number.parseInt(full.slice(6, 8), 16) / 255 : 1,
    };
  }
  if (paint === 'transparent') {return { red: 0, green: 0, blue: 0, alpha: 0 };}
  const rgb = /^rgba?\(\s*([\d.]+)\s*(?:,\s*|\s+)([\d.]+)\s*(?:,\s*|\s+)([\d.]+)(?:\s*(?:,|\/)\s*([\d.]+%?))?\s*\)$/.exec(paint);

  if (!rgb) {return undefined;}
  const channels = rgb.slice(1, 4).map(Number);
  const alpha = rgb[4]?.endsWith('%') ? Number(rgb[4].slice(0, -1)) / 100 : Number(rgb[4] ?? 1);

  if (channels.some(channel => !Number.isFinite(channel) || channel < 0 || channel > 255) ||
      !Number.isFinite(alpha) || alpha < 0 || alpha > 1) {return undefined;}

  return { red: Math.round(channels[0]), green: Math.round(channels[1]), blue: Math.round(channels[2]), alpha };
}

function inheritedFillOpacity(element: Element): number {
  let value = '';

  for (let current: Element | null = element; current; current = current.parentElement) {
    value = (current as SVGElement).style?.getPropertyValue('fill-opacity') || current.getAttribute('fill-opacity') || '';
    if (value && value !== 'inherit') {break;}
  }
  if (!value || value === 'inherit') {value = element.ownerDocument.defaultView?.getComputedStyle(element).getPropertyValue('fill-opacity')?.trim() ?? '';}
  const opacity = value.endsWith('%') ? Number(value.slice(0, -1)) / 100 : Number(value || 1);

  return Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
}

function normalizePaint(value: string, element: Element, computedValue: string): string {
  const paint = value.trim();

  if (/^url\s*\(/i.test(paint) || paint.toLowerCase() === 'none') {return paint;}
  const parsed = parseSolidTextPaint(paint) ?? parseSolidTextPaint(computedValue);

  if (!parsed) {return paint;}
  const alpha = Number((parsed.alpha * inheritedFillOpacity(element)).toFixed(6));
  const channels = `${parsed.red}, ${parsed.green}, ${parsed.blue}`;

  return alpha === 1 ? `rgb(${channels})` : `rgba(${channels}, ${alpha})`;
}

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

function normalizeFontWeight(value: string): string {
  const trimmed = value.trim();
  const mapped = FONT_WEIGHT_KEYWORDS[trimmed.toLowerCase()];

  return mapped ?? trimmed;
}

function textStyle(element: Element, name: PPTTextStyleKey): string {
  const computed = element.ownerDocument.defaultView?.getComputedStyle(element);
  const cssName = name === 'text-decoration' ? 'text-decoration-line' : name;
  const direct = (element as SVGElement).style?.getPropertyValue(cssName) || element.getAttribute(name) || '';
  const computedValue = computed?.getPropertyValue(cssName) || '';
  let value = direct || computedValue;

  if (!direct) {
    let current = element.parentElement;

    while (current) {
      if (name === 'text-decoration' && current.localName !== 'text' && current.localName !== 'tspan') {
        break;
      }
      const inherited =
        (current as unknown as SVGElement).style?.getPropertyValue(cssName) || current.getAttribute(name);

      if (inherited) {
        value = inherited;

        break;
      }
      current = current.parentElement;
    }
  }

  if (!value) {
    let current: Element | null = element;

    while (current && !value) {
      value = (current as SVGElement).style?.getPropertyValue(name) || current.getAttribute(name) || '';
      current = current.parentElement;
    }
  }

  if (name === 'font-size') {
    return value.replace(/^([-+]?\d+(?:\.\d+)?)px$/i, '$1');
  }
  if (name === 'font-weight') {
    return normalizeFontWeight(value);
  }
  if (name === 'font-style') {
    return value || 'normal';
  }
  if (name === 'text-decoration') {
    return value || 'none';
  }
  if (name === 'fill') {
    return normalizePaint(value, element, computedValue);
  }

  return value;
}

export function readText(element: Element): Pick<PPTElementValue, 'text' | 'textDisabledReason' | 'textStyles'> {
  const targets = textTargets(element);
  const textStyles = targets.length
    ? (Object.fromEntries(
        TEXT_STYLE_KEYS.map(name => {
          const values = targets.map(target => textStyle(target, name));
          const mixed = values.some(value => value !== values[0]);

          return [name, { value: mixed ? '' : values[0], mixed }];
        }),
      ) as NonNullable<PPTElementValue['textStyles']>)
    : undefined;
  const isText = TEXT_TAGS.has(element.localName);

  return {
    ...(textStyles ? { textStyles } : {}),
    ...(isText && !element.children.length ? { text: element.textContent ?? '' } : {}),
    ...(isText && element.children.length
      ? { textDisabledReason: '多行文字请选中具体的 tspan 修改内容，字体样式可在这里统一调整。' }
      : {}),
  };
}

export function validateTextChange(element: Element, value: string): void {
  if (!TEXT_TAGS.has(element.localName) || element.children.length) {
    throw new PPTElementEditError('TEXT', '只能修改没有子元素的 text 或 tspan 内容');
  }
  if (value.length > 5000) {
    throw new PPTElementEditError('TEXT', '文字内容不能超过 5000 个字符');
  }
}
