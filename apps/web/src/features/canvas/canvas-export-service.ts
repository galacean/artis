/**
 * Canvas item export service implementation.
 *
 * Receive an Artis instance reference (injected at construction) and use `artis.screenshot` / `artis.operations`
 * for screenshots, media transcoding, and downloads. Callers invoke the corresponding kind method; the service does not access a singleton.
 * The caller handles UI triggers and permission checks; keep the service testable and each operation centralized.
 */
import type { Artis, ItemSchema } from '@galacean/artis';
import { ArtisItemType } from '@galacean/artis';
import { Exporter } from '@galacean/export-media';
import type { ExportMediaInitOptions } from '@galacean/export-media';
import JSZip from 'jszip';
import { translate as t, LocalizedError } from '../../shared/i18n';
import {
  IMAGE_MIME,
  PSD_MIME,
  VIDEO_MEDIA_TYPE,
  VIDEO_MIME,
  ZIP_MIME,
  getExportKind,
  getOriginalEffectURL,
  getOriginalImageURL,
  getOriginalVideoURL,
  guessFileName,
  inferExtension,
  inferImageFormatFromURL,
  recommendImageFormat,
  recommendVideoFormat,
  resolveExportSize,
} from './canvas-export-model';
import type {
  BatchExportOptions,
  CanvasExportTask,
  ImageExportFormat,
  ImageExportOptions,
  PsdExportOptions,
  VideoExportFormat,
  VideoExportOptions,
} from './canvas-export-model';
import { exportPsdBlob } from './canvas-psd-export';
import type { PsdLayerDescriptor } from './canvas-psd-export';

/** Result of a single export. */
export type ExportResult = {
  /** Filename including extension. */
  fileName: string;
  /** MIME type. */
  mime: string;
  /** Blob contents. */
  blob: Blob;
}

export type ExportFile = Pick<ExportResult, 'fileName' | 'blob'>
export type ExportJobContext = {
  onProgress: (value: number) => void;
  shouldCancel: () => boolean;
}
export type ExportJob = (context: ExportJobContext) => Promise<ExportFile[]>

export class ExportCancelledError extends Error {
  constructor () {
    super(t('canvas:canvasExportService.exportCanceled'));
    this.name = 'ExportCancelledError';
  }
}

export async function executeExportJobs (
  jobs: ExportJob[],
  options: Pick<BatchExportOptions, 'onProgress' | 'shouldCancel'> = {},
): Promise<ExportFile[]> {
  const files: ExportFile[] = [];
  const shouldCancel = options.shouldCancel ?? (() => false);

  for (const [index, job] of jobs.entries()) {
    if (shouldCancel()) {
      throw new ExportCancelledError();
    }
    try {
      files.push(...await job({
        shouldCancel,
        onProgress: value => options.onProgress?.((index + Math.min(1, Math.max(0, value))) / jobs.length),
      }));
    } catch (error) {
      if (shouldCancel()) {
        throw new ExportCancelledError();
      }
      throw error;
    }
    if (shouldCancel()) {
      throw new ExportCancelledError();
    }
    options.onProgress?.((index + 1) / jobs.length);
  }

  return files;
}

export function createCanvasExportJob (service: Pick<CanvasExportService, 'dispatch'>, task: CanvasExportTask): ExportJob {
  return async context => [await service.dispatch(task.kind === 'video' ? {
    ...task,
    options: {
      ...task.options,
      shouldCancel: () => context.shouldCancel() || Boolean(task.options.shouldCancel?.()),
      onProgress: value => {
        task.options.onProgress?.(value);
        context.onProgress(value);
      },
    },
  } : task)];
}

const DEFAULT_QUALITY = 0.92;
const DEFAULT_FPS = 30;

/** Trigger a browser download. */
export function triggerDownload (fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  let queued = false;

  try {
    const link = document.createElement('a');

    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    // The browser starts the download asynchronously after click(). Releasing
    // the object URL in the same task can leave larger files (such as PSDs)
    // with no data to download.
    globalThis.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 0);
    queued = true;
  } finally {
    // If creating or clicking the link fails, do not leak the object URL.
    // Successful clicks are revoked by the deferred cleanup above.
    if (!queued) {
      URL.revokeObjectURL(url);
    }
  }
}

