/**
 * @internal
 * The logic viewport size used for capturing HTML cards.
 */
export type HTMLCaptureViewportSize = {
  width: number;
  height: number;
}

/**
 * @internal
 * HTML card captures the target and its temporary resources handle.
 */
export type HTMLCaptureTarget = {
  /** Release the temporary resources held by the specific captured path. */
  cleanup: () => void;
  target: HTMLElement;
}

const CAPTURE_TIMEOUT = 5000;

/**
 * Limit the width and height of the HTML card to at least 1 pixel.
 * @param logicalSize The card's own finite width and height.
 * @param _displayedBounds - Preserve compatibility with old calls and not participate in iframe layout.
 * @internal
 */
export function captureViewportSize (
  logicalSize: HTMLCaptureViewportSize,
  _displayedBounds?: Pick<DOMRectReadOnly, 'width' | 'height'>,
): HTMLCaptureViewportSize {
  return {
    width: Math.max(1, logicalSize.width),
    height: Math.max(1, logicalSize.height),
  };
}

/**
 * @internal
 * Load HTML into a temporary iframe and capture the document as the target.
 * @param ownerDocument Receive the document of the parent window hosting an iframe.
 * @param html Load the complete HTML.
 * @param logicalSize Capture the used unscaled logical viewport.
 * @returns Return `undefined` when the document is not accessible.
 */
export async function createHTMLCaptureReplica (
  ownerDocument: Document,
  html: string,
  logicalSize: HTMLCaptureViewportSize,
): Promise<HTMLCaptureTarget | undefined> {
  const size = captureViewportSize(logicalSize);
  const iframe = ownerDocument.createElement('iframe');

  Object.assign(iframe.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    width: `${size.width}px`,
    height: `${size.height}px`,
    border: '0',
    pointerEvents: 'none',
    opacity: '1',
    zIndex: '-1',
  });

  // Detached previews are static. Scripts in generated content must never
  // execute with the origin of the editor when reconstructing a missing card.
  iframe.setAttribute('sandbox', 'allow-same-origin');
  iframe.srcdoc = html;
  const loaded = waitForNextLoad(iframe);

  ownerDocument.body.appendChild(iframe);
  await withCaptureTimeout(loaded);

  const sourceDocument = iframe.contentDocument;

  if (sourceDocument?.documentElement == null || sourceDocument.body == null) {
    iframe.remove();

    return undefined;
  }

  const capture = await createHTMLCaptureTargetFromDocument(sourceDocument);

  if (!capture) {
    iframe.remove();

    return undefined;
  }

  return {
    target: capture.target,
    /** Destroy the temporary document and its loaded resources. */
    cleanup: () => {
      capture.cleanup();
      iframe.remove();
    },
  };
}

/**
 * @internal
 * Wait for the Document's resources and layout to stabilize, then capture the real Document's root node.
 * SnapDOM handles cloning, computed-style freezing, and live form/canvas state copying itself to avoid a second layout.
 * @param sourceDocument To capture the source document.
 * @returns Return `undefined` when the document is not accessible.
 */
export async function createHTMLCaptureTargetFromDocument (
  sourceDocument: Document,
): Promise<HTMLCaptureTarget | undefined> {
  if (sourceDocument.documentElement == null || sourceDocument.body == null || sourceDocument.defaultView == null) {
    return undefined;
  }
  await withCaptureTimeout(waitForCaptureReady(sourceDocument));

  return {
    target: sourceDocument.documentElement,
    /** The activity document is held by the caller, and this path does not create additional DOM. */
    cleanup: () => undefined,
  };
}

/**
 * Wait for fonts, images, and layout to stabilize.
 * @param document Wait for resources to be ready and layout to stabilize.
 */
async function waitForCaptureReady (document: Document): Promise<void> {
  await document.fonts?.ready;
  await Promise.all(Array.from(document.images).map(async image => {
    try {
      if (!image.complete) {
        await new Promise<void>(resolve => {
          image.addEventListener('load', () => {
            resolve();
          }, { once: true });
          image.addEventListener('error', () => {
            resolve();
          }, { once: true });
        });
      }
      await image.decode?.();
    } catch {
      // SnapDOM will continue to use its placeholder strategy after resources are ready.
    }
  }));
  await waitForStableLayout(document);
}

/**
 * Wait for the document size and stylesheet count to stabilize over three consecutive frames.
 * @param document Document to observe layout stability.
 */
async function waitForStableLayout (document: Document): Promise<void> {
  const view = document.defaultView;

  if (!view) {
    return;
  }
  const startedAt = performance.now();
  let previous = '';
  let stableFrames = 0;

  while (performance.now() - startedAt < CAPTURE_TIMEOUT && stableFrames < 3) {
    await new Promise<void>(resolve => view.requestAnimationFrame(() => {
      resolve();
    }));
    const current = [
      document.documentElement.scrollWidth,
      document.documentElement.scrollHeight,
      document.body?.scrollWidth ?? 0,
      document.body?.scrollHeight ?? 0,
      document.styleSheets.length,
      document.querySelectorAll('style').length,
    ].join(':');

    stableFrames = current === previous ? stableFrames + 1 : 0;
    previous = current;
  }
}

/**
 * Subscribe to the next load result of the iframe.
 * @param iframe Wait for the iframe to be subscribed to load its result.
 */
function waitForNextLoad (iframe: HTMLIFrameElement): Promise<void> {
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
 * Set a uniform upper limit for external resources and layout.
 * @param promise Limit the waiting time for asynchronous tasks.
 */
function withCaptureTimeout<T> (promise: Promise<T>): Promise<T | undefined> {
  return new Promise(resolve => {
    const timer = globalThis.setTimeout(() => {
      resolve(undefined);
    }, CAPTURE_TIMEOUT);

    promise.then(value => {
      globalThis.clearTimeout(timer);
      resolve(value);
    }, () => {
      globalThis.clearTimeout(timer);
      resolve(undefined);
    }).catch(() => {
      // Treat callback exceptions as timeouts to avoid hanging or unhandled rejections.
      globalThis.clearTimeout(timer);
      resolve(undefined);
    });
  });
}
