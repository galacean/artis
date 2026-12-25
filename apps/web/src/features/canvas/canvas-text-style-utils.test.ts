import { describe, expect, it } from 'vitest';
import type { RichTextOptions } from '@galacean/artis';
import {
  colorToCss,
  hexToColorTuple,
  isSameRichTextSelection,
  parseUnderlineMeasure,
} from './canvas-text-style-utils';
import type { RichTextSelectionState } from './canvas-text-style-utils';

describe('canvas-text-style-utils', () => {
  it('formats RGBA tuples as CSS color strings', () => {
    expect(colorToCss([255, 128, 0, 0.5])).toBe('rgb(255 128 0 / 0.5)');
  });

  it('rejects non-hex strings in hexToColorTuple instead of parsing partial NaN channels', () => {
    expect(hexToColorTuple('#1a2b3c', 0.8)).toEqual([26, 43, 60, 0.8]);
    expect(hexToColorTuple('#zzzzzz', 0.5)).toEqual([0, 0, 0, 0.5]);
    expect(hexToColorTuple('invalid', 1)).toEqual([0, 0, 0, 1]);
  });

  it('validates underline thickness and offset measures', () => {
    expect(parseUnderlineMeasure('Auto', 'thickness')).toEqual({ valid: true, value: undefined });
    expect(parseUnderlineMeasure('12%', 'thickness')).toEqual({ valid: true, value: { value: 12, unit: 'percent' } });
    expect(parseUnderlineMeasure('-1', 'thickness')).toEqual({ valid: false });
    expect(parseUnderlineMeasure('-2px', 'offset')).toEqual({ valid: true, value: { value: -2, unit: 'px' } });
  });

  it('detects fontFamily changes in rich text selection comparison', () => {
    const baseRun: RichTextOptions = {
      text: 'Hello',
      isNewLine: false,
      fontFamily: 'Inter',
      fontSize: 24,
      fontColor: [0, 0, 0, 1],
    };
    const prev: RichTextSelectionState = {
      runs: [baseRun],
      hasRange: true,
      underlineFollowsFont: true,
    };
    const same: RichTextSelectionState = {
      runs: [{ ...baseRun, fontColor: [0, 0, 0, 1] }],
      hasRange: true,
      underlineFollowsFont: true,
    };
    const changedFont: RichTextSelectionState = {
      runs: [{ ...baseRun, fontFamily: 'Georgia' }],
      hasRange: true,
      underlineFollowsFont: true,
    };

    expect(isSameRichTextSelection(prev, same)).toBe(true);
    expect(isSameRichTextSelection(prev, changedFont)).toBe(false);
  });
});
