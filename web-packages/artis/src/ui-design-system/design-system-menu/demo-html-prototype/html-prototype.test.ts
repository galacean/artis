import { describe, expect, it } from 'vitest';
import { createHtmlStreamLoadingShellDocument } from '@galacean/design-system-ui';

import {
  createHtmlStreamLoadingPreviewDocument,
  createHtmlStreamPreviewDocument,
} from './html-prototype';

describe('shared HTML prototype documents', () => {
  it('reuses the public neutral loading shell', () => {
    const options = {
      logicalViewport: { height: 900, width: 1440 },
      pageId: 'shared-shell',
      pageTitle: 'Shared shell',
    };

    expect(createHtmlStreamLoadingPreviewDocument(options)).toBe(
      createHtmlStreamLoadingShellDocument({ ...options, lang: 'zh-CN', dir: 'ltr' }),
    );
  });

  it('creates one reusable patch runtime for loading and canonical HTML', () => {
    const loading = createHtmlStreamLoadingPreviewDocument({
      logicalViewport: { height: 900, width: 1440 },
      pageId: 'page-1',
      pageTitle: 'Page 1',
    });
    const preview = createHtmlStreamPreviewDocument(
      '<!doctype html><html><head><title>Final</title></head><body><main>Done</main></body></html>',
      {
        logicalViewport: { height: 900, width: 1440 },
        pageId: 'page-1',
        pageTitle: 'Page 1',
      },
    );

    expect(loading).toContain('id="hm-html-prototype-patch-runtime"');
    expect(preview).toContain('id="hm-html-prototype-patch-runtime"');
    expect(preview.match(/id="hm-html-prototype-patch-runtime"/g)).toHaveLength(1);
    expect(preview).toContain('<main>Done</main>');
  });

  it('uses an external runtime for stream loading documents when configured', () => {
    const loading = createHtmlStreamLoadingPreviewDocument({
      logicalViewport: { height: 900, width: 1440 },
      pageId: 'home',
      pageTitle: 'Home',
      runtimeScriptUrl: 'https://cdn.example.com/html-stream-runtime.js',
    });

    expect(loading).toContain('src="https://cdn.example.com/html-stream-runtime.js"');
    expect(loading).not.toContain('new MutationObserver');
  });
});
