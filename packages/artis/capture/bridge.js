// Installed inside the sandbox. The host chooses the module at build time.
// No script source or URL is ever read from a capture request.
(() => {
  const script = document.currentScript;
  const embedded = script.hasAttribute('data-vvfx-card-capture') && location.href === 'about:srcdoc';
  const url = embedded ? null : new URL('?__artis_capture=v1', location.href);
  script.remove();

  // The srcdoc owner provides its module over a dedicated port. An HTTP
  // document only loads from its own preview grant, never from its parent.
  async function loadRenderer() {
    if (!embedded) return import(url.href);
    const { port1, port2 } = new MessageChannel();
    const module = await new Promise((resolve, reject) => {
      const timeout = setTimeout(reject, 3000);
      port1.onmessage = event => {
        clearTimeout(timeout);
        resolve(event.data);
      };
      parent.postMessage('artis.capture.renderer', '*', [port2]);
    }).finally(() => port1.close());
    const src = URL.createObjectURL(module);
    try {
      return await import(src);
    } finally {
      URL.revokeObjectURL(src);
    }
  }

  let renderer;
  window.addEventListener('message', async event => {
    const port = event.ports[0];
    if (!port || event.source !== parent || event.data?.type !== 'artis.capture.v1') return;
    const { pixelRatio, captureStyle, viewport } = event.data;
    if (!Number.isFinite(pixelRatio) || pixelRatio <= 0) return port.close();
    let style;
    const width = innerWidth, height = innerHeight, x = scrollX, y = scrollY;
    const stable = () => innerWidth === width && innerHeight === height && scrollX === x && scrollY === y;
    let changed = false;
    const invalidate = () => { changed = true; };
    const observer = new MutationObserver(invalidate);
    observer.observe(document.documentElement, { attributes: true, childList: true, characterData: true, subtree: true });
    document.addEventListener('scroll', invalidate, true);
    try {
      renderer ??= loadRenderer().catch(error => { renderer = null; throw error; });
      const { snapdom } = await renderer;
      // Loading the module is asynchronous. Discard a view that changed before
      // cloning, then ignore the renderer's own temporary DOM nodes.
      observer.disconnect();
      if (!stable() || changed) return port.postMessage(null);
      if (typeof captureStyle === 'string' && captureStyle) {
        style = document.createElement('style');
        style.textContent = captureStyle;
        document.head.append(style);
      }
      const root = getComputedStyle(document.documentElement).backgroundColor;
      const background = root === 'rgba(0, 0, 0, 0)' ? getComputedStyle(document.body).backgroundColor : root;
      const canvas = await snapdom.toCanvas(document.documentElement, {
        clip: viewport ? 'viewport' : null, width, height, dpr: pixelRatio,
        embedFonts: true, reconcile: true, backgroundColor: background === 'rgba(0, 0, 0, 0)' ? 'white' : background
      });
      if (!stable() || changed) return port.postMessage(null);
      const frame = await createImageBitmap(canvas);
      port.postMessage(frame, [frame]);
    } catch {
      port.postMessage(null);
    } finally {
      observer.disconnect();
      style?.remove();
      document.removeEventListener('scroll', invalidate, true);
      port.close();
    }
  });
})();
