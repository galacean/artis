import { describe, expect, it } from 'vitest';

import { createHtmlStreamLoadingShellDocument } from './html-stream-loading-shell';

describe('createHtmlStreamLoadingShellDocument', () => {
  it('keeps the shared stream runtime contract used by consumers', () => {
    const html = createHtmlStreamLoadingShellDocument({
    lang: 'zh-CN',
    dir: 'ltr',
      logicalViewport: { height: 844, width: 390 },
      minPatchRevealMs: 720,
      pageId: 'home',
      pageTitle: '首页',
      patchEventName: 'custom:patch',
      patchMessageSource: 'custom-source',
      runtimeScriptUrl: 'https://example.com/html-stream-runtime.js',
    });

    expect(html).toContain('id="hm-html-prototype-patch-runtime"');
    expect(html).toContain('custom:patch');
    expect(html).toContain('custom-source');
    expect(html).toContain('https://example.com/html-stream-runtime.js');
    expect(html).toContain('"logicalViewport":{"height":844,"width":390}');
    expect(html).toContain('720');
    expect(html).toContain('data-page-id="home"');
    expect(html).toContain('data-loading-layout="full-card"');
    expect(html).not.toContain('.hm-page::before');
    expect(html).not.toContain('rgba(93,106,132,.1)');
  });

  it('escapes user-controlled title and page identifiers', () => {
    const html = createHtmlStreamLoadingShellDocument({
    lang: 'zh-CN',
    dir: 'ltr',
      logicalViewport: { height: 800, width: 1440 },
      pageId: 'page" onmouseover="alert(1)',
      pageTitle: '</title><script>alert(1)</script>',
    });

    expect(html).toContain(
      '<title>&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;</title>',
    );
    expect(html).toContain(
      'data-page-id="page&quot; onmouseover=&quot;alert(1)"',
    );
    expect(html).not.toContain('</title><script>');
  });
});
