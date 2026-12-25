import type { CardHTML } from '@galacean/artis';
import type { UIDraftPreviewResponse } from '../protocol.js';

// Runs inside the opaque-origin preview. Never grant same-origin access to generated HTML.
// HTML may end mid-tag. Parse into an inert template and keep already displayed nodes in place.
const receiver = `
(() => {
  const key = document.currentScript.dataset.stream;
  const page = document.getElementById('hm-page');
  const channel = new MessageChannel();
  let revision = -1, source = '';
  const sync = (live, next) => {
    const children = Array.from(next.childNodes);
    for (const [i, node] of children.entries()) {
      const current = live.childNodes[i];
      if (!current) { live.appendChild(node); continue; }
      if (current.isEqualNode(node)) continue;
      if (current.nodeName !== node.nodeName) { current.replaceWith(node); continue; }
      if (node.nodeType !== 1) { current.nodeValue = node.nodeValue; continue; }
      for (const attr of Array.from(node.attributes)) {
        if (current.getAttribute(attr.name) !== attr.value) current.setAttribute(attr.name, attr.value);
      }
      sync(current, node);
    }
    while (live.childNodes.length > children.length) live.lastChild.remove();
  };
  channel.port1.onmessage = ({data}) => {
    if (data.revision <= revision) return;
    if (data.base !== revision) { channel.port1.postMessage('snapshot'); return; }
    source += data.delta;
    const next = document.createElement('template');
    next.innerHTML = source;
    next.content.querySelectorAll('script, base, meta, iframe, object, embed').forEach(node => node.remove());
    sync(page, next.content);
    revision = data.revision;
    window.__HM_HTML_STREAM_BRUSH__?.commitChunk?.();
  };
  parent.postMessage(key, '*', [channel.port2]);
})();
`;

export function streamDraft(html: CardHTML, initial: UIDraftPreviewResponse): CardHTML {
  const content = html.content;

  if (content.kind !== 'document' || initial.status !== 'running') { return html; }
  const key = crypto.randomUUID();
  let port: MessagePort | undefined;
  let current = initial;
  const snapshot = () => port?.postMessage({ base: -1, revision: current.stateVersion, delta: current.content });
  const ready = (event: MessageEvent) => {
    if (event.data !== key || !event.ports[0]) { return; }
    port?.close();
    port = event.ports[0];
    port.onmessage = snapshot;
    snapshot();
  };

  window.addEventListener('message', ready);
  content.files[content.entry] = content.files[content.entry].replace('</body>', () => `<script data-stream="${key}">${receiver}</script></body>`);
  content.cleanup = () => { window.removeEventListener('message', ready); port?.close(); };
  content.patch = value => {
    const update = value as UIDraftPreviewResponse;

    if (update?.workflowId !== current.workflowId || update.status !== 'running') { return false; }
    if (update.stateVersion <= current.stateVersion) { return true; }
    if (!update.content.startsWith(current.content) || update.draftCursor < current.draftCursor) { return false; }
    port?.postMessage({ base: current.stateVersion, revision: update.stateVersion, delta: update.content.slice(current.content.length) });
    current = update;

    return true;
  };

  return html;
}