/** Fetch a URL resource as a Blob, preferring direct downloads of original project assets. */
export async function fetchBlob (url: string): Promise<Blob> {
  const response = await fetch(url, { mode: 'cors' });

  if (!response.ok) {
    throw new LocalizedError('canvas:canvasExportService.resourceDownloadFailed', { value1: response.status, value2: url });
  }

  return response.blob();
}

/** Load a base64 data URL or image URL as an HTMLImageElement. */
function loadImage (src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();

    image.crossOrigin = 'anonymous';
    image.onload = () => {
      resolve(image);
    };
    image.onerror = () => {
      reject(new LocalizedError('canvas:canvasExportService.imageLoadingFailed', { value1: src }));
    };
    image.src = src;
  });
}

/** Transcode a PNG data URL / URL to a Blob of the requested format, optionally scaled to customSize. */
async function transcodeImage (
  source: string,
  format: ImageExportFormat,
  quality: number,
  customSize?: { width: number; height: number } | null,
): Promise<Blob> {
  const image = await loadImage(source);
  const targetWidth = customSize?.width ?? image.naturalWidth;
  const targetHeight = customSize?.height ?? image.naturalHeight;
  const canvas = document.createElement('canvas');

  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Canvas 2D context unavailable.');
  }
  // JPEG does not support transparency, so composite transparent areas onto white; preserve transparency in other formats.
  if (format === 'jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
  }
  ctx.drawImage(image, 0, 0, image.naturalWidth, image.naturalHeight, 0, 0, targetWidth, targetHeight);

  return canvasToBlob(canvas, format, quality);
}

/** Export asynchronously to a Blob through canvas, accounting for browser differences. */
function canvasToBlob (canvas: HTMLCanvasElement, format: ImageExportFormat, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new LocalizedError('canvas:canvasExportService.canvasToblobFailedFormat', { value1: format }));
        }
      },
      IMAGE_MIME[format],
      format === 'png' ? undefined : quality,
    );
  });
}

/** Export service. */
export class CanvasExportService {
  /** @internal Injected Artis instance reference. */
  private readonly artis: Artis;
  /** Constructing Exporter loads encoders, so defer creation until the first transcode. */
  private exporter?: Exporter;
  private disposed = false;
  private exportingVideo = false;

  /**
   * Constructor: inject the Artis instance reference without accessing a singleton.
   * @param artis Artis instance held by the current canvas.
   */
  constructor (artis: Artis) {
    this.artis = artis;
  }

  /** Dispose of the media exporter and its internal runtime resources. */
  dispose (): void {
    this.disposed = true;
    this.exporter?.dispose();
  }

  /** Read the item schema for export parameter fallback. */
  getSchema (id: string): ItemSchema | undefined {
    return this.artis.operations.getItemSchema(id);
  }

  /** Recommend the default image export format by item type. */
  recommendImageFormat (schema: ItemSchema): ImageExportFormat {
    return recommendImageFormat(schema);
  }

  /** Recommend the default video export format by item type. */
  recommendVideoFormat (schema: ItemSchema): VideoExportFormat {
    return recommendVideoFormat(schema);
  }

  /** Infer the item's export capability category. */
  getExportKind (schema: ItemSchema) {
    return getExportKind(schema);
  }

  /**
   * Estimate the item's natural export size (matching native screenshot/composition resolution) to populate
   * default custom width and height in the export dialog. Images/text/cards/generators use their pixel bounding boxes; groups use
   * the union of visible children's pixel bounds. If assets are not ready or absent, fall back to schema.property.width/height.
   * @returns Fields are undefined when their dimensions cannot be determined
   */
  getNaturalSize (schema: ItemSchema | ItemSchema[]): { width?: number; height?: number } {
    const property = (Array.isArray(schema) ? undefined : schema.property) as { width?: number; height?: number } | undefined;
    const fallback = { width: property?.width, height: property?.height };
    const schemas = Array.isArray(schema) ? schema : [schema];

    try {
      const ids = schemas.flatMap(item => {
        if (!item.id || item.visible === false) {
          return [];
        }

        return item.type === ArtisItemType.GROUP ? this.visibleChildIds(item.id) : [item.id];
      });

      if (ids.length === 0) {
        return fallback;
      }
      const box = this.artis.operations.getUnionPixelBox(ids);

      if (!box.isEmpty()) {
        return {
          width: Math.max(1, Math.round(Math.abs(box.max.x - box.min.x))),
          height: Math.max(1, Math.round(Math.abs(box.max.y - box.min.y))),
        };
      }
    } catch {
      // Fall back to schema dimensions when pixel bounds are unavailable so dialog rendering never fails.
    }

    return fallback;
  }

