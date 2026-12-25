import type { spec } from '../../shared';
import { ScreenshotRenderer } from './screenshot-renderer';
import { isCardItem, type CardItem } from '../../core';
import { deepClone } from '../../utils';
import type { CardScreenshotOptions, ImageExportResult, ScreenshotOptions, ScreenshotSceneOptions, ScreenshotRenderOptions, ScreenshotServiceOptions } from './types';

/** Generate independent screenshot snapshots from an element collection. */
export class ScreenshotService {
  private readonly renderer = new ScreenshotRenderer();
  private disposed = false;

  /**
   * Receive the necessary element queries, scene assembly, and HTML card grid capabilities.
   * @internal
   * @param options Element querying, IOPlugin access, and HTML card grid capabilities.
   */
  constructor (private readonly options: ScreenshotServiceOptions) {}

  /**
   * Reuse a Discreet Player across batches, supporting waiting for multiple screenshots. Callbacks settle when the queue is idle and the Player is released.
   * @param operation Perform batch operations using the current screenshot service.
   * @returns Batch operation results
   */
  withBatch<T> (operation: () => T | Promise<T>): Promise<T> {
    return this.renderer.withBatch(operation);
  }

  /**
   * Capture a PNG in card coordinates before scene rotation, cropping, or background compositing.
   * @param id ID of the mounted card.
   * @param options Pixel ratio, temporary style, capture mode, and failure handling.
   * @returns A PNG data URL or undefined for an invalid or unavailable card.
   */
  async captureCard (
    id: string,
    options: CardScreenshotOptions = {},
  ): Promise<string | undefined> {
    this.assertActive();
    const item = this.options.item.getArtisItem(id);

    if (!isCardItem(item)) { return; }

    return this.captureCardItem(item, options);
  }

  private async captureCardItem (item: CardItem, options: CardScreenshotOptions): Promise<string | undefined> {
    const scene = this.options.getCurrentScene();
    const { width, height } = item.property;
    const image = await this.options.htmlCard.rasterize(item.id, {
      width, height,
      pixelRatio: options.cardPixelRatio ?? 2,
      captureStyle: options.cardCaptureStyle,
      captureMode: options.cardCaptureMode,
    });

    this.assertActiveScene(scene);
    if (image != null && image !== '') { return image; }
    if (options.onCardCaptureFailure === 'placeholder') { return cardPlaceholder(width, height); }
  }

  /**
   * Create a JSONScene that is independent of the element ID.
   * @param ids element ID or array of element IDs
   * @param options The scene dimensions are aligned with the HTML Card grid options.
   * @returns A JSONScene that can be rendered independently; returns `undefined` when there are no valid elements or if the card grid fails.
   */
  async createSceneByItemIds (
    ids: string | string[],
    options: ScreenshotSceneOptions = {},
  ): Promise<spec.JSONScene | undefined> {
    this.assertActive();
    const currentScene = this.options.getCurrentScene();
    const inputIds = Array.isArray(ids) ? ids : [ids];
    const itemIds = this.options.item.collectItemsWithChildren(inputIds);

    if (itemIds.length === 0) {
      return undefined;
    }

    const itemSnapshotUrls = new Map<string, string>();

    for (const id of itemIds) {
      const item = this.options.item.getArtisItem(id);

      if (!isCardItem(item)) {
        continue;
      }
      const imageUrl = await this.captureCardItem(item, options);

      this.assertActiveScene(currentScene);
      if (imageUrl == null || imageUrl === '') {
        return undefined;
      }
      itemSnapshotUrls.set(item.id, imageUrl);
    }

    const availableIds = new Set(itemIds);

    return this.options.getIOPlugin().createSceneByItemIds(inputIds.filter(id => availableIds.has(id)), {
      itemSnapshotUrls,
      sceneSize: options.sceneSize,
    });
  }

  /**
   * Convert an existing JSONScene to a PNG data URL.
   * @param scene Render the JSONScene
   * @param options scene size, output size, adaptation mode, time, background color
   * @returns Get the URL of the PNG data.
   */
  generateScene (
    scene: spec.JSONScene,
    options: ScreenshotRenderOptions = {},
  ): Promise<string> {
    return this.renderer.enqueue(render => {
      const generate = (): Promise<string> => render(
        this.options.resolveSceneResources?.(scene) ?? scene,
        options,
      );

      return this.options.runWithHostSuspended?.(generate) ?? generate();
    });
  }

  /**
   * Create a local scene based on an element ID and generate a PNG data URL directly.
   *
   * This is the recommended entry point for taking a screenshot of a regular element, equivalent to calling it sequentially.
   * The `{@link createSceneByItemIds}` method is equivalent to the `{@link generateScene}` method.
   *
   * @param ids element ID or array of element IDs
   * @param options scene size, output size, adaptation mode, time, background color, card pixel ratio
   * @returns PNG data URL; `undefined` for no valid items or failed HTML Card rasterization
   */
  generateByItemIds (
    ids: string | string[],
    options: ScreenshotOptions = {},
  ): Promise<string | undefined> {
    return this.withBatch(async () => {
      const scene = await this.createSceneByItemIds(ids, options);

      return scene && this.generateScene(scene, options);
    });
  }

