import { describe, expect, test } from 'vitest';

import {
  createFontStylesheetUrls,
  createTailwindFontLoadPlan,
  createFontStack,
  createWebFontLoadPlan,
  getFontCatalogInfo,
  getFontFamily,
  queryFontFamilies,
  validateFontSelection,
} from './index';

describe('font catalog', () => {
  test('builds host-configured stylesheet URLs from a web font load plan', () => {
    expect(createFontStylesheetUrls({
      families: [{
        family: 'Noto Serif SC',
        styles: ['italic', 'normal', 'italic'],
        weights: [700, 400, 700],
      }],
    }, {
      endpoint: 'https://fonts.example.test/css2',
    })).toEqual([
      'https://fonts.example.test/css2?family=Noto+Serif+SC:ital,wght@0,400;0,700;1,400;1,700&display=swap',
    ]);
  });
  test('reports snapshot information and performs exact case-insensitive lookup', () => {
    expect(getFontCatalogInfo()).toMatchObject({
      schemaVersion: 1,
      source: 'google-fonts',
      tagsAvailable: true,
    });
    expect(getFontCatalogInfo().fontCount).toBeGreaterThanOrEqual(100);
    expect(getFontCatalogInfo().fontCount).toBeLessThanOrEqual(300);
    expect(getFontCatalogInfo().sourceFontCount).toBeGreaterThan(1000);
    expect(getFontFamily('noto sans sc')).toMatchObject({
      family: 'Noto Sans SC',
      category: 'sans-serif',
    });
    expect(getFontFamily('not a real font')).toBeUndefined();
  });

  test('filters by language, role, and required weights deterministically', () => {
    const matches = queryFontFamilies({
      language: 'zh-CN',
      role: 'body',
      requiredWeights: [400, 700],
      categories: ['sans-serif'],
      limit: 5,
    });

    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].font.subsets).toContain('chinese-simplified');
    expect(matches.every(match => match.font.roles.includes('body'))).toBe(true);
    expect(matches.every(match => [400, 700].every(weight => match.font.weights.includes(weight)))).toBe(true);
    expect(matches.map(match => match.font.family)).toContain('Noto Sans SC');
    expect(queryFontFamilies({ language: 'zh-CN', role: 'body', limit: 5 })).toEqual(
      queryFontFamilies({ language: 'zh-CN', role: 'body', limit: 5 }),
    );
  });

  test('uses requested weights as ranking preferences without excluding CJK display faces', () => {
    const matches = queryFontFamilies({
      language: 'zh-CN',
      role: 'heading',
      preferredWeights: [400, 700],
      tags: ['playful'],
      limit: 10,
    });

    expect(matches.map(match => match.font.family)).toContain('ZCOOL KuaiLe');
    expect(matches.find(match => match.font.family === 'ZCOOL KuaiLe')?.matched)
      .toContain('preferred-weights:partial');
  });

  test('can rank display-only CJK faces for heading without admitting them to body', () => {
    const headings = queryFontFamilies({
      language: 'zh-CN',
      preferredRole: 'heading',
      categories: ['handwriting'],
      limit: 20,
    });
    const body = queryFontFamilies({ language: 'zh-CN', role: 'body', limit: 50 });

    const displayOnly = headings.find(match => !match.font.roles.includes('body'));

    expect(displayOnly?.matched).toContain('preferred-role:display');
    expect(body.map(match => match.font.family)).not.toContain(displayOnly?.font.family);
  });

  test('enriches CJK families with curated roles and semantic tags', () => {
    expect(getFontFamily('ZCOOL KuaiLe')).toMatchObject({
      roles: ['heading', 'display'],
      tags: expect.arrayContaining([
        expect.objectContaining({ name: 'playful' }),
        expect.objectContaining({ name: 'distinctive' }),
      ]),
    });

    const matches = queryFontFamilies({
      language: 'zh-CN',
      role: 'heading',
      tags: ['playful'],
      limit: 3,
    });

    expect(matches[0].font.family).toBe('ZCOOL KuaiLe');
    expect(matches[0].matched).toContain('tags');
  });

  test('keeps expressive CJK display faces out of body copy', () => {
    const displayOnly = queryFontFamilies({ language: 'zh-CN', preferredRole: 'heading', limit: 50 })
      .find(match => !match.font.roles.includes('body'));

    expect(displayOnly?.font.roles).toContain('display');
    expect(queryFontFamilies({ language: 'zh-CN', role: 'body', limit: 50 }).map(match => match.font.family))
      .not.toContain(displayOnly?.font.family);
  });
});

describe('font selection', () => {
  test('returns actionable validation errors for unknown fonts, unsuitable roles, and weights', () => {
    expect(validateFontSelection({ family: 'Imaginary Sans', role: 'body' })).toMatchObject({
      valid: false,
      errors: [{ code: 'FONT_NOT_FOUND' }],
    });

    const result = validateFontSelection({
      family: 'ZCOOL KuaiLe',
      role: 'body',
      language: 'zh-CN',
      weights: [400, 700],
    });

    expect(result.valid).toBe(false);
    expect(result.errors.map(error => error.code)).toEqual(
      expect.arrayContaining(['ROLE_NOT_SUPPORTED', 'WEIGHT_NOT_SUPPORTED']),
    );
  });

  test('creates a provider-neutral, deduplicated load plan', () => {
    const plan = createWebFontLoadPlan([
      { family: 'Noto Sans SC', role: 'body', weights: [700, 400, 400] },
      { family: 'Noto Sans SC', role: 'label', weights: [500] },
      { family: 'ZCOOL KuaiLe', role: 'display', weights: [400] },
    ]);

    expect(plan).toEqual({
      families: [
        { family: 'Noto Sans SC', styles: ['normal'], weights: [400, 500, 700] },
        { family: 'ZCOOL KuaiLe', styles: ['normal'], weights: [400] },
      ],
    });
  });

  test('creates language-aware fallback stacks', () => {
    expect(createFontStack({ family: 'Noto Sans SC', language: 'zh-CN' })).toEqual([
      'Noto Sans SC',
      'PingFang SC',
      'Microsoft YaHei',
      'system-ui',
      'sans-serif',
    ]);
    expect(createFontStack({ family: 'Noto Serif SC', language: 'zh-CN' })).toEqual([
      'Noto Serif SC',
      'Songti SC',
      'STSong',
      'serif',
    ]);
  });

  test('derives a catalog-validated load plan from Tailwind font roles', () => {
    expect(createTailwindFontLoadPlan({
      theme: {
        fontFamily: {
          display: '"Ma Shan Zheng", cursive',
        },
        extend: {
          fontFamily: {
            body: ['Noto Sans SC', 'PingFang SC', 'sans-serif'],
            headline: ['Noto Serif SC', 'serif'],
            label: ['Noto Sans SC', 'sans-serif'],
            misc: ['Imaginary Sans', 'system-ui'],
          },
        },
      },
    })).toEqual({
      families: [
        { family: 'Ma Shan Zheng', styles: ['normal'], weights: [400] },
        { family: 'Noto Sans SC', styles: ['normal'], weights: [400, 700] },
        { family: 'Noto Serif SC', styles: ['normal'], weights: [400, 600, 700] },
      ],
    });
  });
});
