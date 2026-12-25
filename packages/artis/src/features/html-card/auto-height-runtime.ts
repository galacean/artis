import type { CardHTMLRenderCleanup } from '../../core';
import { serializeInlineScriptJson } from './inline-script-json';

/**
 * @internal
 * The iframe sends an automatic height message to the host.
 */
export type CardHTMLAutoHeightMessage = {
  source: 'artis-card-html-auto-height';
  id: string;
  height: number;
  measuredWidth: number;
  contentRevision: number;
  requestId?: number;
}

/**
 * @internal
 * Host request to re-measure the natural height of the iframe.
 */
export type CardHTMLAutoHeightRequest = {
  source: 'artis-card-html-auto-height-request';
  id: string;
  requestId: number;
  expectedWidth: number;
}

/**
 * @internal
 * Auto-height measurement result with message routing fields omitted.
 */
export type CardHTMLAutoHeightMeasurement = Omit<CardHTMLAutoHeightMessage, 'source' | 'id'>

/**
 * @internal
 * Configuration for the internal callback of the automatic height message listener.
 */
export type CardHTMLAutoHeightOptions = {
  autoHeightId?: string;
  /**
   * Receive the natural height measurement reported from an iframe.
   * @param measurement Height, width, and content version.
   */
  onAutoHeight?: (measurement: CardHTMLAutoHeightMeasurement) => void;
  /**
   * Stage changes during streaming content processing.
   * @param phase Current run phase
   */
  onStreamRuntimePhase?: (phase: CardHTMLStreamRuntimePhase) => void;
  streamRuntimeId?: string;
}

/**
 * @internal
 * The internal phase of a card stream running on HTML.
 */
export type CardHTMLStreamRuntimePhase =
  | 'parsing'
  | 'draining'
  | 'complete'
  | 'finalizing'
  | 'disposed'
  | 'error'

/**
 * @internal
 * Listen for messages related to the auto-height and streaming state of the specified card iframe.
 * @param iframe Card content iframe
 * @param options Automatic height listening configuration
 * @returns Cleanup function to remove the message listener.
 */
export function createAutoHeightMessageListener (
  iframe: HTMLIFrameElement,
  options?: CardHTMLAutoHeightOptions,
): CardHTMLRenderCleanup {
  if (options?.autoHeightId == null || options.autoHeightId === '' || !options.onAutoHeight) {
    return () => {
      // Ignore
    };
  }

  /**
   * Filter messages from the current iframe and forward valid height or stage.
   * @param event The window message event.
   */
  const handleMessage = (event: MessageEvent<unknown>) => {
    if (event.source !== iframe.contentWindow) {
      return;
    }

    if (isCardHTMLAutoHeightMessage(event.data, options.autoHeightId!)) {
      const { height, measuredWidth, contentRevision, requestId } = event.data;

      options.onAutoHeight?.({ height, measuredWidth, contentRevision, requestId });

      return;
    }

    const phase = options.streamRuntimeId != null && options.streamRuntimeId !== ''
      ? getCardHTMLStreamRuntimePhase(event.data, options.streamRuntimeId)
      : undefined;

    if (phase) {
      options.onStreamRuntimePhase?.(phase);
    }
  };

  window.addEventListener('message', handleMessage);

  return () => {
    window.removeEventListener('message', handleMessage);
  };
}

/**
 * Parse the streaming stage of a specific instance from runtime messages.
 * @param data Message data to validate
 * @param expectedRuntimeId Expected runtime instance ID
 * @returns Valid phase, or undefined when the message does not match.
 * @internal
 */
export function getCardHTMLStreamRuntimePhase (
  data: unknown,
  expectedRuntimeId: string,
): CardHTMLStreamRuntimePhase | undefined {
  if (typeof data !== 'object' || data === null) {
    return undefined;
  }

  const message = data as Record<string, unknown>;

  if (message.source !== 'artis-card-html-stream-runtime' ||
      message.type !== 'huamei:html-stream-runtime-status' ||
      typeof message.payload !== 'object' || message.payload === null) {
    return undefined;
  }

  const payload = message.payload as Record<string, unknown>;

  if (payload.runtimeId !== expectedRuntimeId) {
    return undefined;
  }
  const phase = payload.phase;

  return ['parsing', 'draining', 'complete', 'finalizing', 'disposed', 'error'].includes(String(phase))
    ? phase as CardHTMLStreamRuntimePhase
    : undefined;
}

/**
 * Check if the message is valid for an automatic height report on a specified card.
 * @param data The validated message data
 * @param id Expected card ID
 * @returns Data matches the Auto Height Message protocol.
 * @internal
 */
