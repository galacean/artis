import bridge from '../../../capture/bridge.js?raw';
import type { CardRasterizeOptions } from './types';

const loading = new WeakMap<HTMLIFrameElement, Promise<void>>();
const CAPTURE_TIMEOUT = 3500;
let rendererModule: Blob | undefined;

async function provideModule (port: MessagePort): Promise<void> {
  try {
    if (!rendererModule) {
      const { default: source } = await import('@zumer/snapdom?raw');

      rendererModule = new Blob([source], { type: 'text/javascript' });
    }
    port.postMessage(rendererModule);
  } catch {
    port.postMessage(null);
  } finally {
    port.close();
  }
}

/** @internal Bind requests to this document and send the bundled module on its first capture. */
export function mountCaptureBridge (iframe: HTMLIFrameElement, html: string): () => void {
  const host = iframe.ownerDocument.defaultView!;
  const provideRenderer = (event: MessageEvent) => {
    if (event.source !== iframe.contentWindow || event.data !== 'artis.capture.renderer' || event.ports.length === 0) { return; }
    void provideModule(event.ports[0]);
  };

  let loaded: () => void;
  const ready = new Promise<void>(resolve => { loaded = resolve; });
  const finish = () => {
    loading.delete(iframe);
    iframe.removeEventListener('load', finish);
    loaded();
  };

  loading.set(iframe, ready);
  iframe.addEventListener('load', finish);
  host.addEventListener('message', provideRenderer);
  iframe.srcdoc = html + `<script data-vvfx-card-capture>${bridge}</script>`;

  return () => {
    host.removeEventListener('message', provideRenderer);
    finish();
  };
}

/** @internal Use a dedicated port per request and accept only size-limited bitmaps, never external URLs. */
export async function captureIframe (iframe: HTMLIFrameElement, options: CardRasterizeOptions): Promise<string | undefined> {
  const target = iframe.contentWindow;
  const pixelRatio = options.pixelRatio ?? 2;
  const sandbox = iframe.getAttribute('sandbox')?.split(/\s+/);

  if (!target || !(pixelRatio > 0) || (sandbox && !sandbox.includes('allow-scripts'))) { return; }
  const ready = loading.get(iframe);

  if (ready) {
    const loaded = await new Promise<boolean>(resolve => {
      const timeout = window.setTimeout(() => resolve(false), CAPTURE_TIMEOUT);

      void ready.then(() => { window.clearTimeout(timeout); resolve(true); });
    });

    if (!loaded || !iframe.isConnected) { return; }
  }
  const { port1, port2 } = new MessageChannel();
  let timer: number | undefined;
  let bitmap: ImageBitmap | undefined;

  try {
    bitmap = await new Promise<ImageBitmap | undefined>(resolve => {
      timer = window.setTimeout(resolve, CAPTURE_TIMEOUT);
      port1.onmessage = ({ data }) => resolve(data instanceof ImageBitmap ? data : undefined);
      port1.onmessageerror = () => resolve(undefined);
      target.postMessage({
        type: 'artis.capture.v1',
        pixelRatio,
        captureStyle: options.captureStyle,
        viewport: options.captureMode === 'viewport',
      }, '*', [port2]);
    });
    if (!bitmap || !bitmap.width || !bitmap.height || iframe.contentWindow !== target ||
      bitmap.width > Math.ceil(iframe.clientWidth * pixelRatio) + 1 ||
      bitmap.height > Math.ceil(iframe.clientHeight * pixelRatio) + 1) { return; }
    const surface = iframe.ownerDocument.createElement('canvas');

    surface.width = bitmap.width;
    surface.height = bitmap.height;
    const context = surface.getContext('2d');

    if (!context) { return; }
    context.drawImage(bitmap, 0, 0);

    return surface.toDataURL('image/png');
  } finally {
    window.clearTimeout(timer);
    port1.close();
    port2.close();
    bitmap?.close();
  }
}
