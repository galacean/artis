/**
 * Shared layout options for rich-text and text toolbars.
 */
import { spec } from '@galacean/artis';
import type { StaticTranslationKey } from '../../shared/i18n/react';

export type SettingsIcon =
  | 'normal'
  | 'italic'
  | 'oblique'
  | 'text-align-left'
  | 'text-align-center'
  | 'text-align-right'
  | 'top'
  | 'middle'
  | 'bottom'
  | 'visible'
  | 'fit'
  | 'clip'
  | 'ellipsis'
  | 'autoWidth'
  | 'autoHeight'
  | 'fixed'
  | 'solid'
  | 'dotted'
  | 'wavy';

export type OptionDef<T extends string | number> = readonly [T, StaticTranslationKey, SettingsIcon];

export const FONT_STYLE_OPTIONS: readonly OptionDef<spec.FontStyle>[] = [
  [spec.FontStyle.normal, 'canvas:canvasTextToolbar.conventional', 'normal'],
  [spec.FontStyle.italic, 'canvas:canvasRichText.italic', 'italic'],
  [spec.FontStyle.oblique, 'canvas:canvasRichText.oblique', 'oblique'],
];

export const HORIZONTAL_ALIGN_OPTIONS: readonly OptionDef<spec.TextAlignment>[] = [
  [spec.TextAlignment.left, 'canvas:canvasSelectionToolbar.leftAligned', 'text-align-left'],
  [spec.TextAlignment.middle, 'canvas:canvasTextToolbar.centerAlignment', 'text-align-center'],
  [spec.TextAlignment.right, 'canvas:canvasSelectionToolbar.rightAligned', 'text-align-right'],
];

export const VERTICAL_ALIGN_OPTIONS: readonly OptionDef<spec.TextVerticalAlign>[] = [
  [spec.TextVerticalAlign.top, 'canvas:canvasRichText.top', 'top'],
  [spec.TextVerticalAlign.middle, 'canvas:canvasRichText.middle', 'middle'],
  [spec.TextVerticalAlign.bottom, 'canvas:canvasRichText.bottom', 'bottom'],
];

export const OVERFLOW_OPTIONS: readonly OptionDef<spec.TextOverflow>[] = [
  [spec.TextOverflow.visible, 'canvas:canvasRichText.visible', 'visible'],
  [spec.TextOverflow.display, 'canvas:canvasRichText.fit', 'fit'],
  [spec.TextOverflow.clip, 'canvas:canvasRichText.clip', 'clip'],
  [spec.TextOverflow.ellipsis, 'canvas:canvasRichText.ellipsis', 'ellipsis'],
];

export const SIZE_MODE_OPTIONS: readonly OptionDef<spec.TextSizeMode>[] = [
  [spec.TextSizeMode.autoWidth, 'canvas:canvasRichText.autoWidth', 'autoWidth'],
  [spec.TextSizeMode.autoHeight, 'canvas:canvasRichText.autoHeight', 'autoHeight'],
  [spec.TextSizeMode.fixed, 'canvas:canvasRichText.fixed', 'fixed'],
];

export const LINE_STYLE_OPTIONS: readonly OptionDef<spec.RichTextUnderlineLineStyle>[] = [
  ['solid', 'canvas:canvasRichText.solid', 'solid'],
  ['dotted', 'canvas:canvasRichText.dotted', 'dotted'],
  ['wavy', 'canvas:canvasRichText.wavy', 'wavy'],
];
