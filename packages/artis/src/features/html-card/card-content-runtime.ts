import type { CardHTMLContent, CardHTMLRenderCleanup } from '../../core';
import { renderDocumentContent, renderDOMContentInIframe } from './document-runtime';
import type { CardContentRuntimeOptions } from './types';

/**
 * @internal
 * Distribute card content to inline, DOM, or Document Ready, and return a cleanup function.
 * @param overlay Content container
 * @param content "Card content description"
 * @param options Run callback when height is automatically adjusted.
 */
export function renderCardContent (
  overlay: HTMLElement,
  content: CardHTMLContent,
  options?: CardContentRuntimeOptions,
): CardHTMLRenderCleanup | undefined {
  switch (content.kind) {
    case 'inline':
      if (options?.autoHeight === true) {
        options.onAutoHeightMode('message');
      }

      return chainCleanups(
        () => content.cleanup?.(overlay),
        renderDocumentContent(overlay, {
          kind: 'document',
          entry: 'index.html',
          files: { 'index.html': content.html },
          allowAnchorNavigation: content.allowAnchorNavigation,
          sandbox: content.sandbox,
        }, createDocumentRuntimeOptions(options)),
      );
    case 'dom':
      if (options?.autoHeight === true) {
        options.onAutoHeightMode('measure');
      }
      if (content.target === 'iframe') {
        return renderDOMContentInIframe(overlay, content.render, content.cleanup);
      }
      content.render(overlay);

      return content.cleanup ? () => content.cleanup?.(overlay) : undefined;
    case 'document':
      if (options?.autoHeight === true) {
        options.onAutoHeightMode('message');
      }

      return chainCleanups(
        () => content.cleanup?.(overlay),
        renderDocumentContent(overlay, content, createDocumentRuntimeOptions(options)),
      );
  }
}

/**
 * Generate a callback to compute the height of the documentation at runtime.
 * @param options "Option to make card height auto-run when scrolling."
 */
function createDocumentRuntimeOptions (options?: CardContentRuntimeOptions) {
  return {
    autoHeightId: options?.autoHeight === true ? options.id : undefined,
    onAutoHeight: options?.autoHeight === true ? options.onAutoHeight : undefined,
    onStreamRuntimePhase: options?.autoHeight === true ? options.onStreamRuntimePhase : undefined,
  };
}

/**
 * Combine the effective cleanup function into a single call entry point.
 * @param cleanups The function for combining is pending.
 */
function chainCleanups (...cleanups: (CardHTMLRenderCleanup | undefined)[]): CardHTMLRenderCleanup | undefined {
  const validCleanups = cleanups.filter((cleanup): cleanup is CardHTMLRenderCleanup => typeof cleanup === 'function');

  if (validCleanups.length === 0) {
    return undefined;
  }

  return () => {
    validCleanups.forEach(cleanup => {
      cleanup();
    });
  };
}
