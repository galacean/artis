import { serializeInlineScriptJson } from './inline-script-json';

let runtimeSequence = 0;

/**
 * Generate a unique ID for each card document to isolate concurrent iframe runtime messages.
 * @param cardId optional prefix for read card IDs
 * @returns Monotonically ordered runtime ID
 */
export function createCardHTMLRuntimeId (cardId?: string): string {
  runtimeSequence += 1;
  const prefix = cardId != null && cardId !== '' ? cardId : 'card';

  return `${prefix}:${runtimeSequence}`;
}

/**
 * @internal
 * Inject the serialized runtime ID into the document's head, making it available to scripts within an iframe for message attribution.
 * @param html HTML document or fragment
 * @param runtimeId The unique runtime ID of the current rendering instance.
 * @returns Inject the context script and complete the necessary documentation structure of the HTML.
 */
export function withCardHTMLRuntimeContext (html: string, runtimeId: string): string {
  const script = `<script data-artis-card-html-runtime-context>
window.__ARTIS_CARD_HTML_RUNTIME_ID__=${serializeInlineScriptJson(runtimeId)};
window.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    window.parent.postMessage({ source: 'artis-card-html-interaction', type: 'escape' }, '*');
  }
}, true);
</script>`;

  if (/<head(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<head(\s[^>]*)?>/i, match => `${match}${script}`);
  }
  if (/<html(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<html(\s[^>]*)?>/i, match => `${match}<head>${script}</head>`);
  }

  return `<!doctype html><html><head>${script}</head><body>${html}</body></html>`;
}
