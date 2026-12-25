import { clamp, Player } from '../../shared';
import type { spec } from '../../shared';
import { deepClone } from '../../utils';
import { clearPlayerSceneResources } from '../scene-runtime/player-resource-runtime';
import type { ScreenshotRenderOptions } from './types';

type RenderScreenshot = (scene: spec.JSONScene | string, options: ScreenshotRenderOptions) => Promise<string>;

/** Generate a screenshot with a specified size based on the scene data. */
export class ScreenshotRenderer {
  private player: Player | undefined;
  private playerContext: WebGLRenderingContext | WebGL2RenderingContext | null = null;
  private disposed = false;
  /** Tasks that involve releasing shared Player are only allowed after the last enqueue operation. */
  private lastJob?: Promise<string>;
  private activeBatches = 0;
  /** Use a normalized RGBA color when no background color is specified. */
  defaultBackground: spec.vec4 = [0, 0, 0, 0];

  /**
   * Keep background Players, including resource preparation or individual waiting, within the batch.
   * @internal
   * @param operation Batch-specific operations
   * @returns Batch results
   */
  async withBatch<T> (operation: () => T | Promise<T>): Promise<T> {
    this.assertActive();
    this.activeBatches++;
    try {
      return await operation();
    } finally {
      this.activeBatches--;
      this.releaseIdlePlayer();
    }
  }

  /**
   * Generate a screenshot of the scene at a specified time.
   * @param scene The source data (object or URL).
   * @param options Scene dimensions, output dimensions, screenshot time, and output style
   * @returns Convert the screenshot to base64 data.
   */
  generate (
    scene: spec.JSONScene | string,
    options: ScreenshotRenderOptions = {},
  ): Promise<string> {
    return this.enqueue(render => render(scene, options));
  }

  /**
   * Put host pause, resource resolution, rendering, and resume into the same queue.
   * @internal
   * @param operation Use the screenshot task for the current render capability.
   * @returns PNG data
   */
  async enqueue (operation: (render: RenderScreenshot) => Promise<string>): Promise<string> {
    this.assertActive();
    const run = () => {
      this.assertActive();

      return operation((scene, options) => this.generateNow(scene, options));
    };
    const job = (this.lastJob ?? Promise.resolve()).then(run, run);

    this.lastJob = job;
    try {
      return await job;
    } catch (error) {
      this.disposePlayer();
      throw error;
    } finally {
      if (this.lastJob === job) {
        this.lastJob = undefined;
        this.releaseIdlePlayer();
      }
    }
  }

  /**
   * Take a screenshot once for the exclusive Player.
   * @param scene The source data (object or URL).
   * @param options Scene dimensions, output dimensions, screenshot time, and output style
   */
  private async generateNow (
    scene: spec.JSONScene | string,
    options: ScreenshotRenderOptions,
  ): Promise<string> {
    this.assertActive();
    const player = this.getPlayer();

    try {
      const sceneSize = options.sceneSize ?? (
        typeof scene === 'string' ? undefined : scene.compositions[0]?.previewSize
      ) ?? [750, 1624];
      const [sceneWidth, sceneHeight] = sceneSize;

      player.canvas.width = sceneWidth;
      player.canvas.height = sceneHeight;
      player.resize();

      await player.loadScene(typeof scene === 'string' ? scene : deepClone(scene));
      this.assertActive();
      player.gotoAndStop(options.time ?? 0);
      if (this.playerContext?.isContextLost() === true) {
        throw new Error('[ScreenshotRenderer] WebGL context lost during capture.');
      }

      const [width, height] = options.size ?? sceneSize;
      const background = options.backgroundColor ?? this.defaultBackground;

      // Read original-size transparent PNG directly from the offscreen canvas to avoid allocating and copying another canvas for every image.
      if (background[3] === 0 && width === player.canvas.width && height === player.canvas.height) {
        return player.canvas.toDataURL('image/png');
      }
      const result = document.createElement('canvas');

      result.width = width;
      result.height = height;
      const ctx = result.getContext('2d');

      if (!ctx) {
        throw new Error('[ScreenshotRenderer] Cannot create a 2D context for PNG export.');
      }
      ctx.fillStyle = this.toCssColor(background);
      ctx.fillRect(0, 0, width, height);
      const offsetY = options.position === 'top' ? 0 : 0.5;

      if (options.fit === 'contain') {
        this.drawImageContain(ctx, player.canvas, 0, 0, width, height, offsetY);
      } else {
        this.drawImageCover(ctx, player.canvas, 0, 0, width, height, 0.5, offsetY);
      }

      return result.toDataURL('image/png');
    } finally {
      clearPlayerSceneResources(player);
    }
  }

  /** Allocate a new Player instance for the first screenshot, and use an Artis instance without allocating additional WebGL context. */
  private getPlayer (): Player {
    if (this.playerContext?.isContextLost() === true) {
      this.disposePlayer();
    }
    if (!this.player) {
      const canvas = document.createElement('canvas');

      this.player = new Player({
        canvas,
        manualRender: true,
        pixelRatio: 2,
        env: 'editor',
        renderOptions: {
          willCaptureImage: true,
        },
      });
      this.playerContext = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    }

    return this.player;
  }

