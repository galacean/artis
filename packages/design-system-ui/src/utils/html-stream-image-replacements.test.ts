import { describe, expect, it } from 'vitest';

import {
  HTML_STREAM_IMAGE_KEY_ATTRIBUTES,
  applyHtmlStreamImageReplacementsToHtml,
  applyHtmlStreamImageReplacementsToHtmlString,
} from './html-stream-image-replacements';

describe('applyHtmlStreamImageReplacementsToHtml', () => {
  it('uses the single canonical picture-key attribute', () => {
    expect(HTML_STREAM_IMAGE_KEY_ATTRIBUTES).toEqual(['data-hm-html-picture-key']);
  });

  it('applies media replacements when DOMParser is unavailable', () => {
    const html = '<img src="placeholder.png" data-hm-html-picture-key="hero">';

    expect(applyHtmlStreamImageReplacementsToHtmlString(html, {
      hero: 'https://example.com/final.png',
    })).toBe(
      '<img src="https://example.com/final.png" data-hm-html-picture-key="hero" srcset="https://example.com/final.png" data-hm-image-resolved="true">',
    );
  });

  it('removes picture templates when replacements are empty', () => {
    const html = '<!doctype html><html><body><template data-hm-html-pictures><img data-hm-html-picture-key="hero" src="loading://hero"></template><main>Page</main></body></html>';

    const resolved = applyHtmlStreamImageReplacementsToHtml(html, {});

    expect(resolved).not.toContain('data-hm-html-pictures');
    expect(resolved).toContain('<main>Page</main>');
  });

  it('removes picture templates when replacements do not match placed media', () => {
    const html = '<!doctype html><html><body><template data-hm-html-pictures><img data-hm-html-picture-key="hero" src="loading://hero"></template><main>Page</main></body></html>';

    const resolved = applyHtmlStreamImageReplacementsToHtml(html, {
      unused: 'https://example.com/unused.png',
    });

    expect(resolved).not.toContain('data-hm-html-pictures');
    expect(resolved).toContain('<main>Page</main>');
  });
});