export function isCardHTMLAutoHeightMessage (data: unknown, id: string): data is CardHTMLAutoHeightMessage {
  if (typeof data !== 'object' || data === null) {
    return false;
  }

  const message = data as Record<string, unknown>;

  return message.source === 'artis-card-html-auto-height' &&
    message.id === id &&
    typeof message.height === 'number' && Number.isFinite(message.height) &&
    typeof message.measuredWidth === 'number' && Number.isFinite(message.measuredWidth) &&
    typeof message.contentRevision === 'number' && Number.isInteger(message.contentRevision) && message.contentRevision >= 0 &&
    (message.requestId === undefined ||
      (typeof message.requestId === 'number' && Number.isInteger(message.requestId) && message.requestId > 0));
}

/**
 * @internal
 * Request the card iframe to re-report its natural height for the current width.
 * @param iframe Card content iframe
 * @param id Card ID
 * @param request Request number and expected width
 */
export function requestCardHTMLAutoHeight (
  iframe: HTMLIFrameElement,
  id: string,
  request: Pick<CardHTMLAutoHeightRequest, 'requestId' | 'expectedWidth'>,
): void {
  iframe.contentWindow?.postMessage({
    source: 'artis-card-html-auto-height-request',
    id,
    ...request,
  } satisfies CardHTMLAutoHeightRequest, '*');
}

/**
 * @internal
 * Inject the height measurement bridge code into the card HTML.
 * @param html Original card HTML
 * @param id Auto-height card ID
 * @returns HTML with the bridge code injected, or the original HTML when no ID is provided.
 */
export function withCardHTMLAutoHeightBridge (html: string, id?: string): string {
  if (id == null || id === '') {
    return html;
  }

  const style = '<style data-artis-card-html-auto-height-style>html,body{overflow:hidden!important;scrollbar-width:none;}html::-webkit-scrollbar,body::-webkit-scrollbar{display:none;}</style>';
  const script = `
<script data-artis-card-html-auto-height>
(() => {
  const id = ${serializeInlineScriptJson(id)};
  let frame = 0;
  let contentRevision = 0;
  let pendingRequest;
  const getNodeHeight = (node) => {
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (window.getComputedStyle(node).position === 'fixed') {
        return 0;
      }
      const rect = node.getBoundingClientRect();
      return rect.bottom + window.scrollY;
    }
    if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = Array.from(range.getClientRects());
      range.detach();
      return rects.reduce((height, rect) => Math.max(height, rect.bottom + window.scrollY), 0);
    }

    return 0;
  };
  const getContentHeight = (element) => {
    if (!element) return 0;
    return Array.from(element.childNodes).reduce((height, child) => {
      return Math.max(height, getNodeHeight(child));
    }, 0);
  };
  const getHeight = () => {
    const body = document.body;
    const root = document.documentElement;
    const contentHeight = getContentHeight(body);
    const scrollHeight = Math.max(root.scrollHeight, body ? body.scrollHeight : 0);
    return Math.ceil(contentHeight > 0 ? contentHeight : scrollHeight);
  };
  const postHeight = () => {
    frame = 0;
    const request = pendingRequest;
    pendingRequest = undefined;
    const root = document.documentElement;
    const measuredWidth = root ? root.getBoundingClientRect().width : window.innerWidth;
    window.parent.postMessage({
      source: 'artis-card-html-auto-height',
      id,
      height: getHeight(),
      measuredWidth,
      contentRevision,
      ...(request ? { requestId: request.requestId } : {}),
    }, '*');
  };
  const schedule = (request) => {
    if (request && Number.isInteger(request.requestId) && request.requestId > 0 && Number.isFinite(request.expectedWidth) && request.expectedWidth > 0) {
      pendingRequest = request;
    }
    if (frame) return;
    frame = requestAnimationFrame(postHeight);
  };
  window.addEventListener('message', (event) => {
    const message = event.data;
    if (!message || message.source !== 'artis-card-html-auto-height-request' || message.id !== id) {
      return;
    }
    if (!Number.isInteger(message.requestId) || message.requestId <= 0 || !Number.isFinite(message.expectedWidth) || message.expectedWidth <= 0) {
      return;
    }

    pendingRequest = { requestId: message.requestId, expectedWidth: message.expectedWidth };
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    // The host synchronizes iframe width before sending a request; force layout and reply directly for explicit requests.
    postHeight();
  });
  window.addEventListener('load', schedule);
  window.addEventListener('resize', schedule);
  new ResizeObserver(schedule).observe(document.documentElement);
  if (document.body) {
    new ResizeObserver(schedule).observe(document.body);
    new MutationObserver(() => {
      contentRevision += 1;
      schedule();
    }).observe(document.body, {
      attributes: true,
      childList: true,
      subtree: true,
      characterData: true,
    });
  }
  schedule();
})();
</script>`;
  const runtime = `${style}${script}`;

  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${runtime}</body>`);
  }

  return `${html}${runtime}`;
}