  /**
   * Each group of elements is synthesized into a PNG, and the same batch is reused for the off-screen Player. The batch is paused when the scene changes or when the service is destroyed.
   *
   * - Export a picture using `'a'` or `['a', 'b']`.
   * - [['a'], ['b']] exports two images.
   * - `[['a', 'b'], ['c', 'd']]` exports two composite images.
   *
   * @param groups Item ID, IDs for one image, or image-grouped ID lists; omission exports current-scene items separately, while an empty array exports nothing
   * @param options Each screenshot uses the output options.
   * @returns Return `no-image` if the input array is empty. Otherwise, return `missing-item` if there are missing elements in the array.
   */
  async generateBatchByItemGroups (
    groups?: string | readonly string[] | readonly (readonly string[])[],
    options: ScreenshotOptions = {},
  ): Promise<ImageExportResult[]> {
    this.assertActive();
    const currentScene = this.options.getCurrentScene();
    const targets = groups === undefined ? undefined : this.readExportGroups(groups);
    const captureOptions = deepClone(options);

    // Solidify the explicit grouping, but read the list of elements to be exported after the write operation completes.
    await this.options.waitForPendingWrites();
    this.assertActiveScene(currentScene);
    const outputGroups = targets ?? this.options.getItemIds().map(id => [id]);

    return this.withBatch(async () => {
      const results: ImageExportResult[] = [];

      for (const itemIds of outputGroups) {
        if (itemIds.some(id => !this.options.item.getArtisItem(id))) {
          results.push({ itemIds, ok: false, reason: 'missing-item' });
          continue;
        }
        try {
          const dataUrl = await this.generateByItemIds(itemIds, captureOptions);

          results.push(dataUrl?.startsWith('data:image/png;base64,') === true
            ? { itemIds, ok: true, dataUrl }
            : { itemIds, ok: false, reason: 'no-image' });
        } catch (error) {
          results.push({ itemIds, ok: false, reason: 'capture-failed', error });
        }
        this.assertActiveScene(currentScene);
      }

      return results;
    });
  }

  /** Wait for write to be validated and copy the group. @param input The screenshot target provided by the caller. */
  private readExportGroups (input: unknown): string[][] {
    if (typeof input === 'string') {
      return [[input]];
    }
    if (!Array.isArray(input)) {
      throw new TypeError('[ScreenshotService] Expected an item ID, a list of IDs or groups of IDs.');
    }
    const groups: unknown[] = typeof input[0] === 'string' ? [input] : input;

    return Array.from(groups, group => {
      const ids = Array.isArray(group) ? Array.from<unknown>(group) : undefined;

      if (!ids || !ids.every(id => typeof id === 'string')) {
        throw new TypeError('[ScreenshotService] Each group must be a string array.');
      }

      return ids;
    });
  }

  /** Release screenshot; re-call safely. */
  dispose (): void {
    this.disposed = true;
    this.renderer.dispose();
  }

  /** Do not read host data after the service is destroyed. */
  private assertActive (): void {
    if (this.disposed) {
      throw new Error('[ScreenshotService] Cannot use after dispose.');
    }
  }

  /** Prevent reading the scene after a transition during an asynchronous screenshot. @param currentScene The scene of the main Player when the screenshot starts. */
  private assertActiveScene (currentScene: spec.JSONScene | undefined): void {
    this.assertActive();
    if (this.options.getCurrentScene() !== currentScene) {
      throw new Error('[ScreenshotService] Active scene changed during capture.');
    }
  }
}

/** Keep the card geometry and stacking order with a font-independent missing-image symbol. */
function cardPlaceholder (width: number, height: number): string | undefined {
  const surface = document.createElement('canvas');
  const scale = 512 / Math.max(width, height, 1);

  surface.width = Math.max(1, Math.round(width * scale));
  surface.height = Math.max(1, Math.round(height * scale));
  const context = surface.getContext('2d');

  if (!context) { return; }
  context.fillStyle = '#e5e7eb';
  context.fillRect(0, 0, surface.width, surface.height);
  context.strokeStyle = '#687182';
  context.lineWidth = 4;
  context.strokeRect(0, 0, surface.width, surface.height);
  context.translate(surface.width / 2, surface.height / 2);
  const unit = Math.min(surface.width, surface.height) / 100;

  context.scale(unit, unit);
  context.lineWidth = 2;
  context.strokeRect(-14, -10, 28, 20);
  context.beginPath();
  context.moveTo(-17, -15);
  context.lineTo(17, 15);
  context.stroke();

  return surface.toDataURL('image/png');
}
