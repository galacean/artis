import { Texture, glContext } from '../../shared';
import type { Engine } from '../../shared';
import { isDefaultSpriteColorAdjustment } from '../types/color-adjustment';
import type { SpriteColorAdjustment } from '../types/color-adjustment';
import { applyAdjustment } from './sprite-color-adjustment';
import type { ImageAnimationHandle } from './load-sprite-texture';

/** @internal The browser drives SVG SMIL/CSS clocks; sample static SVG only once. */
export async function createSvgImageResource (
  source: string | Blob, engine: Engine, adjustment: SpriteColorAdjustment, signal?: AbortSignal,
): Promise<{ texture: Texture; animation: ImageAnimationHandle }> {
  const image = new Image();

  image.crossOrigin = 'anonymous';
  image.setAttribute('aria-hidden', 'true');
  image.dataset.artisAnimatedSvg = '';
  image.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;z-index:2147483647';
  document.body.appendChild(image);
  let texture: Texture | undefined;
  let objectUrl: string | undefined;
  let off: (() => void) | undefined;
  let disposed = false;
  let animated = true;
  const canvas = document.createElement('canvas');
  const dispose = () => {
    if (disposed) { return; }
    disposed = true;
    off?.();
    image.remove();
    image.removeAttribute('src');
    if (objectUrl !== undefined) { URL.revokeObjectURL(objectUrl); }
    texture?.dispose();
    canvas.width = canvas.height = 0;
  };

  try {
    // WebKit will reuse SVG documents with the same URL; destroying another instance may freeze its CSS animations.
    // Each playback resource has its own document URL, and sprites share resources through the AssetManager, even if they are between different sprites.
    signal?.throwIfAborted();
    const response = typeof source === 'string' ? await fetch(source, { signal }).catch((error: unknown) => {
      if (signal?.aborted === true || error instanceof Error && error.name === 'AbortError') { throw error; }

      // img-src and connect-src can be configured separately. On failure, attempt to load the image via the browser.
      return undefined;
    }) : undefined;

    if (response && !response.ok) { throw new Error(`SVG image request failed: ${response.status}`); }
    const blob = typeof source === 'string' ? await response?.blob() : source;

    if (blob) {
      const svg = await blob.text();

      animated = /<(?:[\w.-]+:)?(?:animate\w*|set)\b|(?:animation(?:-[\w-]+)?\s*:|@(?:-webkit-)?keyframes\b|@import\b|<\?xml-stylesheet\b)/i.test(svg);
      objectUrl = URL.createObjectURL(new Blob([blob], { type: 'image/svg+xml' }));
    }
    await new Promise<void>((resolve, reject) => {
      const abort = () => { cleanup(); reject(new DOMException('SVG loading aborted', 'AbortError')); };
      const cleanup = () => { image.onload = image.onerror = null; signal?.removeEventListener('abort', abort); };

      image.onload = () => { cleanup(); resolve(); };
      image.onerror = () => { cleanup(); reject(new Error('SVG image failed to load')); };
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted === true) { abort(); } else { image.src = objectUrl ?? source as string; }
    });
    // When the browser does not provide valid intrinsic dimensions, use a fallback of 300x150.
    canvas.width = image.naturalWidth || 300;
    canvas.height = image.naturalHeight || 150;
    const context = canvas.getContext('2d', { willReadFrequently: !isDefaultSpriteColorAdjustment(adjustment) });

    if (!context) { throw new Error('SVG animation requires Canvas 2D'); }
    const draw = () => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      if (!isDefaultSpriteColorAdjustment(adjustment)) {
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);

        applyAdjustment(pixels.data, adjustment);
        context.putImageData(pixels, 0, 0);
      }
    };

    draw();
    const result = texture = new Texture(engine, { image: canvas, flipY: true, minFilter: glContext.LINEAR, magFilter: glContext.LINEAR });

    result.width = canvas.width;
    result.height = canvas.height;
    if (!animated) {
      image.remove();
      image.removeAttribute('src');
      if (objectUrl !== undefined) { URL.revokeObjectURL(objectUrl); objectUrl = undefined; }
    }

    return { texture: result, animation: { format: 'svg',
      start: onFrame => {
        if (disposed || off || !animated) { return; }
        off = engine.on('update', () => {
          if (disposed) { return; }
          draw();
          result.updateSource({ image: canvas, flipY: true });
          onFrame(result);
        });
      },
      dispose,
    } };
  } catch (error) {
    dispose();
    throw error;
  }
}
