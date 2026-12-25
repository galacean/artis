import { it, expect, describe } from 'vitest';
import {
  AlignType,
  DistributeType,
  SizeAdaptDirection,
  BaseItemPropertyKey,
} from '../../../src';

describe('core runtime enum exports', () => {
  it('exports command and core option enums as runtime values', () => {
    expect(AlignType.LEFT).toBe('left');
    expect(DistributeType.VERTICAL_SPACING).toBe('vertical-spacing');
    expect(BaseItemPropertyKey.NAME).toBe('name');
    expect(SizeAdaptDirection.X).toBe('x');
  });
});
