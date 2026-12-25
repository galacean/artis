export * from './html/document-transform.js';
export * from './html/path-utils.js';
export * from './html/mime-utils.js';
import { createDocumentFileUrlFactory, normalizeDocumentFiles, transformHTMLDocument } from './html/document-transform.js';
import type { DocumentView } from './types.js';
export function mountHTMLDocument(container: HTMLElement, view: Extract<DocumentView, {
  kind: 'html' | 'html-url';
}>): () => void {
  const frame = container.ownerDocument.createElement('iframe');

  frame.title = '文档内容';
  frame.setAttribute('sandbox', view.sandbox ?? 'allow-scripts');
  frame.style.cssText = 'width:100%;height:100%;border:0;display:block';
  frame.referrerPolicy = 'no-referrer';
  if (view.kind === 'html-url') {
    const url = new URL(view.url, container.ownerDocument.baseURI);

    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) { throw new Error('Invalid document preview URL.'); }
    frame.src = url.href;
  } else {
    const files = normalizeDocumentFiles(view.files);

    frame.srcdoc = transformHTMLDocument(view.entry, files.get(view.entry) ?? '', createDocumentFileUrlFactory(files));
  }
  container.append(frame);

  return () => frame.remove();
}
