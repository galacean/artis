import { createSvgImageResource } from './svg-image';
import { glContext, Texture } from '../../shared';
import type { Engine } from '../../shared';
import { DEFAULT_SPRITE_COLOR_ADJUSTMENT, isDefaultSpriteColorAdjustment } from '../types';
import type { SpriteColorAdjustment, LoadingImageType } from '../types';
import { resourceExtension } from './resource-resolver';
import { createGifImageResource } from './gif-image';
import { createResourceError, enrichResourceError } from './resource-error';
import { generateSpriteColorAdjustedBase64 } from './sprite-color-adjustment';

/**
 * The playback and release handles for GIF and SVG images are held by the image resource entry.
 */
export type ImageAnimationHandle = {
  /** Image format, for interface recognition without extension and Blob resource. */
  readonly format?: 'gif' | 'svg';
  /**
   * Enable texture updates during playback once per resource; static content needs no engine update listener.
   * @param onFrameChange When a texture is updated, receive the current texture. The initial texture is returned by the creation function independently.
   */
  start: (onFrameChange: (texture: Texture) => void) => void;
  /** Stop texture updates and release resources held by the handle. */
  dispose: () => void;
}

/** @internal The resource is owned by Artis; it is released along with stopping the animation and reclaiming the texture. */
export interface LoadingImageResource {
  readonly texture: Texture;
  start?: (onFrame: (texture: Texture) => void) => void;
  dispose(): void;
}

type ImageLoadOptions = {
  imageType?: LoadingImageType;
  signal?: AbortSignal;
};

/** @internal Image loader that is cancelable. */
export type LoadingImageLoader = (url: string, options: ImageLoadOptions) => Promise<LoadingImageResource>;

/**
 * @internal
 * Image loading result, including the initial texture and GIF/SVG playback/disposal handles, if any.
 */
export type SpriteTextureResource = {
  /** Initial texture image. */
  texture: Texture;
  /** The preview URL used for the resource item; a PNG Data URL generated after color correction of the static image. */
  previewUrl: string;
  /** The handle for playing and releasing GIF/SVG images; no handle is provided for ordinary images. */
  animation?: ImageAnimationHandle;
}

/** When the format is unspecified, the known static images are directly loaded. For images without a file extension, they are identified by their headers. */
function inferImageFormat (url: string): 'static' | 'svg' | 'gif' | 'unknown' {
  if (!url) { return 'static'; }
  if (/^data:/i.test(url)) {
    if (/^data:image\/svg\+xml[;,]/i.test(url)) { return 'svg'; }
    if (/^data:image\/gif[;,]/i.test(url)) { return 'gif'; }

    return /^data:(?:application\/octet-stream)?[;,]/i.test(url) ? 'unknown' : 'static';
  }
  const extension = resourceExtension(url);

  if (extension === 'svg' || extension === 'gif') { return extension; }

  return /^blob:/i.test(url) || !/^(?:png|jpe?g|webp|avif|bmp|ico|apng)$/.test(extension) ? 'unknown' : 'static';
}

/** When the address cannot be confirmed, reuse the downloaded content for animation recognition. */
async function detectAnimationFormat (blob: Blob): Promise<'svg' | 'gif' | undefined> {
  const mimeType = blob.type.split(';', 1)[0].trim();

  if (mimeType === 'image/svg+xml') { return 'svg'; }

  // When another image type is declared, check only the GIF signature to avoid mistaking PNG or other metadata for SVG.
  const hasImageType = mimeType.startsWith('image/');
  const header = await blob.slice(0, hasImageType ? 6 : 1024).text();

  if (/^GIF8[79]a/.test(header)) { return 'gif'; }
  if (hasImageType) { return; }

  // When the MIME type is missing or generic, skip the XML-prefixed content and only recognize the root element.
  const prolog = /^(?:<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE\s+svg\b[^>]*>)/i;
  let root = header.trimStart();

  while (prolog.test(root)) { root = root.replace(prolog, '').trimStart(); }
  if (/^<svg(?:\s|\/?>)/i.test(root)) { return 'svg'; }
}