  /**
   * Capture a single canvas item as an image, including shapes, pen paths, and artboards.
   * @param id Item ID
   * @param opts Image export parameters
   * @returns Export result containing the Blob and filename
   */
  async exportImage (id: string, opts: ImageExportOptions): Promise<ExportResult> {
    const schema = this.assertSchema(id);
    const originalURL = getOriginalImageURL(schema);
    const format = opts.format;
    const quality = opts.quality ?? DEFAULT_QUALITY;
    const customSize = this.resolveImageSize(schema, opts.customSize);
    const baseName = guessFileName(schema, 'image');

    // Prefer original-format passthrough: fetch original project bytes only for lossless PNG without a custom size to avoid
    // unnecessary screenshotting and toBlob re-encoding. JPEG/WebP include quality settings and must be re-encoded through Canvas
    // for those settings to take effect. Exporting to a different format also requires re-encoding.
    if (originalURL && !customSize && format === 'png' && inferImageFormatFromURL(originalURL) === format) {
      const blob = await fetchBlob(this.artis.resources.resolve(originalURL));

      return { fileName: `${baseName}.${extendedSuffix(format)}`, mime: IMAGE_MIME[format], blob };
    }

    // Otherwise transcode through ScreenshotService + Canvas.
    const shot = await this.artis.screenshot.generateByItemIds(id, { time: 0 });

    if (!shot) {
      throw new LocalizedError('canvas:canvasExportService.screenshotFailed', { value1: id });
    }
    const blob = await transcodeImage(shot, format, quality, customSize);

    return { fileName: `${baseName}.${extendedSuffix(format)}`, mime: IMAGE_MIME[format], blob };
  }

  /**
   * Export ordinary groups as a merged image: capture visible children together, then transcode.
   * @param groupId Group item ID
   * @param opts Image export parameters
   */
  async exportGroupAsImage (groupId: string, opts: ImageExportOptions): Promise<ExportResult> {
    const schema = this.assertSchema(groupId);

    if (schema.type !== ArtisItemType.GROUP) {
      throw new LocalizedError('canvas:canvasExportService.exportgroupasimageOnlySupportsGroupElements');
    }
    const visibleChildIds = this.visibleChildIds(groupId);

    if (visibleChildIds.length === 0) {
      throw new LocalizedError('canvas:canvasExportService.thereAreNoVisibleSubItemsUnder');
    }
    const customSize = this.resolveImageSize(schema, opts.customSize);
    const shot = await this.artis.screenshot.generateByItemIds(visibleChildIds, { time: 0 });

    if (!shot) {
      throw new LocalizedError('canvas:canvasExportService.groupingAndMergingScreenshotsFailed');
    }
    const blob = await transcodeImage(shot, opts.format, opts.quality ?? DEFAULT_QUALITY, customSize);
    const baseName = guessFileName(schema, 'group');

    return { fileName: `${baseName}.${extendedSuffix(opts.format)}`, mime: IMAGE_MIME[opts.format], blob };
  }

  async exportMergedImage (ids: string[], opts: ImageExportOptions): Promise<ExportResult> {
    const visibleIds: string[] = [];
    const collect = (id: string): void => {
      const schema = this.assertSchema(id);

      if (schema.visible === false) {
        return;
      }
      if (schema.type === ArtisItemType.GROUP) {
        for (const childId of this.artis.operations.getChildrenIds(id)) {
          collect(childId);
        }
      } else if (!visibleIds.includes(id)) {
        visibleIds.push(id);
      }
    };

    ids.forEach(collect);
    if (visibleIds.length === 0) {
      throw new LocalizedError('canvas:canvasExportService.thereAreNoVisibleDerivedElements');
    }
    const shot = await this.artis.screenshot.generateByItemIds(visibleIds, { time: 0 });

    if (!shot) {
      throw new LocalizedError('canvas:canvasExportService.failedToMergeScreenshots');
    }
    const customSize = this.resolveImageSize(visibleIds.map(id => this.assertSchema(id)), opts.customSize);
    const blob = await transcodeImage(shot, opts.format, opts.quality ?? DEFAULT_QUALITY, customSize);

    return { fileName: `merged.${extendedSuffix(opts.format)}`, mime: IMAGE_MIME[opts.format], blob };
  }

