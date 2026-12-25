import type { DocumentRendererRegistry } from './registry.js';
import { createAttachmentView } from './registry.js';
import type { DocumentContext, DocumentRendererSelection, DocumentView } from './types.js';
import { mountHTMLDocument } from './html.js';
import { DocumentDependencyError } from './errors.js';

/** Mount a single view to the container asynchronously, returning the function to release the view. */
export async function mountDocumentView(container: HTMLElement, view: DocumentView): Promise<() => void> {
  if (view.kind === 'dom') {
    return await view.mount(container) ?? (() => { });
  }
  if (view.kind === 'html' || view.kind === 'html-url') {
    return mountHTMLDocument(container, view);
  }
  const media = container.ownerDocument.createElement(view.kind === 'image' ? 'img' : 'video');

  media.src = view.url;
  media.style.cssText = 'width:100%;height:100%;object-fit:contain';
  if (view.kind === 'video') {
    (media as HTMLVideoElement).controls = true;
  }
  container.append(media);

  return () => media.remove();
}
/** Mount the document and listen for renderer registration changes. Unmount by calling the cleanup function returned to cancel reading and subscription. */
export function mountDocument(container: HTMLElement, registry: DocumentRendererRegistry, context: Omit<DocumentContext, 'signal'>, options: DocumentRendererSelection & {
  signal?: AbortSignal;
  mountView?(container: HTMLElement, view: DocumentView): Promise<() => void>;
} = {}): () => void {
  let disposed = false;
  let abort: AbortController | undefined;
  let cleanup: (() => void) | undefined;
  const render = async (): Promise<void> => {
    abort?.abort();
    cleanup?.();
    cleanup = undefined;
    container.replaceChildren();
    const current = new AbortController();

    abort = current;
    const showError = async (error: Error): Promise<void> => {
      if (disposed || current.signal.aborted || abort !== current) { return; }
      current.abort();
      cleanup?.();
      cleanup = undefined;
      container.replaceChildren();
      const remove = await mountDocumentView(container, createAttachmentView(active, error));

      if (disposed || abort !== current) { remove(); } else { cleanup = remove; }
    };
    const active = { ...context, signal: current.signal, reportError: (error: Error) => { void showError(error); } };

    try {
      const result = await registry.render(active, options);

      if (disposed || current.signal.aborted) {
        return;
      }
      const mount = options.mountView ?? mountDocumentView;
      let remove: () => void;

      try {
        remove = await mount(container, result.view);
      } catch (error) {
        if (current.signal.aborted || error instanceof DocumentDependencyError || selected?.manualOnly !== true) { throw error; }
        // A sandboxed viewer can only report startup failure once its frame mounts.
        container.replaceChildren();
        const automatic = await registry.render(active, { mode: 'auto' });

        if (current.signal.aborted) { return; }
        if (automatic.rendererId === undefined) { throw error; }
        remove = await mount(container, automatic.view);
      }

      if (disposed || current.signal.aborted) {
        remove();
      } else {
        cleanup = remove;
      }
    } catch (error) {
      if (!disposed && !current.signal.aborted) {
        await showError(error instanceof Error ? error : new Error(String(error)));
      }
    }
  };
  let selected = registry.select(context.document, options);
  const unsubscribe = registry.subscribe(() => {
    const next = registry.select(context.document, options);

    if (selected !== next) {
      selected = next;
      void render();
    }
  });
  const destroy = (): void => { disposed = true; abort?.abort(); cleanup?.(); unsubscribe(); options.signal?.removeEventListener('abort', destroy); };

  if (options.signal?.aborted) {
    destroy();
  } else {
    options.signal?.addEventListener('abort', destroy, { once: true });
    void render();
  }

  return destroy;
}
