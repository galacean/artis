import { withCardHTMLAutoHeightBridge, createAutoHeightMessageListener } from './auto-height-runtime';
import type { CardHTMLAutoHeightOptions } from './auto-height-runtime';
import { transformHTMLDocument, normalizeDocumentFiles, createDocumentFileUrlFactory } from './document-transform';
import { createHostMessageListener } from './host-message-runtime';
import { normalizePath } from './path-utils';
import { withCardHTMLViewportStyle } from './html-viewport-style';
import type { CardHTMLDOMRenderer, CardHTMLRenderCleanup, CardHTMLContentCleanup, CardHTMLDocumentContent } from '../../core';
import { createCardHTMLRuntimeId, withCardHTMLRuntimeContext } from './runtime-context';
import { withCardHTMLAnchorNavigationGuard } from './anchor-navigation-runtime';
import { mountCaptureBridge } from './iframe-capture';

/**
 * @internal
 * Render document-based card content to an iframe, bridging messages and auto-sizing.
 * @param overlay Content container
 * @param content "Display the content of a document card."
 * @param options Automatic height-related parameters
 * @returns Clear the iframe and its associated cleanup function.
 */
export function renderDocumentContent (
  overlay: HTMLElement,
  content: CardHTMLDocumentContent,
  options?: CardHTMLAutoHeightOptions,
): CardHTMLRenderCleanup {
  // 1. Create an isolated browsing context and bind message listeners to only accept messages from the iframe source before navigation.
  const iframe = document.createElement('iframe');
  const files = normalizeDocumentFiles(content.files);
  const entry = normalizePath(content.entry);
  const createFileUrl = createDocumentFileUrlFactory(files);
  const streamRuntimeId = createCardHTMLRuntimeId(options?.autoHeightId);
  const messageCleanup = createHostMessageListener(iframe, content);
  const autoHeightMessageCleanup = createAutoHeightMessageListener(iframe, {
    ...options,
    streamRuntimeId,
  });

  // 2. Fixed iframe viewport with content policy sandbox restrictions.
  iframe.style.width = '100%';
  iframe.style.height = '100%';
  iframe.style.border = '0';
  iframe.style.display = 'block';

  if (content.sandbox === true || content.sandbox === undefined) {
    iframe.setAttribute('sandbox', 'allow-scripts');
  } else if (typeof content.sandbox === 'string') {
    iframe.setAttribute('sandbox', content.sandbox);
  }

  // 3. Assemble the entry documents by assembling them in the order of runtime context, navigation guards, and automatic height, then resolve the virtual file dependencies.
  const entryHtml = files.get(entry) ?? '';
  const source = withCardHTMLViewportStyle(transformHTMLDocument(entry, entryHtml, createFileUrl));
  const sandbox = iframe.getAttribute('sandbox')?.split(/\s+/);
  const scriptsDisabled = sandbox !== undefined && !sandbox.includes('allow-scripts');
  const html = scriptsDisabled ? source : withCardHTMLAutoHeightBridge(
    withCardHTMLAnchorNavigationGuard(
      withCardHTMLRuntimeContext(source, streamRuntimeId),
      content.allowAnchorNavigation,
    ),
    options?.autoHeightId,
  );
  const cleanupCapture = sandbox && !scriptsDisabled && !sandbox.includes('allow-same-origin')
    ? mountCaptureBridge(iframe, html)
    : undefined;

  if (!cleanupCapture) { iframe.srcdoc = html; }
  // 4. Wait for the document to be ready before mounting; unmount by unbinding the iframe before removing the Window listener.
  overlay.appendChild(iframe);

  return () => {
    messageCleanup();
    autoHeightMessageCleanup();
    cleanupCapture?.();
    iframe.remove();
  };
}

/**
 * @internal
 * Render DOM-based card content within an iframe, re-mounting and cleaning up the previous one on load.
 * @param overlay Content container
 * @param render Render function for DOM manipulation
 * @param cleanup optional DOM cleanup function
 * @returns Remove the iframe and related listeners.
 */
export function renderDOMContentInIframe (overlay: HTMLElement, render: CardHTMLDOMRenderer, cleanup?: CardHTMLContentCleanup): CardHTMLRenderCleanup {
  // 1. Create an independent document container and use `disposed` to prevent delayed `load` callbacks.
  const iframe = document.createElement('iframe');
  let mount: HTMLElement | undefined;
  let disposed = false;

  iframe.style.width = '100%';
  iframe.style.height = '100%';
  iframe.style.border = '0';
  iframe.style.display = 'block';
  /** Clean up old mount points on each iframe load and recreate nodes in the new Realm. */
  const handleLoad = () => {
    if (disposed) {
      return;
    }

    // 2. Clear the mount result of the previous document when navigating within the same iframe.
    if (mount) {
      cleanup?.(mount);
      mount = undefined;
    }

    const doc = iframe.contentDocument;

    if (!doc?.body) {
      return;
    }

    // 3. Create the mount point with the iframe Document to avoid mixing cross-document nodes and constructors.
    mount = doc.createElement('div');
    mount.style.width = '100%';
    mount.style.height = '100%';
    doc.body.appendChild(mount);

    render(mount);
  };

  // 4. Register load before mounting and writing srcdoc so synchronous/fast navigation cannot be missed.
  iframe.addEventListener('load', handleLoad);
  overlay.appendChild(iframe);
  iframe.srcdoc = withCardHTMLRuntimeContext(withCardHTMLViewportStyle(''), createCardHTMLRuntimeId());

  return () => {
    // 5. First, block the delayed callback and unbind the listener. Then, clean up the content and browsing context.
    disposed = true;
    iframe.removeEventListener('load', handleLoad);
    if (mount) {
      cleanup?.(mount);
      mount = undefined;
    }
    iframe.remove();
  };
}
