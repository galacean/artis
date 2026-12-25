import { describe, expect, it } from 'vitest';

import {
  prepareHtmlArtifactPreview,
  resolveHtmlArtifactContent,
  withHtmlPreviewBase,
  withHtmlPreviewViewportStyle,
} from './html-artifact';

describe('design-system-ui html artifact utilities', () => {
  it('resolves htmlContent from artifact JSON payloads', () => {
    expect(resolveHtmlArtifactContent(JSON.stringify({
      htmlContent: '<main>hello</main>',
    }))).toBe('<main>hello</main>');
  });

  it('keeps non-artifact content unchanged', () => {
    expect(resolveHtmlArtifactContent('<!doctype html><html></html>')).toBe('<!doctype html><html></html>');
    expect(resolveHtmlArtifactContent(JSON.stringify({ content: '<main />' }))).toBe(JSON.stringify({ content: '<main />' }));
  });

  it('injects a base tag into preview html for relative resources', () => {
    const html = withHtmlPreviewBase(
      '<!doctype html><html><head><title>x</title></head><body><img src="./a.png"></body></html>',
      'https://example.com/design/index.html?x=1&y=2',
    );

    expect(html).toContain('<base data-artis-html-preview-base href="https://example.com/design/index.html?x=1&amp;y=2" />');
    expect(html.indexOf('<base')).toBeLessThan(html.indexOf('<title>x</title>'));
  });

  it('adds viewport defaults only once', () => {
    const once = withHtmlPreviewViewportStyle('<html><head></head><body></body></html>');
    const twice = withHtmlPreviewViewportStyle(once);

    expect(once).toContain('data-artis-ds-ui-html-preview-viewport');
    expect(twice).toBe(once);
  });

  it('prepares artifact JSON as iframe preview html', () => {
    const html = prepareHtmlArtifactPreview(
      JSON.stringify({ htmlContent: '<html><head></head><body><script src="./main.js"></script></body></html>' }),
      'https://example.com/app/index.html',
    );

    expect(html).toContain('data-artis-ds-ui-html-preview-viewport');
    expect(html).toContain('<base data-artis-html-preview-base href="https://example.com/app/index.html" />');
    expect(html).toContain('<script src="./main.js"></script>');
  });
});
