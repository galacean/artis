import { describe, expect, test, vi } from 'vitest';

import { validateFontStylesheetUrls } from './stylesheet-validation';

describe('font stylesheet validation', () => {
  test('checks stylesheet responses and their font files', async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith('.woff2')) {
        return new Response('', { status: 200 });
      }

      return new Response('@font-face { font-family: \'Noto Sans SC\'; src: url(https://font.test/noto.woff2) format(\'woff2\'); }', { status: 200 });
    });

    const result = await validateFontStylesheetUrls(
      ['https://font.test/css?family=Noto+Sans+SC'],
      { fetch },
    );

    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test('reports invalid CSS instead of accepting a successful empty response', async () => {
    const result = await validateFontStylesheetUrls(
      ['https://font.test/empty'],
      { fetch: async () => new Response('', { status: 200 }) },
    );

    expect(result.valid).toBe(false);
    expect(result.errors[0]).toMatchObject({ code: 'INVALID_FONT_CSS' });
  });
});
