import { describe, expect, it } from 'vitest';
import { colorWithAlpha, lengthInputValue, readColorChannels, validateNumericInput } from './html-style-input-validation';

describe('style input values', () => {
  it('adds a unit to bare numbers while preserving CSS expressions and authored units', () => {
    expect(lengthInputValue('1.25', 'rem')).toBe('1.25rem');
    for (const value of ['2em', '50%', 'auto', 'calc(100% - 2rem)', 'var(--space)', '']) {
      expect(lengthInputValue(value, 'px')).toBe(value);
    }
  });
  it('rejects invalid and out-of-range numbers without coercing them', () => {
    expect(validateNumericInput('12px', 0, 100)).toBe('请输入有效数字');
    expect(validateNumericInput('Infinity', 0, 100)).toBe('请输入有效数字');
    expect(validateNumericInput('-1', 0, 100)).toBe('不能小于 0');
    expect(validateNumericInput('101', 0, 100)).toBe('不能大于 100');
    expect(validateNumericInput('18.5', 0, 100)).toBeUndefined();
  });
  it('keeps alpha when converting editable color formats', () => {
    expect(readColorChannels('#f008')).toEqual({ hex: '#FF0000', alpha: 136 / 255 });
    expect(readColorChannels('rgb(60 64 67 / 18%)')).toEqual({ hex: '#3C4043', alpha: 0.18 });
    expect(readColorChannels('rgba(255, 0, 0, 0)')).toEqual({ hex: '#FF0000', alpha: 0 });
    expect(colorWithAlpha('#FF0000', 0.18)).toBe('rgba(255, 0, 0, 0.18)');
    expect(readColorChannels('var(--brand)')).toBeUndefined();
  });
});
