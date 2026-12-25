import { createAttachmentView, DocumentDependencyError, mountDocumentView } from '@galacean/artis-app-client/renderer';
import type { DocumentContext } from '@galacean/artis-app-client/renderer';

// Packages receive only one file's bytes. The channel stays open for late failures.
export function mountViewer(container: HTMLElement, viewer: { label: string; script: string; messages?: Record<string, string> }, file: { name: string; mediaType: string; bytes: Uint8Array }, context: Pick<DocumentContext, 'signal' | 'reportError'> & Partial<DocumentContext>, probe = false): Promise<() => void> {
  const { signal } = context;
  const frame = container.ownerDocument.createElement('iframe');
  const channel = new MessageChannel();

  frame.title = viewer.label;
  frame.sandbox.add('allow-scripts');
  frame.referrerPolicy = 'no-referrer';
  frame.style.cssText = 'display:block;width:100%;height:100%;border:0;background:white';
  frame.srcdoc = `<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src data: blob:; form-action 'none'; base-uri 'none'">
    <style>html,body,main{box-sizing:border-box;width:100%;height:100%;min-height:0;margin:0}main{overflow:auto}</style>
    <body><main></main><script>
    addEventListener('message', async function receive(event) {
      if (event.source !== parent || !event.ports[0]) return;
      removeEventListener('message', receive);
      const port = event.ports[0];
      let failed = false;
      const fail = type => { if (!failed) { failed = true; port.postMessage({ type }); } };
      addEventListener('securitypolicyviolation', () => fail('dependency'));
      addEventListener('error', () => setTimeout(() => fail('failed'), 0));
      addEventListener('unhandledrejection', () => setTimeout(() => fail('failed'), 0));
      try {
        const script = document.createElement('script');
        script.textContent = event.data.script;
        document.body.append(script);
        if (typeof window.renderViewer !== 'function') { fail('entry'); return; }
        const root = document.querySelector('main');
        const { locale, messages } = event.data;
        document.documentElement.lang = locale;
        document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
        await window.renderViewer(root, event.data.file, Object.freeze(event.data.config), Object.freeze({locale, messages: Object.freeze(messages)}));
        if (event.data.probe) {
          await new Promise(resolve => setTimeout(resolve, 120));
          const visible = el => {
            const css = getComputedStyle(el);
            const box = el.getBoundingClientRect();
            return css.visibility === 'visible' && css.display !== 'none' && +css.opacity > 0 && box.width > 0 && box.height > 0;
          };
          const output = [...root.querySelectorAll('canvas,svg,img,video,audio,input,button,progress')].some(visible);
          if (!root.isConnected || !visible(root) || (!root.innerText.trim() && !output)) { fail('empty'); return; }
        }
        setTimeout(() => { if (!failed) port.postMessage({ type: 'ready' }); }, 0);
      } catch { setTimeout(() => fail('failed'), 0); }
    });
    </script>`;

  return new Promise((resolve, reject) => {
    let ready = false;
    let disposed = false;
    let stopped = false;
    let attachmentCleanup: (() => void) | undefined;
    const remove = (): void => {
      if (disposed) { return; }
      disposed = true;
      window.clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      channel.port1.close();
      channel.port2.close();
      frame.remove();
    };
    const fail = (type: string): void => {
      if (disposed) { return; }
      const error = type === 'dependency' ? new DocumentDependencyError() : new Error(
        type === 'empty' ? 'No visible output for the sample.' : type === 'entry' ? 'window.renderViewer must be a function.' :
          type === 'timeout' ? 'Renderer initialization timed out.' : 'Viewer failed to render');

      remove();
      if (!ready) { reject(error); } else if (context.reportError) { context.reportError(error); } else if (context.document && context.resources) {
        void mountDocumentView(container, createAttachmentView({ ...context, document: context.document, resources: context.resources }, error)).then(cleanup => {
          if (stopped || signal.aborted) { cleanup(); } else { attachmentCleanup = cleanup; }
        });
      }
    };
    const abort = (): void => {
      stopped = true;
      remove();
      if (!ready) { reject(signal.reason as Error); }
    };
    const timer = window.setTimeout(() => fail('timeout'), 8000);

    if (signal.aborted) {
      abort();

      return;
    }
    signal.addEventListener('abort', abort, { once: true });
    channel.port1.onmessage = event => {
      if (disposed) { return; }
      const type: unknown = (event.data as { type?: unknown } | null)?.type;

      if (type === 'ready' && !ready) {
        ready = true;
        window.clearTimeout(timer);
        resolve(() => { stopped = true; remove(); attachmentCleanup?.(); });
      } else if (typeof type === 'string') { fail(type); }
    };
    frame.addEventListener('load', () => {
      if (!disposed) { frame.contentWindow?.postMessage({ script: viewer.script, file, probe, config: context.config ?? {}, locale: context.locale ?? 'en', messages: viewer.messages ?? {} }, '*', [channel.port2]); }
    }, { once: true });
    container.append(frame);
  });
}
