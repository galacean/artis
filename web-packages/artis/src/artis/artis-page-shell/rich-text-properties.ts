import { RichTextEditMode, richTextParser, spec } from '@galacean/artis';
import type { BaseArtis, ItemPropertyPatch, RichTextItemProperty } from '@galacean/artis';
import { UNDERLINE_STYLE_FIELDS } from '../artis-page-controls/constants';

export const MIXED_RICH_TEXT_VALUE = 'mixed';

const inlineFields = [
  'fontSize', 'fontWeight', 'fontStyle', 'color', 'underline',
  ...Object.keys(UNDERLINE_STYLE_FIELDS) as Array<keyof typeof UNDERLINE_STYLE_FIELDS>,
] as const;

type InlineField = typeof inlineFields[number];
type TextRange = { start: number; end: number };
type InlineValues = Record<InlineField, string>;

export function isRichTextInlineField (key: string): key is InlineField {
  return inlineFields.includes(key as InlineField);
}

export function getRichTextSelection (artis: BaseArtis, id: string): TextRange | undefined {
  const mode = artis.editor2D.getActiveEditMode();

  if (mode instanceof RichTextEditMode && mode.hasSelection && mode.editingItem?.getInstanceId() === artis.item.toVfxItemId(id)) {
    const { selectionStart, selectionEnd } = mode.session.textAreaElement;

    return { start: selectionStart, end: selectionEnd };
  }
}

function parseMeasure (value: string): spec.RichTextUnderlineMeasure | undefined {
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+))(px|%)?$/.exec(value);
  const amount = Number(match?.[1]);

  if (match && Number.isFinite(amount)) {
    return { value: amount, unit: match[2] === '%' ? 'percent' : 'px' };
  }
}

function formatMeasure (measure?: spec.RichTextUnderlineMeasure): string {
  return measure ? String(measure.value) + (measure.unit === 'px' ? 'px' : '%') : '';
}

function formatColor (color?: spec.vec4): string {
  return color?.map(channel => Number(channel.toFixed(4))).join(',') ?? '';
}

function readMarkupColor (value: string): string | undefined {
  let hex = value;

  if (!hex.startsWith('#') && typeof document !== 'undefined') {
    const context = document.createElement('canvas').getContext('2d');

    if (context) {
      context.fillStyle = hex;
      hex = context.fillStyle;
    }
  }
  if (!/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(hex)) {
    const rgba = /^rgba?\(([^)]+)\)$/.exec(hex);

    if (rgba) {
      const values = rgba[1].split(',').map(Number);

      return formatColor([values[0], values[1], values[2], values[3] ?? 1]);
    }

    return undefined;
  }
  const digits = hex.slice(1);
  const channels = (digits.length < 5 ? digits.split('').map(digit => digit + digit) : digits.match(/../g)!).map(byte => parseInt(byte, 16));

  return formatColor([channels[0], channels[1], channels[2], (channels[3] ?? 255) / 255]);
}

function readRuns (markup: string): ReturnType<typeof richTextParser> {
  try {
    return richTextParser(markup);
  } catch {
    // 源码编辑中的未闭合标签仍可在面板中修正。
    return [];
  }
}

