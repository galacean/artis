import { describe, expect, it } from 'vitest';
import { validateGeScene } from '../src/ge-scene';

describe('GE scene validation', () => {
  it('accepts a GE scene without inspecting other fields', () => {
    expect(validateGeScene({ type: 'ge' })).toEqual([]);
    expect(validateGeScene({ type: 'ge', compositionId: 'missing', items: [] })).toEqual([]);
  });

  it('rejects non-GE values', () => {
    expect(validateGeScene({ type: 'lottie' })).toEqual(['场景 type 必须为 ge。']);
    expect(validateGeScene(null)).toHaveLength(1);
    expect(validateGeScene(['ge'])).toHaveLength(1);
  });
});