  /**
   * Release resources of the screenshot player.
   */
  dispose (): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.releaseIdlePlayer();
  }

  /** When the queue and batch are finished, release the Player. After the Player is destroyed, only wait for the in-progress tasks to finish. */
  private releaseIdlePlayer (): void {
    if (!this.lastJob && (this.disposed || this.activeBatches === 0)) {
      this.disposePlayer();
    }
  }

  /** Effects treat the canvas as belonging to the caller, and the screenshot renderer is responsible for releasing the WebGL context. */
  private disposePlayer (): void {
    const player = this.player;
    const context = this.playerContext;

    this.player = undefined;
    this.playerContext = null;
    try {
      player?.dispose();
    } finally {
      if (context && !context.isContextLost()) {
        context.getExtension('WEBGL_lose_context')?.loseContext();
      }
    }
  }

  /** Tasks that were disposed during the disposal period are rejected. */
  private assertActive (): void {
    if (this.disposed) {
      throw new Error('[ScreenshotRenderer] Cannot generate after dispose.');
    }
  }

  /**
   * Normalize the Effects array to CSS rgba color.
   * @param background Normalize RGBA
   */
  private toCssColor (background: spec.vec4): string {
    /**
     * Limit the color components to the valid range.
     * @param value Limit the number of color components to 0..1.
     * @returns Limited normalization of color components
     */
    const normalize = (value: number): number => Number.isFinite(value) ? clamp(value, 0, 1) : 0;
    const [red, green, blue, alpha] = background;

    return `rgba(${Math.round(normalize(red) * 255)}, ${Math.round(normalize(green) * 255)}, ${Math.round(normalize(blue) * 255)}, ${normalize(alpha)})`;
  }

  /**
   * Draw the complete image into the target rectangle using the `contain` mode, preserving the background color for the remaining area.
   * @param ctx 2D Drawing Context
   * @param img source canvas
   * @param x set the left top x position
   * @param y set the target to the top-left corner y
   * @param width Target width
   * @param height The target is high.
   * @param offsetY Align the anchor vertically, 0 represents the top, 0.5 represents the center.
   */
  private drawImageContain (
    ctx: CanvasRenderingContext2D,
    img: HTMLCanvasElement,
    x: number,
    y: number,
    width: number,
    height: number,
    offsetY: number,
  ): void {
    const scale = Math.min(width / img.width, height / img.height);
    const targetWidth = img.width * scale;
    const targetHeight = img.height * scale;
    const targetX = x + (width - targetWidth) / 2;
    const targetY = y + (height - targetHeight) * offsetY;

    ctx.drawImage(img, targetX, targetY, targetWidth, targetHeight);
  }

  /**
   * Draw the image to the target rectangle using the cover mode (maintain aspect ratio and clip any overflow).
   * @param ctx 2D Drawing Context
   * @param img Source image
   * @param x set the left top x position
   * @param y set the target to the top-left corner y
   * @param w Target width
   * @param h The target is high.
   * @param offsetX Source crop anchor point 0-1, default 0.5
   * @param offsetY Set the vertical anchor point to 0.0 to 1.0, default is 0.5.
   * @param sourceRect Source image cropping with default integer dimensions.
   */
  drawImageCover (
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement,
    x: number,
    y: number,
    w: number,
    h: number,
    offsetX?: number,
    offsetY?: number,
    sourceRect?: { left: number; top: number; width: number; height: number },
  ): void {
    if (arguments.length === 2) {
      x = y = 0;
      w = ctx.canvas.width;
      h = ctx.canvas.height;
    }

    // 1. Normalize and clip anchor points and source boundaries.
    offsetX = typeof offsetX === 'number' ? clamp(offsetX, 0, 1) : 0.5;
    offsetY = typeof offsetY === 'number' ? clamp(offsetY, 0, 1) : 0.5;

    sourceRect ??= {
      left: 0,
      top: 0,
      width: img instanceof HTMLVideoElement ? img.videoWidth : img.width,
      height: img instanceof HTMLVideoElement ? img.videoHeight : img.height,
    };
    const iw = sourceRect.width,
      ih = sourceRect.height,
      r = Math.min(w / iw, h / ih);
    let nw = iw * r,   // The scaled width
      nh = ih * r,   // The scaled height.
      ar = 1;

    // 2. Scale to cover the target area completely.
    if (nw < w) {
      ar = w / nw;
    }
    if (Math.abs(ar - 1) < 1e-14 && nh < h) {
      ar = h / nh;
    }
    nw *= ar;
    nh *= ar;

    // 3. Clip and draw the source image based on the specified anchor point.
    const cw = Math.max(iw / (nw / w), 0);
    const ch = Math.max(ih / (nh / h), 0);
    const cx = Math.min((iw - cw) * offsetX, iw);
    const cy = Math.min((ih - ch) * offsetY, ih);

    ctx.drawImage(img, cx + sourceRect.left, cy + sourceRect.top, cw, ch, x, y, w, h);
  }
}
