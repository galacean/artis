/**
 * Text/rich-text toolbar view model: aggregate font, weight, size, color, and plain-text stroke state.
 */
import { ArtisItemType, getRichTextSelectionOptions, spec } from '@galacean/artis';
import type { RichTextItemSchema, RichTextOptions, TextItemSchema } from '@galacean/artis';
import {
  DEFAULT_OUTLINE_COLOR,
  DEFAULT_RICH_TEXT_FONT_SIZE,
  DEFAULT_TEXT_COLOR,
  DEFAULT_TEXT_FONT_SIZE,
  resolveUniformColor,
  uniformValue,
} from '../canvas-text-style-utils';
import type { RgbaColor } from '../canvas-text-style-utils';

export const FONT_WEIGHT_OPTIONS = [
  { value: spec.TextWeight.normal, labelKey: 'canvas:canvasTextToolbar.conventional', cssWeight: 400 },
  { value: spec.TextWeight.bold, labelKey: 'canvas:canvasTextToolbar.bold', cssWeight: 700 },
  { value: spec.TextWeight.lighter, labelKey: 'canvas:canvasTextToolbar.fineBody', cssWeight: 300 },
] as const;

export type TextToolbarViewModel = {
  isRichText: boolean;
  fontFamily: string;
  fontWeight: spec.TextWeight | 'mixed';
  allowedFontWeights: readonly string[] | undefined;
  fontSize: number | 'mixed';
  textAlign: spec.TextAlignment;
  baseColor: RgbaColor;
  isColorMixed: boolean;
  textColor: RgbaColor;
  outlineEnabled: boolean;
  outlineColor: RgbaColor;
  outlineWidth: number;
};

export function resolveTextToolbarViewModel (
  schema: TextItemSchema | RichTextItemSchema,
  richTextRuns: readonly RichTextOptions[],
  hasRichTextSelection: boolean,
): TextToolbarViewModel {
  const property = schema.property;
  const isRichText = schema.type === ArtisItemType.RICH_TEXT;
  const fontFamily = property.fontFamily ?? 'sans-serif';
  const defaultWeight = property.fontWeight ?? spec.TextWeight.normal;
  const fontWeight = uniformValue(richTextRuns.map(run => run.fontWeight ?? defaultWeight), defaultWeight);
  const allowedFontWeights = hasRichTextSelection ? getRichTextSelectionOptions(property, 'fontWeight') : undefined;
  const fontSize = uniformValue(
    richTextRuns.map(run => run.fontSize),
    property.fontSize ?? (isRichText ? DEFAULT_RICH_TEXT_FONT_SIZE : DEFAULT_TEXT_FONT_SIZE),
  );
  const textAlign = property.textAlign ?? spec.TextAlignment.left;
  const baseColor = property.color ?? DEFAULT_TEXT_COLOR;
  const { isMixed: isColorMixed, color: textColor } = resolveUniformColor(
    richTextRuns.map(run => run.fontColor),
    baseColor,
  );
  const outlineEnabled = !isRichText && (schema.property.outlineEnabled ?? false);
  const outlineColor = (!isRichText && schema.property.outlineColor) || DEFAULT_OUTLINE_COLOR;
  const outlineWidth = !isRichText ? schema.property.outlineWidth ?? 0 : 0;

  return {
    isRichText,
    fontFamily,
    fontWeight,
    allowedFontWeights,
    fontSize,
    textAlign,
    baseColor,
    isColorMixed,
    textColor,
    outlineEnabled,
    outlineColor,
    outlineWidth,
  };
}
