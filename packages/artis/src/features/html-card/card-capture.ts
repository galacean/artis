import { captureIframe } from './iframe-capture';
import { snapdom } from '@zumer/snapdom';
import type { CardHTML, CardHTMLContent } from '../../core';
import type { CardCaptureTarget, CardRasterizeOptions } from './types';
import { transformHTMLDocument, normalizeDocumentFiles, createDocumentFileUrlFactory } from './document-transform';
import { createHTMLCaptureReplica, createHTMLCaptureTargetFromDocument } from './html-capture-runtime';
import { withCardHTMLViewportStyle } from './html-viewport-style';
import { normalizePath } from './path-utils';

const CARD_RASTERIZE_READY_TIMEOUT = 3000;

/**
 * @internal
 * Wait for card resources to stabilize, create a sandbox to capture the target, and output PNG.
 * @param root The root node of the current card content.
 * @param html "Card HTML description"
 * @param options Rasterization dimensions and snapdom options
 */
export async function captureCardAsPng (
  root: HTMLElement,
  html: CardHTML | undefined,
  options: CardRasterizeOptions,
): Promise<string | undefined> {
  const frame = root.querySelector('iframe');

  // An unreadable document must cooperate. Never retry its HTML outside the
  // sandbox or substitute a different page for the user's live viewport.
  if (frame && !frame.contentDocument) { return captureIframe(frame, options); }
  if (!frame && options.captureMode === 'viewport' && html && html.content.kind !== 'dom') { return; }
  await withTimeout(waitForCardCaptureReady(root), CARD_RASTERIZE_READY_TIMEOUT);
  const capture = await createCardCaptureTarget(root, html, options);
  const captureStyle = options.captureStyle != null && options.captureStyle !== ''
    ? capture.target.ownerDocument.createElement('style')
    : undefined;

  if (captureStyle) {
    captureStyle.textContent = options.captureStyle ?? '';
    const container = capture.target === capture.target.ownerDocument.documentElement
      ? capture.target.ownerDocument.head
      : capture.target;

    container.appendChild(captureStyle);
  }
  try {
    const image = await snapdom.toPng(capture.target, {
      embedFonts: true,
      backgroundColor: 'transparent',
      dpr: options.pixelRatio ?? window.devicePixelRatio ?? 2,
      width: options.width,
      height: options.height,
      // Correct layout drift in the SnapDOM clone phase for iframe-based activities.
      reconcile: true,
      ...(options.captureMode === 'viewport' && capture.target === capture.target.ownerDocument.documentElement
        ? { clip: 'viewport' as const } : {}),
      ...options.snapdomOptions,
    });

    return image.src;
  } finally {
    captureStyle?.remove();
    capture.cleanup();
  }
}

/**
 * Wait for layout frame, font, image, and accessible iframe content to stabilize before taking the screenshot.
 * @param root The root node of the content to be screenshot.
 */
async function waitForCardCaptureReady (root: HTMLElement): Promise<void> {
  await nextAnimationFrame();
  await waitForDocumentFonts(root.ownerDocument);
  await Promise.all([waitForImages(root), waitForIframes(root)]);
  await nextAnimationFrame();
}

/** Return the next animation frame. */
function nextAnimationFrame (): Promise<void> {
  return new Promise(resolve => {
    requestAnimationFrame(() => {
      resolve();
    });
  });
}

/**
 * Wait for the document to load all fonts.
 * @param doc The documentation object.
 */
async function waitForDocumentFonts (doc: Document): Promise<void> {
  await doc.fonts?.ready;
}

/**
 * Wait for images that are not yet loaded or have failed to load.
 * @param root Root node
 */
async function waitForImages (root: ParentNode): Promise<void> {
  const images = Array.from(root.querySelectorAll('img')).filter(image => !image.complete);

  await Promise.all(images.map(image => new Promise<void>(resolve => {
    image.addEventListener('load', () => {
      resolve();
    }, { once: true });
    image.addEventListener('error', () => {
      resolve();
    }, { once: true });
  })));
}

/**
 * Wait for all iframes to load and for their internal fonts and images to be loaded.
 * @param root Root node
 */
async function waitForIframes (root: ParentNode): Promise<void> {
  const iframes = Array.from(root.querySelectorAll('iframe'));

  await Promise.all(iframes.map(async iframe => {
    await waitForIframeLoad(iframe);
    const doc = iframe.contentDocument;

    if (doc) {
      await waitForDocumentFonts(doc);
      await waitForImages(doc);
    }
  }));
}

/**
 * Wait for the iframe to load completely; return immediately upon readiness or unavailability.
 * @param iframe The iframe element.
 */
function waitForIframeLoad (iframe: HTMLIFrameElement): Promise<void> | undefined {
  try {
    if (iframe.contentDocument?.readyState === 'complete') {
      return undefined;
    }
  } catch {
    return undefined;
  }

  return new Promise(resolve => {
    iframe.addEventListener('load', () => {
      resolve();
    }, { once: true });
    iframe.addEventListener('error', () => {
      resolve();
    }, { once: true });
  });
}

/**
 * Construct a target for screenshot isolation.
 * @param root The current content root node.
 * @param html "Card HTML description"
 * @param logicalSize Calculate the dimensions of the target image.
 */
async function createCardCaptureTarget (
  root: HTMLElement,
  html: CardHTML | undefined,
  logicalSize: { width: number; height: number },
): Promise<CardCaptureTarget> {
  const liveDocument = root.querySelector('iframe')?.contentDocument;

  if (liveDocument) {
    const liveReplica = await createHTMLCaptureTargetFromDocument(liveDocument);

    if (liveReplica) {
      return liveReplica;
    }
  }

  const previewHTML = createCardPreviewHTML(html?.content);

  if (previewHTML != null && previewHTML !== '') {
    const preview = await createHTMLCaptureReplica(root.ownerDocument, previewHTML, logicalSize);

    if (preview) {
      return preview;
    }
  }

  return { target: root, cleanup: () => undefined };
}

/**
 * Generate HTML preview for an iframe that contains the card content.
 * @param content Content of the card HTML element.
 */
function createCardPreviewHTML (content?: CardHTMLContent): string | undefined {
  if (!content) {
    return undefined;
  }
  if (content.kind === 'inline') {
    return withCardHTMLViewportStyle(content.html);
  }
  if (content.kind === 'document') {
    const files = normalizeDocumentFiles(content.files);
    const entry = normalizePath(content.entry);
    const createFileUrl = createDocumentFileUrlFactory(files);
    const entryHtml = files.get(entry) ?? '';

    return withCardHTMLViewportStyle(transformHTMLDocument(entry, entryHtml, createFileUrl));
  }

  return undefined;
}

/**
 * Continue with the loaded content when the timeout expires.
 * @param promise Operation to wait for.
 * @param timeout Timeout in milliseconds.
 */
function withTimeout<T> (promise: Promise<T>, timeout: number): Promise<T | undefined> {
  return new Promise(resolve => {
    const timer = window.setTimeout(() => {
      resolve(undefined);
    }, timeout);

    promise.then(
      value => {
        window.clearTimeout(timer);
        resolve(value);
      },
      () => {
        window.clearTimeout(timer);
        resolve(undefined);
      },
    ).catch(() => {
      // Treat callback exceptions as timeouts to avoid hanging or unhandled rejections.
      window.clearTimeout(timer);
      resolve(undefined);
    });
  });
}
