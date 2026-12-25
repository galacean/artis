// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { mountDocumentView, documentPackageKey } from '@galacean/artis-app-client/renderer';
import type { DocumentContext } from '@galacean/artis-app-client/renderer';
import { htmlDocumentView } from './html';

it('loads the host HTTP document without prefetching or inlining package files', async () => {
  const readText = vi.fn();
  const context: DocumentContext = {
    document: { documentId: 'page', revision: 2, title: 'Page', contentHash: 'package', mediaType: 'text/html', entry: 'output/site/index.html', files: [] },
    signal: new AbortController().signal,
    resources: { url: () => '', readText, readBytes: vi.fn(), previewURL: async () => 'https://service.test/v1/document-previews/grant/hash/files/output/site/index.html' },
  };
  const view = await htmlDocumentView(context);
  const container = document.createElement('div');
  const remove = await mountDocumentView(container, view);

  expect(readText).not.toHaveBeenCalled();
  expect(container.querySelector('iframe')?.src).toContain('/files/output/site/index.html');
  expect(container.querySelector('iframe')?.hasAttribute('srcdoc')).toBe(false);
  expect(container.querySelector('iframe')?.getAttribute('sandbox')).not.toContain('allow-same-origin');
  remove();
  expect(container.childElementCount).toBe(0);
});

it('changes package identity when only a dependency changes', () => {
  const files = [{ path: 'index.html', size: 1, sha256: 'a' }, { path: 'style.css', size: 1, sha256: 'b' }];

  expect(documentPackageKey('index.html', files)).toBe(documentPackageKey('index.html', [...files].reverse()));
  expect(documentPackageKey('index.html', files)).not.toBe(documentPackageKey('index.html', [files[0], { ...files[1], sha256: 'c' }]));
});
