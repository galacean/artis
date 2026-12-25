import { decompressFrame, parseGIF } from 'gifuct-js';
import { glContext, Texture } from '../../shared';
import type { Engine } from '../../shared';
import { isDefaultSpriteColorAdjustment } from '../types';
import type { SpriteColorAdjustment } from '../types';
import type { ImageAnimationHandle } from './load-sprite-texture';
import { applyAdjustment } from './sprite-color-adjustment';

/**
 * @internal
 * Partial GIF pixel frame and playback information; cache the full-frame texture when this frame is first displayed.
 */
type GifFrame = {
  /** The code applies tinted local RGBA pixels, with the dimensions possibly being smaller than the GIF logical canvas. */
  patch: ImageData;
  /** The pixel coordinate of the left edge of the local frame on the logical canvas. */
  left: number;
  /** The pixel coordinates of the edge of the local frame on the logical canvas. */
  top: number;
  /** The cumulative end time of this frame in single-cycle playback, measured in milliseconds. */
  end: number;
  /** The disposal method for the next frame before drawing: 2 - Restore the background, 3 - Restore the area before drawing, and other values - Keep the image. */
  disposal: number;
  /** The background color used for clearing the frame region; defaults to transparent if not provided. */
  background?: string;
  /** The final composite texture, unified by the source GIF resource. */
  texture?: Texture;
}

/**
 * @internal
 * The canvas, current progress, and recovery area used when sequentially synthesizing an animated GIF.
 */
type GifFrameState = {
  /** Save the current full-screen canvas context. */
  context: CanvasRenderingContext2D;
  /** Stage partial-frame pixels so drawImage can composite them onto the full frame with transparency. */
  patchContext: CanvasRenderingContext2D;
  /** The decoded frames in the order of presentation. */
  frames: GifFrame[];
  /** Frame index synthesized; -1 indicates no frame has been drawn. */
  composedFrameIndex: number;
  /** When disposal is 3, the pixel coverage before the previous frame is saved to restore the area in the next frame. */
  previous?: ImageData;
}

/**
 * @internal
 * Create a off-screen Canvas 2D context optimized for frequent pixel reads.
 * @param width Canvas width, in pixels.
 * @param height Canvas height, in pixels.
 * @returns The 2D context associated with the specified canvas size.
 * @throws When the current environment cannot create a 2D Canvas context, an error is thrown.
 */
function createContext (width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');

  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });

  if (!context) {
    throw new Error('当前环境不支持 GIF 帧合成。');
  }

  return context;
}

/**
 * @internal
 * Decoding a local frame, background color, and loop information from an animated GIF, and applying image tinting to pixels.
 * Play once without a loop extension; a repeat count of 0 in the extension loops indefinitely.
 * @param buffer The complete binary data of the GIF file.
 * @param adjustment The fully normalized complete color correction parameter
 * @returns Canvas size, frame list, single rotation duration (in milliseconds), and total playback count
 * @throws Throw an error when GIF decoding fails or when there is no valid image or size.
 */
