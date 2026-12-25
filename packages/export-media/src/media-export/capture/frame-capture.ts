import { getAlphaMaskImage, drawToOutputCanvas, canvasToArrayBuffer } from '../utils';
import type { CaptureFrameOptions } from '../types';

/**
 * @internal
 * Synthesize the current frame of the Player onto the output canvas and encode it as a sequence frame buffer.
 * @param options Input canvas, background, format, optional transparency channel canvas
 */
export async function captureFrame (options: CaptureFrameOptions): Promise<ArrayBuffer> {
  const { playerCanvas, outputCanvas, backgroundColor, imageType, imageQuality = 1, alphaMaskCanvas, source } = options;

  drawToOutputCanvas(playerCanvas, outputCanvas, backgroundColor, undefined, source);
  let bufferCanvas = outputCanvas;

  if (alphaMaskCanvas) {
    getAlphaMaskImage(outputCanvas, alphaMaskCanvas);
    bufferCanvas = alphaMaskCanvas;
  }

  return canvasToArrayBuffer(bufferCanvas, `image/${imageType}`, imageQuality);
}

/**
 * @internal
 * Draw the Player's frame onto the WebM recording canvas.
 * @param playerCanvas Player canvas
 * @param outputCanvas Record the canvas.
 * @param backgroundColor Set the background color.
 * @param source Render dimensions match the clipping region.
 */
export function captureWebMFrame (
  playerCanvas: HTMLCanvasElement,
  outputCanvas: HTMLCanvasElement,
  backgroundColor: string,
  source?: CaptureFrameOptions['source'],
): void {
  drawToOutputCanvas(playerCanvas, outputCanvas, backgroundColor, undefined, source);
}