/** 先解析每个片段的继承值，再判断选区或整层属性是否一致。 */
export function readRichTextInlineFields (property: RichTextItemProperty, range?: TextRange): InlineValues {
  const underline = property.underlineStyle;
  const defaults: InlineValues = {
    fontSize: String(property.fontSize),
    fontWeight: property.fontWeight ?? spec.TextWeight.normal,
    fontStyle: property.fontStyle ?? spec.FontStyle.normal,
    color: formatColor(property.color),
    underline: String(property.underline ?? false),
    underlineLineStyle: underline?.style ?? 'solid',
    underlineThickness: formatMeasure(underline?.thickness),
    underlineOffset: formatMeasure(underline?.offset),
    underlineColor: formatColor(underline?.color),
    underlineSkipInk: String(underline?.skipInk ?? false),
  };
  const values: Partial<InlineValues> = {};
  let offset = 0;

  for (const run of readRuns(property.text)) {
    const start = offset;

    offset += run.text.length;
    if (!run.text || (range && (start >= range.end || offset <= range.start))) {
      continue;
    }

    const attributes = new Map(run.attributes.map(attribute => [attribute.attributeName, attribute.attributeParam]));
    const size = parseInt(attributes.get('size') ?? '', 10);
    const color = attributes.get('color');
    const resolved: InlineValues = {
      ...defaults,
      fontSize: size > 0 ? String(size) : defaults.fontSize,
      fontWeight: attributes.has('b') ? spec.TextWeight.bold : defaults.fontWeight,
      fontStyle: attributes.has('i') ? spec.FontStyle.italic : defaults.fontStyle,
      color: (color && readMarkupColor(color)) || defaults.color,
    };

    if (!property.useLegacyRichText) {
      const lineStyle = attributes.get('underlinestyle');
      const thickness = attributes.get('underlinethickness');
      const offsetValue = attributes.get('underlineoffset');
      const underlineColor = attributes.get('underlinecolor');
      const skipInk = attributes.get('underlineskipink');

      resolved.underline = attributes.has('u') ? String(attributes.get('u') !== 'false') : defaults.underline;
      resolved.underlineLineStyle = lineStyle === 'solid' || lineStyle === 'dotted' || lineStyle === 'wavy' ? lineStyle : defaults.underlineLineStyle;
      resolved.underlineThickness = thickness ? formatMeasure(parseMeasure(thickness)) : defaults.underlineThickness;
      resolved.underlineOffset = offsetValue ? formatMeasure(parseMeasure(offsetValue)) : defaults.underlineOffset;
      resolved.underlineColor = underlineColor === 'auto' ? '' : (underlineColor && readMarkupColor(underlineColor)) || defaults.underlineColor;
      resolved.underlineSkipInk = skipInk === 'true' || skipInk === 'false' ? skipInk : defaults.underlineSkipInk;
    }

    for (const key of inlineFields) {
      values[key] = values[key] === undefined || values[key] === resolved[key] ? resolved[key] : MIXED_RICH_TEXT_VALUE;
    }
  }

  return { ...defaults, ...values };
}

export function parsePropertyColor (value: string): spec.vec4 | undefined {
  const parts = value.split(',').map(part => part.trim() ? Number(part) : NaN);

  if (parts.length === 4 && parts.every((channel, index) => Number.isFinite(channel) && channel >= 0 && channel <= (index === 3 ? 1 : 255))) {
    return [parts[0], parts[1], parts[2], parts[3]];
  }
}

function parseInlineValue (key: InlineField, value: string): number | boolean | string | spec.vec4 | spec.RichTextUnderlineMeasure | undefined {
  switch (key) {
    case 'fontSize': {
      const size = Number(value);

      return Number.isFinite(size) && size > 0 ? size : undefined;
    }
    case 'color':
    case 'underlineColor':
      return parsePropertyColor(value);
    case 'underlineThickness':
    case 'underlineOffset': {
      const measure = parseMeasure(value);

      return measure && (key === 'underlineOffset' || measure.value >= 0) ? measure : undefined;
    }
    case 'underline':
    case 'underlineSkipInk':
      return value === 'true' || value === 'false' ? value === 'true' : undefined;
    case 'underlineLineStyle':
      return value === 'solid' || value === 'dotted' || value === 'wavy' ? value : undefined;
    case 'fontWeight':
      return Object.values(spec.TextWeight).find(weight => String(weight) === value);
    case 'fontStyle':
      return Object.values(spec.FontStyle).find(style => String(style) === value);
  }
}

export function parseRichTextStylePatch (key: InlineField, input: string): ItemPropertyPatch | undefined {
  const value = input.trim();
  const parsed = parseInlineValue(key, value);
  const resets = (!value || value === 'auto') && (key === 'underlineColor' || key === 'underlineThickness' || key === 'underlineOffset');

  if (parsed === undefined && !resets) {
    return;
  }
  if (Object.hasOwn(UNDERLINE_STYLE_FIELDS, key)) {
    return { underlineStyle: { [UNDERLINE_STYLE_FIELDS[key as keyof typeof UNDERLINE_STYLE_FIELDS]]: parsed } };
  }

  return { [key]: parsed };
}