function decodeGif (buffer: ArrayBuffer, adjustment: SpriteColorAdjustment) {
  const gif = parseGIF(buffer);
  const { width, height, backgroundColorIndex } = gif.lsd;
  const frames: GifFrame[] = [];
  const adjust = !isDefaultSpriteColorAdjustment(adjustment);
  const color = gif.gct?.[backgroundColorIndex];
  let background: string | undefined;

  if (color !== undefined) {
    const rgba = new Uint8ClampedArray([...color, 255]);

    if (adjust) {
      applyAdjustment(rgba, adjustment);
    }
    background = `rgb(${rgba[0]}, ${rgba[1]}, ${rgba[2]})`;
  }
  let duration = 0;
  let iterations = 1;
  let control;

  for (const block of gif.frames) {
    if ('application' in block && /^(NETSCAPE2\.0|ANIMEXTS1\.0)$/.test(block.application.id)) {
      const [id, low, high] = block.application.blocks;

      if (id === 1 && high !== undefined) {
        const repeats = low + 256 * high;

        iterations = repeats === 0 ? Infinity : repeats + 1;
      }
    }
    // gifuct-js may split the comment before the GCE into two blocks.
    if ('gce' in block) {
      control = block.gce;
    }
    if (!('image' in block)) {
      continue;
    }
    if (control) {
      block.gce = control;
    }
    const frame = decompressFrame(block, gif.gct, true);
    const dims = frame.dims;
    const patch = new ImageData(new Uint8ClampedArray(frame.patch), dims.width, dims.height);

    control = undefined;
    if (adjust) {
      applyAdjustment(patch.data, adjustment);
    }
    duration += frame.delay || 1000 / 30;
    frames.push({ patch, left: dims.left, top: dims.top, end: duration, disposal: frame.disposalType,
      background: frame.transparentIndex === undefined ? background : undefined });
  }
  if (!frames.length || !width || !height) {
    throw new Error('GIF 缺少有效的画面或尺寸。');
  }

  return { width, height, frames, duration, iterations };
}

/**
 * @internal
 * Use the background color to cover the specified frame area; clear the area to transparency when no background color is provided.
 * @param context The canvas to be cleaned.
 * @param left The pixel coordinates of the left edge of the region.
 * @param top The pixel coordinates on the upper edge of the region.
 * @param width The width of the region, measured in pixels.
 * @param height Region height in pixels
 * @param background Optional CSS background color
 */
function clearFrameRect (
  context: CanvasRenderingContext2D, left: number, top: number, width: number, height: number, background?: string,
): void {
  if (background !== undefined) {
    context.fillStyle = background;
    context.fillRect(left, top, width, height);
  } else {
    context.clearRect(left, top, width, height);
  }
}

/**
 * @internal
 * Perform a binary search for the frame corresponding to the specified playback time. Pause at the last frame when reaching the end of a single cycle.
 * @param frames Non-empty list of frames sorted in ascending order by cumulative end time.
 * @param time The playback time within the wheel, in milliseconds; the total duration of the wheel can be passed when the playback ends.
 * @returns Displaying the frame index
 */
function findGifFrameIndex (frames: GifFrame[], time: number): number {
  let low = 0;
  let high = frames.length - 1;

  while (low < high) {
    const mid = Math.floor((low + high) / 2);

    if (time < frames[mid].end) {
      high = mid;
    } else {
      low = mid + 1;
    }
  }

  return low;
}

/**
 * @internal
 * The code processes each frame according to the specified rules, including the skipped frames, ensuring that they participate in the overlay to preserve local updates.
 * Firstly, reset the canvas if it has not yet reached the current synthesis progress, then start from the first frame to synthesize.
 * @param state This code will update the canvas, blend progress, and restore the area.
 * @param index The index of the target frame in the frame list is valid.
 */
function drawGifFrame (state: GifFrameState, index: number): void {
  const { frames, context, patchContext } = state;

  if (state.composedFrameIndex < 0 || index < state.composedFrameIndex) {
    clearFrameRect(context, 0, 0, context.canvas.width, context.canvas.height, frames[0].background);
    state.composedFrameIndex = -1;
    state.previous = undefined;
  }
  while (state.composedFrameIndex < index) {
    const prior = frames[state.composedFrameIndex];

    if (prior?.disposal === 2) {
      clearFrameRect(context, prior.left, prior.top, prior.patch.width, prior.patch.height, prior.background);
    } else if (state.previous) {
      context.putImageData(state.previous, prior.left, prior.top);
    }
    const { left, top, patch, disposal } = frames[++state.composedFrameIndex];

    state.previous = disposal === 3 ? context.getImageData(left, top, patch.width, patch.height) : undefined;
    const canvas = patchContext.canvas;

    if (canvas.width !== patch.width || canvas.height !== patch.height) {
      canvas.width = patch.width;
      canvas.height = patch.height;
    }
    patchContext.putImageData(patch, 0, 0);
    context.drawImage(canvas, left, top);
  }
}

