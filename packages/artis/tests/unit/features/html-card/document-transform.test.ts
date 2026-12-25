import { describe, expect, it, vi } from 'vitest';
import { transformHTMLDocument } from '../../../../src/features/html-card/document-transform';

describe('HTML document resource attributes', () => {
  it.each([
    '<img src = "asset.png">',
    '<img SRC="asset.png">',
    '<link HREF \n = \'asset.png\'>',
    '<img src=asset.png>',
  ])('rewrites valid HTML resource syntax: %s', source => {
    const createFileUrl = vi.fn(() => 'data:image/png;base64,eA==');
    const result = transformHTMLDocument('index.html', source, createFileUrl);

    expect(result).toContain('data:image/png;base64,eA==');
    expect(result).not.toContain('asset.png');
    expect(createFileUrl).toHaveBeenCalledExactlyOnceWith('asset.png', 'index.html');
  });

  it('preserves comments, raw text, unrelated attributes and script strings', () => {
    const source = `<!-- <img src="comment.png"> -->
<script>const template = '<img src="script.png">';</script>
<textarea><img src="text.png"></textarea>
<img data-src="lazy.png" title='src="quoted.png"' alt="a > b" src="real.png">`;
    const createFileUrl = vi.fn(() => 'data:image/png;base64,eA==');
    const result = transformHTMLDocument('index.html', source, createFileUrl);

    expect(createFileUrl).toHaveBeenCalledExactlyOnceWith('real.png', 'index.html');
    expect(result).toContain('src="script.png"');
    expect(result).toContain('data-src="lazy.png"');
    expect(result).toContain('title=\'src="quoted.png"\'');
    expect(result).toContain('<textarea><img src="text.png"></textarea>');
  });

  it('continues rewriting inline CSS and module imports while preserving external URLs and anchors', () => {
    const source = '<STYLE>.a{background:url("a.png")}</STYLE><SCRIPT>import "./a.js";</SCRIPT><a HREF = "#section">x</a><img SRC="https://example.com/a.png">';
    const result = transformHTMLDocument('index.html', source, url => `data:${url}`);

    expect(result).toContain('url("data:a.png")');
    expect(result).toContain('import "data:./a.js"');
    expect(result).toContain('HREF = "#section"');
    expect(result).toContain('SRC="https://example.com/a.png"');
  });

  it('decodes input entities once and encodes the rewritten URL once', () => {
    const createFileUrl = vi.fn((url: string) => `data:${url}`);
    const result = transformHTMLDocument('index.html', '<img src="asset.svg#a&amp;b">', createFileUrl);

    expect(createFileUrl).toHaveBeenCalledExactlyOnceWith('asset.svg#a&b', 'index.html');
    expect(result).toContain('src="data:asset.svg#a&amp;b"');
  });
});
