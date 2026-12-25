import { describe, expect, it } from 'vitest';
import { getFontStackWeights, splitFontFamilies } from './font-stack';

describe('font stacks', () => {
  it('preserves quoted commas and escaped quotes', () => {
    expect(splitFontFamilies('"Brand, Display", Roboto, \'Noto Sans SC\', sans-serif')).toEqual(['Brand, Display', 'Roboto', 'Noto Sans SC', 'sans-serif']);
    expect(splitFontFamilies('"A\\"B", serif')).toEqual(['A"B', 'serif']);
  });
  it('uses the primary face for weight choices, never a fallback face', () => {
    expect(getFontStackWeights('Lobster, Noto Sans SC, sans-serif')).toEqual([400]);
    expect(getFontStackWeights('system-ui, Noto Sans SC, sans-serif')).toBeUndefined();
  });
});
