import { it, expect, describe } from 'vitest';
import { InputEventKey as EffectsInputEventKey } from '@galacean/effects';
import { Color as ModelColor } from '@galacean/effects-plugin-model';
import { VideoComponent as MultimediaVideoComponent } from '@galacean/effects-plugin-multimedia';
import { Color, InputEventKey, VideoComponent } from '../../../src/shared';

describe('shared Galacean facade', () => {
  it('preserves runtime export identity', () => {
    expect(InputEventKey).toBe(EffectsInputEventKey);
    expect(Color).toBe(ModelColor);
    expect(VideoComponent).toBe(MultimediaVideoComponent);
  });

  it('preserves constructability and instanceof behavior', () => {
    expect(new InputEventKey()).toBeInstanceOf(EffectsInputEventKey);
    expect(new Color(1, 0.5, 0.25, 1)).toBeInstanceOf(ModelColor);
  });
});
