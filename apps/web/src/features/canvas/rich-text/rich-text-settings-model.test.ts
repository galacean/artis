import { describe, expect, it } from 'vitest';
import { spec } from '@galacean/artis';
import type { RichTextItemSchema, RichTextOptions } from '@galacean/artis';
import {
  aggregateRichTextSettings,
  buildRichTextPreviewModel,
  getPreviewFontSize,
  parseNumericPropertyInput,
} from './rich-text-settings-model';

function createBaseProperty (overrides: Partial<RichTextItemSchema['property']> = {}): RichTextItemSchema['property'] {
  return {
    text: 'Hello',
    fontFamily: 'Inter',
    fontSize: 40,
    fontWeight: spec.TextWeight.normal,
    fontStyle: spec.FontStyle.normal,
    color: [10, 20, 30, 1],
    textAlign: spec.TextAlignment.left,
    textVerticalAlign: spec.TextVerticalAlign.middle,
    lineHeight: 48,
    letterSpacing: 2,
    ...overrides,
  };
}

describe('rich-text-settings-model', () => {
  it('多片段样式一致时聚合为单一值，不一致时聚合为 mixed', () => {
    const property = createBaseProperty({ underline: true });
    const uniformRuns: RichTextOptions[] = [
      { text: 'a', isNewLine: false, fontWeight: spec.TextWeight.bold, fontSize: 32, underlineStyle: { style: 'wavy', skipInk: true } },
      { text: 'b', isNewLine: false, fontWeight: spec.TextWeight.bold, fontSize: 32, underlineStyle: { style: 'wavy', skipInk: true } },
    ];
    const uniform = aggregateRichTextSettings(property, uniformRuns);

    expect(uniform.fontWeight).toBe(spec.TextWeight.bold);
    expect(uniform.fontSize).toBe(32);
    expect(uniform.underline).toBe(true);
    expect(uniform.lineStyle).toBe('wavy');
    expect(uniform.skipInk).toBe(true);

    const mixedRuns: RichTextOptions[] = [
      { text: 'a', isNewLine: false, fontSize: 40, fontStyle: spec.FontStyle.normal, fontColor: [255, 0, 0, 1] },
      { text: 'b', isNewLine: false, fontSize: 40, fontStyle: spec.FontStyle.italic, fontColor: [0, 0, 255, 1] },
    ];
    const mixed = aggregateRichTextSettings(property, mixedRuns);

    expect(mixed.fontStyle).toBe('mixed');
    expect(mixed.isTextColorMixed).toBe(true);
  });

  it('根据预览选项正确计算字号、布局类名与样本样式', () => {
    const property = createBaseProperty({ underline: true });
    const aggregated = aggregateRichTextSettings(property, []);

    expect(getPreviewFontSize(undefined)).toBe(24);
    expect(getPreviewFontSize({ key: 'autoResize', value: spec.TextSizeMode.autoWidth })).toBe(10);
    expect(getPreviewFontSize({ key: 'textOverflow', value: spec.TextOverflow.display })).toBe(12);
    expect(getPreviewFontSize({ key: 'textOverflow', value: spec.TextOverflow.ellipsis })).toBe(20);

    const inactive = buildRichTextPreviewModel(aggregated, property, undefined, true);

    expect(inactive.active).toBe(false);
    expect(inactive.justifyContent).toBe('center');

    const overflowPreview = buildRichTextPreviewModel(
      aggregated,
      property,
      { key: 'textOverflow', value: spec.TextOverflow.ellipsis },
      true,
    );

    expect(overflowPreview.active).toBe(true);
    expect(overflowPreview.layoutClassName).toBe(`overflow-${spec.TextOverflow.ellipsis}`);
    expect(overflowPreview.justifyContent).toBe('flex-start');
    expect(overflowPreview.sampleStyle.fontSize).toBe(20);
    expect(overflowPreview.sampleStyle.textDecorationLine).toBe('underline');
  });

  it('按字段规则校验行高与字间距输入', () => {
    expect(parseNumericPropertyInput('1.5', 'lineHeight')).toBe(1.5);
    expect(parseNumericPropertyInput('-1', 'lineHeight')).toBeUndefined();
    expect(parseNumericPropertyInput('', 'lineHeight')).toBeUndefined();
    expect(parseNumericPropertyInput('-2.5', 'letterSpacing')).toBe(-2.5);
    expect(parseNumericPropertyInput('abc', 'letterSpacing')).toBeUndefined();
  });
});
