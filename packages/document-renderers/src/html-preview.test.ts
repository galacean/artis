// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildHTMLPreview } from './html-preview';
describe('static source preview', () => {
  it('rewrites package CSS/images, strips executable document code and maps the static element position', () => {
    const result = buildHTMLPreview('index.html', {
      'index.html': '<html><head><base href="https://bad.invalid"><link rel="stylesheet" href="style.css"><script>window.untrusted=1</script></head><body><h1 onclick="alert(1)">Title</h1><img src="hero.png"><iframe src="https://bad.invalid"></iframe></body></html>',
      'style.css': 'body{color:red}', 'hero.png': 'data:image/png;base64,AA==',
    }, 'http://127.0.0.1:4000', 'pick-token');

    expect(result).not.toContain('window.untrusted');
    expect(result).not.toContain('onclick');
    expect(result).not.toContain('<iframe');
    expect(result).not.toContain('<base');
    expect(result).toContain('data:text/css');
    expect(result).toContain('data:image/png;base64,AA==');
    expect(new DOMParser().parseFromString(result, 'text/html').querySelector('h1')?.getAttribute('data-artis-source-selector')).toBe('body:nth-of-type(1) > h1:nth-of-type(1)');
    expect(result).toContain('pick-token');
    expect(result).toContain('Content-Security-Policy');
  });
});