  async exportVideoPoster (id: string): Promise<ExportResult> {
    const schema = this.assertSchema(id);

    if (schema.type !== ArtisItemType.VIDEO) {
      throw new LocalizedError('canvas:canvasExportService.onlyVideoSupportsCoverExport');
    }
    const shot = await this.artis.screenshot.generateByItemIds(id, { time: 0 });

    if (!shot) {
      throw new LocalizedError('canvas:canvasExportService.videoCoverScreenshotFailed');
    }
    const blob = await transcodeImage(shot, 'jpeg', DEFAULT_QUALITY);

    return { fileName: `${guessFileName(schema, 'video')}.jpeg`, mime: IMAGE_MIME.jpeg, blob };
  }

  /**
   * Export a single video item (MP4 / GIF).
   * @param id Video item ID
   * @param opts Video export parameters
   */
  async exportVideo (id: string, opts: VideoExportOptions): Promise<ExportResult> {
    resolveExportSize({}, { mode: 'custom', width: opts.width, height: opts.height });
    if (this.exportingVideo) {
      throw new LocalizedError('canvas:canvasExportService.thereIsAlreadyVideoExportTaskWait');
    }
    if (opts.shouldCancel?.()) {
      throw new LocalizedError('canvas:canvasExportService.exportCanceled');
    }
    const schema = this.assertSchema(id);
    const baseName = guessFileName(schema, 'video');
    const originalURL = getOriginalVideoURL(schema);
    const mime = VIDEO_MIME[opts.format];
    const suffix = opts.format;
    const fps = opts.fps ?? DEFAULT_FPS;
    const property = schema.property as { width?: number; height?: number } | undefined;
    const isNaturalSize = Boolean(
      property?.width
      && property?.height
      && opts.width === property.width
      && opts.height === property.height,
    );

    // Prefer original-format download: fetch the project resource directly for MP4 ↔ MP4.
    // When resized dimensions are supplied, transcode so the original download cannot bypass resizing.
    if (originalURL && isNaturalSize && !opts.shouldCancel?.() && inferExtension(originalURL) === suffix) {
      const blob = await fetchBlob(this.artis.resources.resolve(originalURL));

      if (opts.shouldCancel?.()) {
        throw new LocalizedError('canvas:canvasExportService.exportCanceled');
      }

      return { fileName: `${baseName}.${suffix}`, mime, blob };
    }

    this.exportingVideo = true;
    try {
      const artis = this.artis;
      const scene = await artis.screenshot.createSceneByItemIds(id);

      if (!scene) {
        throw new LocalizedError('canvas:canvasExportService.exportSceneCreationFailed', { value1: id });
      }

      if (this.disposed || opts.shouldCancel?.()) {
        throw new LocalizedError('canvas:canvasExportService.exportCanceled');
      }
      const exportOptions: ExportMediaInitOptions = {
        mediaType: VIDEO_MEDIA_TYPE[opts.format],
        isOutputBuffer: true,
      };

      if (this.exporter) {
        this.exporter.setOptions(exportOptions);
      } else {
        this.exporter = new Exporter(exportOptions);
      }
      const exporter = this.exporter;
      const taskParams = [
        {
          scene,
          size: [opts.width, opts.height] as [number, number],
          fps,
          folderName: baseName,
          name: baseName,
          loop: opts.format === 'gif',
          audioEnable: opts.format === 'mp4',
        },
      ];
      const completion = waitExporterOnce(exporter, opts.onProgress);

      void exporter.onExport(taskParams);

      // Poll for cancellation.
      let cancelled = false;
      const cancelTimer = window.setInterval(() => {
        if (opts.shouldCancel?.() && !cancelled) {
          cancelled = true;
          exporter.onCancel();
        }
      }, 300);

      try {
        const result = await completion;

        if (!result.success) {
          throw new Error(cancelled ? t('canvas:canvasExportService.exportCanceled') : t('canvas:canvasExportService.videoExportFailed'));
        }
        const buffer = Array.isArray(result.buffers) ? result.buffers[0] : undefined;

        if (!buffer) {
          throw new LocalizedError('canvas:canvasExportService.videoExportDoesNotGenerateData');
        }
        if (opts.shouldCancel?.()) {
          throw new LocalizedError('canvas:canvasExportService.exportCanceled');
        }
        const blob = new Blob([buffer as unknown as BlobPart], { type: mime });

        return { fileName: `${baseName}.${suffix}`, mime, blob };
      } finally {
        window.clearInterval(cancelTimer);
      }
    } finally {
      this.exportingVideo = false;
    }
  }

