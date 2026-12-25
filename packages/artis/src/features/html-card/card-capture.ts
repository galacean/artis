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
): Promise<string> {
  await withTimeout(waitForCardCaptureReady(root), CARD_RASTERIZE_READY_TIMEOUT);
  const capture = await createCardCaptureTarget(root, html, options);
  const captureStyle = options.captureStyle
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

  const flattenedTarget = createFlattenedExistingIframeTarget(root);

  return {
    target: flattenedTarget,
    /** Clean up the isolated copy created only for screenshot capture. */
    cleanup: () => {
      if (flattenedTarget !== root) {
        flattenedTarget.remove();
      }
    },
  };
}

/**
 * Clone the root node and replace the internal iframe with flat content.
 * @param root "Content root node"
 */
function createFlattenedExistingIframeTarget (root: HTMLElement): HTMLElement {
  const iframes = Array.from(root.querySelectorAll('iframe'));

  if (iframes.length === 0) {
    return root;
  }

  const clone = root.cloneNode(true) as HTMLElement;

  Object.assign(clone.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    pointerEvents: 'none',
    opacity: '1',
    zIndex: '-1',
  });

  const clonedIframes = Array.from(clone.querySelectorAll('iframe'));

  iframes.forEach((iframe, index) => {
    const clonedIframe = clonedIframes[index];
    const iframeContent = createFlattenedIframeContent(iframe);

    if (clonedIframe != null && iframeContent) {
      clonedIframe.replaceWith(iframeContent);
    }
  });
  root.ownerDocument.body.appendChild(clone);

  return clone;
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
 * Create a flat alternative to the iframe document construct.
 * @param iframe The iframe element.
 */
function createFlattenedIframeContent (iframe: HTMLIFrameElement): HTMLElement | undefined {
  const doc = iframe.contentDocument;

  if (!doc) {
    return undefined;
  }
  const replacement = document.createElement('div');
  const computedStyle = getComputedStyle(iframe);

  Object.assign(replacement.style, {
    width: computedStyle.width,
    height: computedStyle.height,
    display: computedStyle.display === 'none' ? 'block' : computedStyle.display,
    overflow: 'hidden',
    border: computedStyle.border,
    boxSizing: computedStyle.boxSizing,
    background: computedStyle.background,
  });
  Array.from(doc.head.children).forEach(child => replacement.appendChild(child.cloneNode(true)));
  Array.from(doc.body.children).forEach(child => replacement.appendChild(child.cloneNode(true)));

  return replacement;
}

/**
 * Wrap the Promise with a timeout to handle timeouts, and continue using the current loaded content after the timeout.
 * @param promise The original Promise.
 * @param timeout timeout milliseconds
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
