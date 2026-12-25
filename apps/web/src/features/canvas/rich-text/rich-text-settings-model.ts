/**
 * Pure domain model for the rich-text advanced settings panel:
 * aggregates styles across runs, derives live preview styles, and parses numeric fields without React or DOM dependencies.
 */
import type { CSSProperties } from 'react';
import { spec } from '@galacean/artis';
import type { RichTextItemSchema, RichTextOptions } from '@galacean/artis';
import {
  DEFAULT_RICH_TEXT_FONT_SIZE,
  DEFAULT_RICH_TEXT_LINE_HEIGHT,
  DEFAULT_TEXT_COLOR,
  colorToCss,
  formatUnderlineMeasure,
  resolveUniformColor,
  uniformValue,
} from '../canvas-text-style-utils';
import type { RgbaColor } from '../canvas-text-style-utils';

export type PreviewOptionMap = {
  fontStyle: spec.FontStyle;
  textAlign: spec.TextAlignment;
  textVerticalAlign: spec.TextVerticalAlign;
  textOverflow: spec.TextOverflow;
  autoResize: spec.TextSizeMode;
  lineStyle: spec.RichTextUnderlineLineStyle;
};

export type PreviewOption = {
  [K in keyof PreviewOptionMap]: { key: K; value: PreviewOptionMap[K] };
}[keyof PreviewOptionMap];

export type AggregatedRichTextSettings = {
  fontStyle: spec.FontStyle | 'mixed';
  underline: boolean | 'mixed';
  lineStyle: spec.RichTextUnderlineLineStyle | 'mixed';
  isUnderlineColorMixed: boolean;
  currentUnderlineColor: RgbaColor;
  skipInk: boolean | 'mixed';
  fontFamily: string;
  fontWeight: spec.TextWeight | 'mixed';
  fontSize: number | 'mixed';
  isTextColorMixed: boolean;
  previewColor: RgbaColor;
  thickness: string;
  offset: string;
  previewOffset: string;
};

export type RichTextPreviewModel = {
  active: boolean;
  justifyContent: CSSProperties['justifyContent'];
  layoutClassName: string | undefined;
  isMixed: boolean;
  sampleStyle: CSSProperties;
};

export function aggregateRichTextSettings (
  property: RichTextItemSchema['property'],
  runs: readonly RichTextOptions[],
): AggregatedRichTextSettings {
  const underlineStyle = property.underlineStyle;
  const defaultFontStyle = property.fontStyle ?? spec.FontStyle.normal;
  const fontStyle = uniformValue(runs.map(run => run.fontStyle ?? defaultFontStyle), defaultFontStyle);
  const underline = uniformValue(runs.map(run => Boolean(run.underlineStyle)), property.underline ?? false);
  const underlineStyles = runs.flatMap(run => run.underlineStyle ? [run.underlineStyle] : []);
  const lineStyle = uniformValue(underlineStyles.map(style => style.style ?? 'solid'), underlineStyle?.style ?? 'solid');
  const defaultUnderlineColor = underlineStyle?.color ?? property.color ?? DEFAULT_TEXT_COLOR;
  const { isMixed: isUnderlineColorMixed, color: currentUnderlineColor } = resolveUniformColor(
    underlineStyles.map(style => style.color),
    defaultUnderlineColor,
  );
  const skipInk = uniformValue(underlineStyles.map(style => style.skipInk ?? false), underlineStyle?.skipInk ?? false);
  const fontFamily = uniformValue(runs.map(run => run.fontFamily ?? property.fontFamily ?? 'sans-serif'), property.fontFamily ?? 'sans-serif');
  const fontWeight = uniformValue(runs.map(run => run.fontWeight ?? property.fontWeight ?? spec.TextWeight.normal), property.fontWeight ?? spec.TextWeight.normal);
  const fontSize = uniformValue(runs.map(run => run.fontSize ?? property.fontSize ?? DEFAULT_RICH_TEXT_FONT_SIZE), property.fontSize ?? DEFAULT_RICH_TEXT_FONT_SIZE);
  const { isMixed: isTextColorMixed, color: previewColor } = resolveUniformColor(
    runs.map(run => run.fontColor),
    property.color ?? DEFAULT_TEXT_COLOR,
  );
  const thickness = uniformValue(
    underlineStyles.map(style => formatUnderlineMeasure(style.thickness, 'thickness')),
    formatUnderlineMeasure(underlineStyle?.thickness, 'thickness'),
  );
  const offset = uniformValue(
    underlineStyles.map(style => formatUnderlineMeasure(style.offset, 'offset')),
    formatUnderlineMeasure(underlineStyle?.offset, 'offset'),
  );
  const previewOffset = uniformValue(
    underlineStyles.map(style => style.offset ? formatUnderlineMeasure(style.offset, 'offset') : '8%'),
    underlineStyle?.offset ? formatUnderlineMeasure(underlineStyle.offset, 'offset') : '8%',
  );

  return {
    fontStyle,
    underline,
    lineStyle,
    isUnderlineColorMixed,
    currentUnderlineColor,
    skipInk,
    fontFamily,
    fontWeight,
    fontSize,
    isTextColorMixed,
    previewColor,
    thickness,
    offset,
    previewOffset,
  };
}