  /** Export an animation item by downloading the original project GE file directly. */
  async exportEffect (id: string): Promise<ExportResult> {
    const schema = this.assertSchema(id);
    const url = getOriginalEffectURL(schema);

    if (!url) {
      throw new LocalizedError('canvas:canvasExportService.animationElementsAreNotAssociatedWithGe', { value1: id });
    }
    const blob = await fetchBlob(this.artis.resources.resolve(url));
    const baseName = guessFileName(schema, 'effect');

    return { fileName: `${baseName}.json`, mime: 'application/json', blob };
  }

  /** Export a group to PSD, with each visible child as a bitmap layer. */
  async exportPsd (groupId: string, opts: PsdExportOptions = {}): Promise<ExportResult> {
    const schema = this.assertSchema(groupId);

    if (schema.type !== ArtisItemType.GROUP) {
      throw new LocalizedError('canvas:canvasExportService.exportpsdOnlySupportsGroupElements');
    }
    const blob = await this.exportRegularGroupPsd(schema, opts);

    return { fileName: `${opts.fileName ?? guessFileName(schema, 'psd-export')}.psd`, mime: PSD_MIME, blob };
  }

  /**
   * Export items individually in a batch and bundle them into a zip.
   * @param entries Entries to export
   * @param opts Archive options
   */
  async exportBatch (tasks: CanvasExportTask[], opts: BatchExportOptions = {}): Promise<ExportResult> {
    if (tasks.length === 0) {
      throw new LocalizedError('canvas:canvasExportService.batchExportRequiresAtLeastOneEntry');
    }
    const zip = new JSZip();
    const files = await executeExportJobs(tasks.map(task => createCanvasExportJob(this, task)), {
      shouldCancel: opts.shouldCancel,
      onProgress: value => opts.onProgress?.(value * tasks.length / (tasks.length + 1)),
    });

    files.forEach((file, index) => zip.file(`${(index + 1).toString().padStart(3, '0')}-${file.fileName}`, file.blob));
    if (opts.shouldCancel?.()) {
      throw new LocalizedError('canvas:canvasExportService.exportCanceled');
    }
    const blob = await zip.generateAsync({ type: 'blob' });

    if (opts.shouldCancel?.()) {
      throw new ExportCancelledError();
    }
    opts.onProgress?.(1);

    return { fileName: `${opts.zipName ?? 'exports'}.zip`, mime: ZIP_MIME, blob };
  }

  /**
   * Dispatch export based on item type.
  * @param task Task with a resolved export method and options
   */
  async dispatch (task: CanvasExportTask): Promise<ExportResult> {
    if (task.kind === 'merged-image') {
      return this.exportMergedImage(task.ids, task.options);
    }
    const { schema } = task;
    const id = schema.id;
    const kind = getExportKind(schema);

    if (!id
      || (task.kind === 'image' && kind !== 'image' && kind !== 'group')
      || ((task.kind === 'video' || task.kind === 'poster') && kind !== 'video')
      || (task.kind === 'effect' && kind !== 'effect')
      || (task.kind === 'psd' && kind !== 'group')) {
      throw new LocalizedError('canvas:canvasExportService.elementDoesNotSupportThisExportMethod', { value1: schema.type, value2: task.kind });
    }

    switch (task.kind) {
      case 'image':
        return kind === 'group'
          ? this.exportGroupAsImage(id, task.options)
          : this.exportImage(id, task.options);
      case 'video':
        return this.exportVideo(id, task.options);
      case 'poster':
        return this.exportVideoPoster(id);
      case 'effect':
        return this.exportEffect(id);
      case 'psd':
        return this.exportPsd(id, task.options);
    }
  }

  // — internals —

  /** Assert that the item exists and return its schema. */
  private assertSchema (id: string): ItemSchema {
    const schema = this.artis.operations.getItemSchema(id);

    if (!schema) {
      throw new LocalizedError('canvas:canvasExportService.elementDoesNotExist', { value1: id });
    }

    return schema;
  }

  private resolveImageSize (schema: ItemSchema | ItemSchema[], custom: ImageExportOptions['customSize']): { width: number; height: number } | null {
    return custom ? resolveExportSize(this.getNaturalSize(schema), { mode: 'custom', ...custom }) : null;
  }

