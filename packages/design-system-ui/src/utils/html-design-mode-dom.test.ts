// @vitest-environment jsdom
import { describe, expect, test } from 'vitest';
import { serializeCanonicalHtmlFromWindow, stripHtmlRuntimeArtifacts } from './html-design-mode';

const options = {
  classes: ['artis-html-element-target-selected'],
  elementIds: [{ id: 'artis-html-target-annotations', tagName: 'div' }],
};

describe('HTML runtime DOM cleanup', () => {
  test('removes nested annotations without changing authored script or text', () => {
    const html = '<!doctype html><html><head><script>const html = \'<div id="artis-html-target-annotations">keep literal</div>\'</script></head><body><main class="page artis-html-element-target-selected">Content</main><div id="artis-html-target-annotations"><div><span>1</span></div><div><span>2</span></div></div></body></html>';
    const clean = stripHtmlRuntimeArtifacts(html, options);

    expect(clean).toContain('const html = \'<div id="artis-html-target-annotations">keep literal</div>\'');
    expect(clean).toContain('class="page"');
    expect(clean).not.toContain('<span>1</span>');
    expect(clean).not.toContain('<span>2</span>');
    expect(new DOMParser().parseFromString(clean, 'text/html').querySelector('#artis-html-target-annotations')).toBeNull();
  });

  test('serializes a clean copy while keeping the visible iframe annotations', () => {
    const iframe = document.createElement('iframe');

    document.body.append(iframe);
    const targetWindow = iframe.contentWindow!;

    targetWindow.document.body.innerHTML = '<main class="page artis-html-element-target-selected">Page</main><div id="artis-html-target-annotations"><div><span>1</span></div></div>';

    const clean = serializeCanonicalHtmlFromWindow(targetWindow, options);

    expect(clean).toContain('class="page"');
    expect(clean).not.toContain('<span>1</span>');
    expect(targetWindow.document.querySelector('#artis-html-target-annotations span')?.textContent).toBe('1');
    expect(targetWindow.document.querySelector('main')?.classList.contains('artis-html-element-target-selected')).toBe(true);
    iframe.remove();
  });
});