/**
 * @internal
 * Create the GIF's first-frame texture and playback handle, caching complete-frame textures for frames actually displayed.
 * Do not start playback when creating; the texture is uploaded by the material during drawing, and the caller releases it by calling `animation.dispose()`.
 * @param buffer The complete binary data of the GIF file.
 * @param engine Create a texture and provide a rendering engine with an update time increment of milliseconds.
 * @param adjustment The fully normalized complete color correction parameter
 * @returns First-frame texture and a GIF resource handle managing all frame textures
 * @throws Throw an error when GIF decoding fails or when the current environment does not support Canvas 2D.
 */
export function createGifImageResource (
  buffer: ArrayBuffer, engine: Engine, adjustment: SpriteColorAdjustment,
): { texture: Texture; animation: ImageAnimationHandle } {
  const { width, height, frames, duration, iterations } = decodeGif(buffer, adjustment);
  const context = createContext(width, height);
  const patchContext = createContext(1, 1);
  const state: GifFrameState = { frames, context, patchContext, composedFrameIndex: -1 };

  /**
   * @internal
   * Reuse the specified cache texture, synthesize and save an independent full-screen image on the first access.
   * @param index Target frame index is valid.
   * @returns The frame texture held by the current GIF resource.
   */
  const getFrameTexture = (index: number): Texture => {
    const frame = frames[index];

    if (frame.texture) {
      return frame.texture;
    }
    drawGifFrame(state, index);
    const frameContext = createContext(width, height);

    frameContext.drawImage(context.canvas, 0, 0);
    const texture = new Texture(engine, {
      image: frameContext.canvas, flipY: true, minFilter: glContext.LINEAR, magFilter: glContext.LINEAR,
    });

    texture.width = width;
    texture.height = height;
    frame.texture = texture;

    return texture;
  };

  let unsubscribeUpdate: (() => void) | undefined;
  /**
   * @internal
   * Unregister the engine update listener, retain the current frame, and keep the cached texture. Repeat calls without side effects.
   */
  const stop = (): void => {
    unsubscribeUpdate?.();
    unsubscribeUpdate = undefined;
  };
  /**
   * @internal
   * Stop playback and release all texture, pixel cache, and render target, allowing for repeated cleanup.
   */
  const dispose = (): void => {
    stop();
    for (const frame of frames) {
      frame.texture?.dispose();
    }
    frames.length = 0;
    state.previous = undefined;
    context.canvas.width = patchContext.canvas.width = 0;
  };

  /**
   * @internal
   * The engine subscribes to updates, advancing playback by frame duration and loop count. It pauses at the last frame after a limited number of plays.
   * Call once per resource; single-frame GIFs and nonpositive time deltas do not advance frames.
   * @param onFrameChange When the frame index changes, receive the texture of that frame to synchronize the elements referencing this resource.
   */
  const start = (onFrameChange: (texture: Texture) => void): void => {
    if (frames.length <= 1 || unsubscribeUpdate) {
      return;
    }
    let currentFrameIndex = 0;
    let elapsed = 0;
    const totalDuration = duration * iterations;

    unsubscribeUpdate = engine.on('update', dt => {
      if (dt <= 0 || frames.length === 0) {
        return;
      }
      elapsed += dt;
      const finished = elapsed >= totalDuration;
      const index = findGifFrameIndex(frames, finished ? duration : elapsed % duration);

      if (index !== currentFrameIndex) {
        onFrameChange(getFrameTexture(index));
        currentFrameIndex = index;
      }
      if (finished) {
        stop();
      }
    });
  };

  return { texture: getFrameTexture(0), animation: { format: 'gif', start, dispose } };
}
