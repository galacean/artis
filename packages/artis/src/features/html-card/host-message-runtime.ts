import type { CardHTMLRenderCleanup, CardHTMLDocumentContent, CardHTMLDocumentMessage } from '../../core';

/**
 * @internal
 * Create a host listener for iframe HTML document messages, returning a cleanup function to unload the listener.
 * Bind only when content enables host messaging and an onMessage callback exists; otherwise return a no-op function.
 * @param iframe The iframe element containing the HTML document for the card, used to validate the source of the message.
 * @param content Provide HTML documentation for the card, including whether host messages are enabled and message callbacks.
 * @returns Unregister the cleanup function.
 */
export function createHostMessageListener (iframe: HTMLIFrameElement, content: CardHTMLDocumentContent): CardHTMLRenderCleanup {
  if (content.allowHostMessaging !== true || !content.onMessage) {
    return () => {
      // No registration of message listeners, the cleanup function is an idempotent noop.
    };
  }

  /**
   * Forward only protocol-compliant card messages from the target iframe, isolating other windows on the same page.
   * @param event Untrusted window message event
   */
  const handleMessage = (event: MessageEvent<unknown>) => {
    if (event.source !== iframe.contentWindow || !isCardHTMLDocumentMessage(event.data)) {
      return;
    }

    content.onMessage?.(event.data);
  };

  window.addEventListener('message', handleMessage);

  return () => {
    window.removeEventListener('message', handleMessage);
  };
}

/**
 * Check if the unknown data conforms to the HTML documentation message structure, where the source is 'artis-card-html' and the type is a string.
 * @param data The validated message data.
 * @returns The function returns true if the message structure matches the type, narrowing the type as a type guard.
 */
export function isCardHTMLDocumentMessage (data: unknown): data is CardHTMLDocumentMessage {
  if (typeof data !== 'object' || data === null) {
    return false;
  }

  const message = data as Record<string, unknown>;

  return message.source === 'artis-card-html' && typeof message.type === 'string';
}
