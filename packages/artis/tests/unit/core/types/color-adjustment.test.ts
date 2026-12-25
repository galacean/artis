import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SPRITE_COLOR_ADJUSTMENT,
  isDefaultSpriteColorAdjustment,
  normalizeSpriteColorAdjustment,
} from '../../../../src/core/types';

describe('SpriteColorAdjustment', () => {
  it('缺省值全部为 0，并对输入范围进行归一化', () => {
    expect(normalizeSpriteColorAdjustment()).toEqual(DEFAULT_SPRITE_COLOR_ADJUSTMENT);
    expect(normalizeSpriteColorAdjustment({ hue: 999, saturation: -200, brightness: Number.NaN, contrast: 40 })).toEqual({
      hue: 180,
      saturation: -100,
      brightness: 0,
      contrast: 40,
    });
  });

  it('能识别还原状态', () => {
    expect(isDefaultSpriteColorAdjustment({ hue: 0, saturation: 0, brightness: 0, contrast: 0 })).toBe(true);
    expect(isDefaultSpriteColorAdjustment({ hue: 1 })).toBe(false);
  });
});
