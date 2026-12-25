import type { Img2WebPCore } from './types';
import type { ExportMediaItemOptions } from '../types';
import { asserts, loadScriptAsync } from '../utils';
import { HELPER_CONFIG } from './config';

/**
 * @internal
 * Format the number to have two decimal places.
 * @param num Input a number.
 * @returns Format the number to have exactly two decimal places.
 */
export function getTwoDecimal (num: number) {
  return Math.round(num * 100) / 100;
}

/**
 * @internal
 * Draw the player canvas onto the output canvas using the background color or background image.
 * @param playerCanvas Canvas for the player.
 * @param canvas Output the canvas.
 * @param backgroundColor Set the background color.
 * @param backgroundCanvas Optional background canvas
 * @param source Render dimensions match the clipping region.
 */
export function drawToOutputCanvas (
  playerCanvas: HTMLCanvasElement,
  canvas: HTMLCanvasElement,
  backgroundColor: string,
  backgroundCanvas?: HTMLCanvasElement,
  source?: Pick<ExportMediaItemOptions, 'size' | 'crop'>,
) {
  const ctx = canvas.getContext('2d');

  asserts(ctx);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // Draw the background color and background image.
  if (backgroundColor) {
    ctx.save();
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }
  if (backgroundCanvas) {
    ctx.drawImage(backgroundCanvas, 0, 0, backgroundCanvas.width, backgroundCanvas.height, 0, 0, canvas.width, canvas.height);
  }
  if (source?.crop) {
    const { x, y, width, height } = source.crop;
    const scaleX = playerCanvas.width / source.size[0];
    const scaleY = playerCanvas.height / source.size[1];

    ctx.drawImage(playerCanvas, x * scaleX, y * scaleY, width * scaleX, height * scaleY, 0, 0, canvas.width, canvas.height);
  } else {
    ctx.drawImage(playerCanvas, 0, 0, playerCanvas.width, playerCanvas.height, 0, 0, canvas.width, canvas.height);
  }
}

const threshold = 5;

/**
 * @internal
 * Convert the input canvas to RGB and alpha channels and concatenate them to the output canvas in the format of AlphaMask.
 * @param inputCanvas Input canvas
 * @param outputCanvas Output the canvas with a width twice the input width.
 */
export function getAlphaMaskImage (inputCanvas: HTMLCanvasElement, outputCanvas: HTMLCanvasElement) {
  outputCanvas.width = inputCanvas.width * 2;
  outputCanvas.height = inputCanvas.height;
  const inputCtx = inputCanvas.getContext('2d');

  if (!inputCtx) {
    throw new Error('inputCtx is null');
  }
  const canvas = outputCanvas;

  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('ctx is null');
  }
  ctx.clearRect(0, 0, outputCanvas.width, outputCanvas.height);
  // 1. Threshold Alpha and normalize RGB; FFmpeg will discard half of the Alpha channel.
  const imageData1 = inputCtx.getImageData(0, 0, inputCanvas.width, inputCanvas.height);
  // Only handle the alpha channel.
  const imageData2 = inputCtx.getImageData(0, 0, inputCanvas.width, inputCanvas.height);
  const data1 = imageData1.data;

  for (let i = 0; i < data1.length; i += 4) {
    const alpha = Math.max(0, (data1[i + 3] ?? 0) - threshold) / (255 - threshold) * 255;

    if (alpha <= 0) {
      data1[i] = 0;
      data1[i + 1] = 0;
      data1[i + 2] = 0;
      data1[i + 3] = 255;
    } else {
      data1[i] = (data1[i] ?? 0) * alpha / 255;
      data1[i + 1] = (data1[i + 1] ?? 0) * alpha / 255;
      data1[i + 2] = (data1[i + 2] ?? 0) * alpha / 255;
      data1[i + 3] = 255;
    }
  }
  ctx.putImageData(imageData1, 0, 0);
  // 2. Convert the Alpha channel to a grayscale image of the right half of the output frame.
  const data2 = imageData2.data;

  for (let i = 0; i < data2.length; i += 4) {
    const alpha = Math.max(0, (data2[i + 3] ?? 0) - threshold) / (255 - threshold) * 255;

    data2[i] = alpha;
    data2[i + 1] = alpha;
    data2[i + 2] = alpha;
    data2[i + 3] = 255;
  }
  ctx.putImageData(imageData2, inputCanvas.width, 0);
}

/**
 * @internal
 * Write the string parameter array to the internal memory of img2webp and return the `argc/argv` pointer.
 * @param Core img2webp example
 * @param args Array of command-line arguments
 * @returns [number of parameters, pointer to the address of the parameter array]
 */
export function parseArgs (Core: Img2WebPCore, args: string[]) {
  const argsPtr = Core._malloc(args.length * Uint32Array.BYTES_PER_ELEMENT);

  args.forEach((s, idx) => {
    const buf = Core._malloc(s.length + 1);

    Core.writeAsciiToMemory(s, buf);
    Core.setValue(argsPtr + (Uint32Array.BYTES_PER_ELEMENT * idx), buf, 'i32');
  });

  return [args.length, argsPtr];
}

/**
 * @internal
 * Convert the canvas to an ArrayBuffer, using toBlob internally.
 * @param canvas Target canvas
 * @param mime Output the MIME type
 * @param quality Outputs the quality (0-1).
 * @returns The corresponding ArrayBuffer for the image.
 */
export async function canvasToArrayBuffer (canvas: HTMLCanvasElement, mime?: string, quality?: number) {
  return new Promise<ArrayBuffer>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) {
        reject(new Error('toBlob failed'));
      } else {
        resolve(blob.arrayBuffer());
      }
    }, mime, quality);
  });
}

/**
 * @internal
 * Wait for one frame (requestAnimationFrame) before resolving.
 */
export function sleepForOneFrame () {
  return new Promise(resolve => {
    window.requestAnimationFrame(resolve);
  });
}

/**
 * @internal
 * Pad a number with leading zeros to a specified length.
 * @param num The original number
 * @param length Calculate the length of the target string.
 * @returns A string padded with zeros.
 */
export function padZero (num: number, length: number) {
  return String(num).padStart(length, '0');
}

/**
 * @internal
 * Load the img2webp script asynchronously and initialize the example.
 * @returns Initializes an instance of Img2WebPCore.
 */
export async function loadWebpHelper (): Promise<Img2WebPCore> {
  await loadScriptAsync(HELPER_CONFIG.WEBP.SCRIPT, {
    crossOrigin: 'anonymous',
  });
  const webpOptions = {
    /**
     * Set the location of the WebAssembly file to the CDN address specified in the configuration.
     * @param path The file path for the kernel request.
     * @param prefix Default resource prefix.
     */
    locateFile: (path: string, prefix: string) => {
      if (path.endsWith('createWebPCore.wasm')) {
        return HELPER_CONFIG.WEBP.WASM;
      }

      return prefix + path;
    },
  };

  type WebPCoreFactory = (config: typeof webpOptions) => Promise<Img2WebPCore>
  const createWebPCore = (window as typeof window & { createWebPCore?: WebPCoreFactory }).createWebPCore;

  if (!createWebPCore) {
    throw new Error('[Exporter] WebP helper script did not register createWebPCore.');
  }

  return createWebPCore(webpOptions);
}