export function getPreviewFontSize (preview: PreviewOption | undefined): number {
  if (!preview) {
    return 24;
  }
  if (preview.key === 'autoResize') {
    return preview.value === spec.TextSizeMode.autoWidth ? 10 : 20;
  }
  if (preview.key === 'textOverflow') {
    return preview.value === spec.TextOverflow.display ? 12 : 20;
  }

  return 24;
}

function scalePreviewMeasure (
  measure: string,
  fontSize: number | 'mixed',
  previewFontSize: number,
): string | undefined {
  if (!measure || measure === 'auto' || measure === 'mixed' || (fontSize === 'mixed' && !measure.endsWith('%'))) {
    return undefined;
  }

  return measure.endsWith('%') ? measure : `${Number(measure) * previewFontSize / (Number(fontSize) || previewFontSize)}px`;
}

export function buildRichTextPreviewModel (
  aggregated: AggregatedRichTextSettings,
  property: RichTextItemSchema['property'],
  preview: PreviewOption | undefined,
  underlineEnabled: boolean,
): RichTextPreviewModel {
  const {
    fontStyle,
    underline,
    lineStyle,
    isUnderlineColorMixed,
    currentUnderlineColor,
    skipInk,
    fontFamily,
    fontWeight,
    fontSize,
    isTextColorMixed,
    previewColor,
    thickness,
    previewOffset,
  } = aggregated;

  const previewFontStyle = preview?.key === 'fontStyle' ? preview.value : fontStyle;
  const previewLineStyle = preview?.key === 'lineStyle' ? preview.value : lineStyle;
  const previewTextAlign = preview?.key === 'textAlign' ? preview.value : property.textAlign;
  const previewVerticalAlign = preview?.key === 'textVerticalAlign' ? preview.value : property.textVerticalAlign;
  const layoutClassName = preview?.key === 'textOverflow'
    ? `overflow-${preview.value}`
    : preview?.key === 'autoResize'
      ? `size-${preview.value}`
      : undefined;
  const previewFontSize = getPreviewFontSize(preview);
  const isMixed = previewFontStyle === 'mixed'
    || fontFamily === 'mixed'
    || fontWeight === 'mixed'
    || isTextColorMixed
    || underline === 'mixed'
    || (underlineEnabled && (
      previewLineStyle === 'mixed'
      || isUnderlineColorMixed
      || skipInk === 'mixed'
      || thickness === 'mixed'
      || previewOffset === 'mixed'
      || fontSize === 'mixed'
    ));

  const justifyContent: CSSProperties['justifyContent'] = !preview
    ? 'center'
    : layoutClassName || previewVerticalAlign === spec.TextVerticalAlign.top
      ? 'flex-start'
      : previewVerticalAlign === spec.TextVerticalAlign.bottom
        ? 'flex-end'
        : 'center';

  const baseFontSize = property.fontSize || DEFAULT_RICH_TEXT_FONT_SIZE;
  const sampleStyle: CSSProperties = {
    fontFamily: fontFamily === 'mixed' ? undefined : fontFamily,
    fontStyle: previewFontStyle === 'mixed' ? undefined : previewFontStyle,
    fontWeight: fontWeight === 'mixed' ? undefined : fontWeight,
    fontSize: previewFontSize,
    lineHeight: `${(property.lineHeight ?? DEFAULT_RICH_TEXT_LINE_HEIGHT) * previewFontSize / baseFontSize}px`,
    letterSpacing: `${(property.letterSpacing ?? 0) * previewFontSize / baseFontSize}px`,
    color: isTextColorMixed ? undefined : colorToCss(previewColor),
    textAlign: previewTextAlign === spec.TextAlignment.middle ? 'center' : previewTextAlign === spec.TextAlignment.right ? 'right' : 'left',
    textDecorationLine: underlineEnabled ? 'underline' : 'none',
    textDecorationStyle: previewLineStyle === 'mixed' ? undefined : previewLineStyle,
    textDecorationColor: isUnderlineColorMixed ? undefined : colorToCss(currentUnderlineColor),
    textDecorationThickness: scalePreviewMeasure(thickness, fontSize, previewFontSize),
    textUnderlineOffset: scalePreviewMeasure(previewOffset, fontSize, previewFontSize),
    textDecorationSkipInk: skipInk === 'mixed' ? undefined : skipInk ? 'auto' : 'none',
  };

  return {
    active: Boolean(preview),
    justifyContent,
    layoutClassName,
    isMixed,
    sampleStyle,
  };
}

export function parseNumericPropertyInput (raw: string, key: 'lineHeight' | 'letterSpacing'): number | undefined {
  const amount = Number(raw);

  if (!raw || !Number.isFinite(amount) || (key === 'lineHeight' && amount < 0)) {
    return undefined;
  }

  return amount;
}