  /** Get visible child IDs, excluding hidden child layers. */
  private visibleChildIds (groupId: string): string[] {
    const childIds = this.artis.operations.getChildrenIds(groupId);

    return childIds.filter(childId => {
      const schema = this.artis.operations.getItemSchema(childId);

      return schema?.visible !== false;
    });
  }

  /**
   * Capture each visible leaf item as a PSD bitmap layer.
   */
  private async exportRegularGroupPsd (schema: ItemSchema, opts: PsdExportOptions): Promise<Blob> {
    const groupId = schema.id ?? '';
    const leafIds = this.visiblePsdLeafIds(groupId);

    if (leafIds.length === 0) {
      throw new LocalizedError('canvas:canvasExportService.thereAreNoVisibleSubItemsUnder');
    }

    const canvasBox = this.artis.operations.getUnionPixelBox(leafIds);

    if (canvasBox.isEmpty()) {
      throw new LocalizedError('canvas:canvasExportService.unableToCalculateGroupedLayerExtent');
    }
    const left = canvasBox.min.x;
    const top = canvasBox.min.y;
    const layers = await Promise.all(leafIds.map(async (id, index): Promise<PsdLayerDescriptor> => {
      const child = this.assertSchema(id);
      const shot = await this.artis.screenshot.generateByItemIds(id, { time: 0 });

      if (!shot) {
        throw new LocalizedError('canvas:canvasExportService.groupingSubItemScreenshotsFailed', { value1: id });
      }
      const box = this.artis.operations.getUnionPixelBox([id]);

      if (box.isEmpty()) {
        throw new LocalizedError('canvas:canvasExportService.unableToCalculateGroupingSubitemRange', { value1: id });
      }

      return {
        name: child.name ?? id,
        url: shot,
        bbox: [box.min.x - left, box.min.y - top, box.max.x - left, box.max.y - top],
        z_index: index,
      };
    }));

    return exportPsdBlob(layers, opts);
  }

  /** Collect visible leaf items from the group to avoid writing empty Group nodes as empty PSD layers. */
  private visiblePsdLeafIds (groupId: string): string[] {
    const result: string[] = [];
    const visited = new Set<string>();
    const visit = (id: string): void => {
      if (visited.has(id)) {
        return;
      }
      visited.add(id);
      const child = this.artis.operations.getItemSchema(id);

      if (!child || child.visible === false) {
        return;
      }
      if (child.type === ArtisItemType.GROUP) {
        this.artis.operations.getChildrenIds(id).forEach(visit);
      } else {
        result.push(id);
      }
    };

    this.artis.operations.getChildrenIds(groupId).forEach(visit);

    return result;
  }
}

/**
 * Wait for one Exporter `complete` event and return its success and buffers state.
 * @param exporter Artis Exporter instance
 * @param onProgress Transcoding progress callback
 */
type AnyFileBuffer = ArrayBuffer | Uint8Array

/**
 * Wait for one Exporter `complete` event and return its success and buffers state.
 * @param exporter Artis Exporter instance
 * @param onProgress Transcoding progress callback
 */
function waitExporterOnce (
  exporter: Exporter,
  onProgress?: (value: number) => void,
): Promise<{ success: boolean; buffers: AnyFileBuffer[] | undefined }> {
  return new Promise(resolve => {
    const progress = (value: number): void => onProgress?.(value);

    if (onProgress) {
      exporter.on('progress', progress);
    }
    const complete = (success: boolean, _infos: unknown, buffers: unknown): void => {
      exporter.off('complete', complete);
      if (onProgress) {
        exporter.off('progress', progress);
      }
      const normalized = Array.isArray(buffers)
        ? (buffers as readonly unknown[]).map((item): AnyFileBuffer | undefined =>
          item instanceof ArrayBuffer || item instanceof Uint8Array ? item : undefined)
        : undefined;
      const filtered = normalized !== undefined
        ? normalized.filter((item): item is AnyFileBuffer => item !== undefined)
        : undefined;

      resolve({ success, buffers: filtered });
    };

    exporter.on('complete', complete);
  });
}

/** Map format → filename extension (PNG / JPEG / WebP). */
function extendedSuffix (format: ImageExportFormat): string {
  return format === 'jpeg' ? 'jpg' : format;
}
