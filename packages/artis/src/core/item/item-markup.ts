import { spec, RichTextDocument, richTextParser } from '../../shared';
import type { RichTextEditMode } from '../../shared';
import type { RichTextItemProperty } from '../types';

/**
 * The inline element attribute patching, selection formatting, and style following query functions: a pure function set for inline elements.
 * The tag table and color serialization mechanism are shared privately within this file; additional support for inline styles is added here for export.
 */

const INLINE_TAGS = {
  fontSize: 'size',
  fontWeight: 'b',
  fontStyle: 'i',
  color: 'color',
  underline: 'u',
};

const UNDERLINE_STYLE_TAGS = {
  style: 'underlinestyle',
  thickness: 'underlinethickness',
  offset: 'underlineoffset',
  color: 'underlinecolor',
  skipInk: 'underlineskipink',
} satisfies Record<keyof spec.RichTextUnderlineStyle, string>;

/** GE b/i tags only enable bold/italic; removing tags restores inheritance from the item's default style. */
export function getRichTextSelectionOptions (property: Pick<RichTextItemProperty, 'fontWeight' | 'fontStyle'>, key: string): string[] | undefined {
  if (key === 'fontWeight') {
    return [...new Set([property.fontWeight ?? spec.TextWeight.normal, spec.TextWeight.bold])];
  }
  if (key === 'fontStyle') {
    return [...new Set([property.fontStyle ?? spec.FontStyle.normal, spec.FontStyle.italic])];
  }
}

/** Modify the selection using the native editing session, preserving local undo and the `richtextinput` event chain. */
export function formatRichTextSelection (
  mode: RichTextEditMode,
  property: RichTextItemProperty,
  changes: Partial<Pick<RichTextItemProperty, keyof typeof INLINE_TAGS | 'underlineStyle'>>,
): boolean {
  if (!mode.hasSelection) {
    return false;
  }
  const formats: Array<[string, string | null]> = [];
  const underlineStyle = changes.underlineStyle;
  const colorMarkup = (color: spec.vec4): string => '#' + color.map((channel, index) =>
    Math.round(index === 3 ? channel * 255 : channel).toString(16).padStart(2, '0')).join('');

  for (const [key, tag] of Object.entries(INLINE_TAGS)) {
    const value = changes[key as keyof typeof INLINE_TAGS];

    if (key === 'fontWeight' || key === 'fontStyle') {
      const options = getRichTextSelectionOptions(property, key);

      if (typeof value === 'string' && options?.includes(value) === true) {
        formats.push([tag, String(value) === options[0] ? null : '']);
      }
    } else if (key === 'fontSize' && typeof value === 'number' && Number.isFinite(value) && value >= 1) {
      formats.push([tag, String(Math.floor(value))]);
    } else if (key === 'color' && Array.isArray(value)) {
      formats.push([tag, colorMarkup(value)]);
    } else if (key === 'underline' && property.useLegacyRichText !== true && typeof value === 'boolean') {
      formats.push([tag, String(value)]);
    }
  }
  if (underlineStyle && property.useLegacyRichText !== true) {
    for (const [key, tag] of Object.entries(UNDERLINE_STYLE_TAGS)) {
      if (!Object.hasOwn(underlineStyle, key)) {
        continue;
      }
      const value = underlineStyle[key as keyof spec.RichTextUnderlineStyle];

      if (value === undefined) {
        formats.push([tag, 'auto']);
      } else if (Array.isArray(value)) {
        formats.push([tag, colorMarkup(value)]);
      } else if (typeof value === 'object') {
        formats.push([tag, value.value + (value.unit === 'percent' ? '%' : 'px')]);
      } else {
        formats.push([tag, String(value)]);
      }
    }
  }
  let applied = false;

  for (const [tag, value] of formats) {
    // GE 2.11 runtime supports any rich text tags, but the public type does not include the underscore tag.
    applied = mode.formatSelection(tag as Parameters<RichTextEditMode['formatSelection']>[0], value) || applied;
  }
  if (applied) {
    mode.session.textAreaElement.focus({ preventScroll: true });
  }

  return applied;
}

/** Read the original color overrides, because the renderer fills in inherited colors. */
export function underlineFollowsFontColor (property: RichTextItemProperty, range?: { start: number; end: number }): boolean {
  const followsByDefault = property.underlineStyle?.color === undefined;

  if (!property.text.includes('</underlinecolor>')) {
    return followsByDefault;
  }
  let offset = 0;
  let hasUnderline = false;

  for (const { text, attributes } of richTextParser(property.text)) {
    const start = offset;

    offset += text.length;
    if (!/[^\n]/.test(text) || (range && (offset <= range.start || start >= range.end))) {
      continue;
    }
    const underline = attributes.findLast(attribute => attribute.attributeName === 'u');

    if (underline ? underline.attributeParam === 'false' : property.underline !== true) {
      continue;
    }
    hasUnderline = true;
    const color = attributes.findLast(attribute => attribute.attributeName === UNDERLINE_STYLE_TAGS.color)?.attributeParam;

    if (!(color !== undefined && color !== '' ? color === 'auto' : followsByDefault)) {
      return false;
    }
  }

  return hasUnderline || followsByDefault;
}

/** Write the changes to the foundation attribute, and remove this attribute from all text fragments. */
export function buildRichTextBasePatch (
  current: Pick<RichTextItemProperty, 'text' | 'underlineStyle'>,
  changes: Record<string, unknown>,
): Record<string, unknown> {
  const patch = { ...changes };
  const tags = Object.entries(INLINE_TAGS).filter(([key]) => Object.hasOwn(changes, key)).map(([, tag]) => tag);
  const underlineStyle = changes.underlineStyle as spec.RichTextUnderlineStyle | undefined;

  if (underlineStyle) {
    for (const [key, tag] of Object.entries(UNDERLINE_STYLE_TAGS)) {
      if (Object.hasOwn(underlineStyle, key)) {
        tags.push(tag);
      }
    }
  }
  if (underlineStyle) {
    const nextStyle = { ...current.underlineStyle, ...underlineStyle };

    patch.underlineStyle = nextStyle;
  }

  const markup = current.text;
  const presentTags = tags.filter(tag => markup.includes(`</${tag}>`));

  if (presentTags.length > 0) {
    const document = new RichTextDocument(markup);
    const end = document.text.length;

    for (const tag of presentTags) {
      if (document.getFormat(0, end, tag) !== undefined) {
        document.format(0, end, tag, null);
      }
    }
    if (document.markup !== markup) {
      patch.text = document.markup;
    }
  }

  return patch;
}