/**
 * @internal
 * Load textures from normal images, SVGs, or GIFs, handling format recognition, color correction, and resource errors uniformly.
 * Preserve the GIF's original preview URL and adjust color per frame; static images use PNG Data URLs after color adjustment.
 * The GIF's address is retried for Image loading when the fetch is rejected, and the temporary Blob URL is released at the end.
 * @param url Original resource URL used to record the error source
 * @param previewUrl The actual preview URL loaded, allowing for URL, Data URL, or Blob URL.
 * @param engine Create an image texture and a rendering engine for playing GIFs.
 * @param adjustment The fully normalized complete color correction parameter
 * @param options You can specify the image format and cancel the signal.
 * @returns Texture, resource preview URL, and handle for an unstarted play of SVG or GIF.
 * @throws When loading, decoding, or color correction fails, reject the Promise, including the resource address and the request information that can be obtained.
 */
export async function loadSpriteTexture (
  url: string, previewUrl: string, engine: Engine, adjustment: SpriteColorAdjustment, options: ImageLoadOptions = {},
): Promise<SpriteTextureResource> {
  const { imageType, signal } = options;
  let source = previewUrl;
  let objectUrl: string | undefined;
  /**
   * @internal
   * Release the temporary Blob URL created during this load, without reclaiming the preview address passed by the caller.
   */
  const revokeObjectUrl = (): void => {
    if (objectUrl !== undefined) {
      URL.revokeObjectURL(objectUrl);
    }
  };

  try {
    signal?.throwIfAborted();
    const format = imageType ?? inferImageFormat(previewUrl);

    if (format === 'svg') {
      return { ...await createSvgImageResource(previewUrl, engine, adjustment, signal), previewUrl };
    }
    if (format === 'gif' || format === 'unknown') {
      // Normal images can be accessed via `img-src` but are blocked by `connect-src`. This feature preserves the browser's ability to load addresses that are not certain.
      const request = fetch(previewUrl, { signal });
      const response = await (format === 'gif' ? request : request.catch((error: unknown) => {
        if (signal?.aborted === true || error instanceof Error && error.name === 'AbortError') { throw error; }

        return undefined;
      }));

      if (response) {
        if (!response.ok) {
          throw createResourceError(new Error('图片资源加载失败。'), {
            status: response.status, statusText: response.statusText,
          });
        }
        const blob = await response.blob();
        const animationFormat = imageType ?? await detectAnimationFormat(blob);

        if (animationFormat === 'svg') {
          return { ...await createSvgImageResource(blob, engine, adjustment, signal), previewUrl };
        }

        if (animationFormat === 'gif') {
          return { ...createGifImageResource(await blob.arrayBuffer(), engine, adjustment), previewUrl };
        }
        // Reuse downloaded content, preserving the persistent preview URLs for resources.
        objectUrl = URL.createObjectURL(blob);
        source = objectUrl;
      }
    }
    if (!isDefaultSpriteColorAdjustment(adjustment)) {
      source = await generateSpriteColorAdjustedBase64(source, adjustment);
      previewUrl = source;
    }
    signal?.throwIfAborted();
  } catch (error) {
    revokeObjectUrl();
    throw createResourceError(error, { resourceUrl: url, requestUrl: previewUrl });
  }

  return Texture.fromImage(source, engine, { minFilter: glContext.LINEAR, magFilter: glContext.LINEAR })
    .then(
      texture => ({ texture, previewUrl }),
      async (error: unknown) => {
        throw await enrichResourceError(error, previewUrl, { resourceUrl: url });
      },
    )
    .finally(revokeObjectUrl);
}

/** Import GE scenes after importing the animation images driven by the SDK. */
export function isAnimatedImageCandidate (url: string): boolean {
  return inferImageFormat(url) !== 'static';
}

/** @internal Connect SDK image resources to the Artis controller without holding elements or hint states. */
export function createLoadingImageLoader (engine: Engine): LoadingImageLoader {
  return async (url, options) => {
    const resource = await loadSpriteTexture(url, url, engine, DEFAULT_SPRITE_COLOR_ADJUSTMENT, options);
    const animation = resource.animation;
    let disposed = false;

    return {
      texture: resource.texture,
      start: animation?.start,
      dispose: () => {
        if (disposed) { return; }
        disposed = true;
        if (animation) { animation.dispose(); } else { resource.texture.dispose(); }
      },
    };
  };
}
