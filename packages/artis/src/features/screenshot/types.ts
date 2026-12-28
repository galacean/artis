import type { spec } from '../../shared';
import type { IOPlugin, ItemService } from '../../core';
import type { HTMLCardService } from '../html-card';

/** @internal BaseArtis injects the Host Capability when assembling the ScreenshotService. */
export type ScreenshotServiceOptions = {
  /** Create a resource loading view for independent input scenarios. */
  resolveSceneResources?: (scene: spec.JSONScene) => spec.JSONScene;
  /** Element queries and container subtree expansion. */
  item: Pick<ItemService, 'getArtisItem' | 'collectItemsWithChildren'>;
  /** Get all IDs of the current scene when exporting per element. */
  getItemIds: () => string[];
  /** Wait for the committed command to be written to the schema, not for a direct schema update. */
  waitForPendingWrites: () => Promise<void>;
  /** Read the current scene of the main Player to identify scene transitions during screenshot capture. */
  getCurrentScene: () => spec.JSONScene | undefined;
  /** Return the IOPlugin for the current scene. */
  getIOPlugin: () => Pick<IOPlugin, 'createSceneByItemIds'>;
  htmlCard: Pick<HTMLCardService, 'rasterize'>;
  /**
   * Render off-screen content during the Host Player's pause.
   * @param operation Off-screen rendering task
   */
  runWithHostSuspended?: <T>(operation: () => Promise<T>) => Promise<T>;
}

/** The unified option for screenshot links. */
export type ScreenshotOptions = {
  /** The scene's logical dimensions are `[width, height]`. If not specified, they are calculated from the scene or the selected element. */
  sceneSize?: [number, number];
  /** Output the pixel dimensions of the image; defaults to the dimensions of the scene. */
  size?: [number, number];
  /** The way to adapt the output size; the default is `cover`, which maintains the aspect ratio and crops the overflowed part. */
  fit?: 'cover' | 'contain';
  /** Content position when dimensions are inconsistent; defaults to `center`. */
  position?: 'center' | 'top';
  /** The screenshot timestamp (in seconds), with a default value of 0. */
  time?: number;
  /** Set the background color to transparent by default. */
  backgroundColor?: spec.vec4;
  /** HTML Card grid with pixel-based aspect ratio, default 2. */
  cardPixelRatio?: number;
  /** Styles applied only during HTML Card rasterization, without writing to the card document. */
  cardCaptureStyle?: string;
  /** Use 'viewport' to capture only the visible area of a card. Defaults to the element layout. */
  cardCaptureMode?: 'viewport';
  /** By default a failed card capture fails the group. Use 'placeholder' to mark the missing card in place. */
  onCardCaptureFailure?: 'fail' | 'placeholder';
}

/** A PNG file generated from a group of elements or the reason for the failure of the group. */
export type ImageExportResult = { itemIds: readonly string[] } & (
  | { ok: true; dataUrl: string }
  | { ok: false; reason: 'missing-item' | 'no-image' }
  | { ok: false; reason: 'capture-failed'; error: unknown }
)

/** Options for creating a screenshot scene from selected items. */
export type ScreenshotSceneOptions = Pick<ScreenshotOptions, 'sceneSize'> & CardScreenshotOptions

/** Options shared by single-card and group captures. */
export type CardScreenshotOptions = Pick<ScreenshotOptions, 'cardPixelRatio' | 'cardCaptureStyle' | 'cardCaptureMode' | 'onCardCaptureFailure'>

/** Options for rendering an existing JSONScene. */
export type ScreenshotRenderOptions = Pick<
  ScreenshotOptions,
  'sceneSize' | 'size' | 'fit' | 'position' | 'time' | 'backgroundColor'
>
