import JSZip from 'jszip';
import { merge } from 'lodash-es';
import type { Extra, Buffer, Extras, Buffers, FileBuffer, ExportParams, ExportStatus, ExportItemParams, ExportMediaInitOptions, ExportMediaItemDownloadInfo } from './types';
import { EventEmitter } from '../compat';
import { logger, downloadBlob } from '../utils';
import { ExportMedia } from './export-media';
import { MEDIA_TYPE, EXPORT_STATUS_MAP } from './const';

const EXPORT_MEDIA_MAP: Record<keyof typeof MEDIA_TYPE, {
  suffix: string;
  error: string;
}> = {
  [MEDIA_TYPE.MP4]:{
    suffix: 'mp4',
    error: 'export mp4 is error',
  },
  [MEDIA_TYPE.GIF]:{
    suffix: 'gif',
    error: 'export gif is error',
  },
  [MEDIA_TYPE.Images]:{
    suffix: 'zip',
    error: 'export Images is error',
  },
  [MEDIA_TYPE.APNG]:{
    suffix: 'apng',
    error: 'export APNG is error',
  },
  [MEDIA_TYPE.WebP]:{
    suffix: 'webp',
    error: 'export WebP is error',
  },
  [MEDIA_TYPE.AlphaMaskVideo]:{
    suffix: 'mp4',
    error: 'export AlphaMaskVideo is error',
  },
  [MEDIA_TYPE.WebM]:{
    suffix: 'webm',
    error: 'export WebM is error',
  },
};

/** Exporter emits progress, single task, and batch completion events. */
export type ExporterEvent = {
  /** The overall progress of the current batch, typically ranging from 0 to 1. */
  'progress': [progress: number];
  /** Task information, success flag, main product, and additional products upon completion of a single task. */
  'done': [item: ExportItemParams | undefined, success: boolean, buffer?: FileBuffer, extra?: FileBuffer | null];
  /** A success marker, task information, primary product set, and secondary product set upon completion of a batch task. */
  'complete': [success: boolean, taskInfos: ExportParams, buffers: Buffers, extras: Extras];
}

/** Batch export of media. Track progress, individual results, and batch results using the `progress`, `done`, and `complete` events. Call `dispose()` after use. */
export class Exporter extends EventEmitter<ExporterEvent> {
  private options: ExportMediaInitOptions;
  private _status: ExportStatus = EXPORT_STATUS_MAP.DEFAULT;
  private exportMedia: ExportMedia;
  private activeExport?: Promise<void>;
  private disposed = false;
  /**
   * Forward the overall export progress.
   * @param progress Overall internal export progress
   */
  private readonly progressHandler = (progress: number): void => {
    this.onExportProgress(progress);
  };
  /**
   * Forward the single task result.
   * @param current Current task
   * @param success is success
   * @param buffer The main product
   * @param extra Additional product
   */
  private readonly doneHandler = (
    current: ExportItemParams | undefined,
    success: boolean,
    buffer: Buffer,
    extra: Extra,
  ): void => {
    this.onExportDone(current, success, buffer, extra);
  };
  /**
   * Forward internal export exceptions.
   * @param error Export exceptions internally
   */
  private readonly errorHandler = (error: unknown): void => {
    this.onExportError(error);
  };

  /**
   * Construct an exporter, save options, and create an internal media export instance.
   * @param options Export the initialization configuration.
   */
  constructor (options: ExportMediaInitOptions) {
    super();
    this.options = options;
    this.exportMedia = new ExportMedia(options);
    this.bindEventBridges();
  }

  /** Rebind the stable reference to the persistent event bridge to handle internal error recovery and cleanup of the listeners. */
  private bindEventBridges (): void {
    this.exportMedia.off('progress', this.progressHandler);
    this.exportMedia.off('done', this.doneHandler);
    this.exportMedia.off('error', this.errorHandler);
    this.exportMedia.on('progress', this.progressHandler);
    this.exportMedia.on('done', this.doneHandler);
    this.exportMedia.on('error', this.errorHandler);
  }

  /**
   * Current export state.
   * @returns Current batch's lifecycle state.
   */
  get status (): ExportStatus {
    return this._status;
  }

  /**
   * Merge the options into the existing configuration for use by subsequent tasks.
   * @throws An exception is thrown when exporting or when the instance is destroyed.
   */
  setOptions (options: Partial<ExportMediaInitOptions>): void {
    if (this.activeExport) {
      throw new Error('[Exporter] Cannot change options while exporting.');
    }
    if (this.disposed) {
      throw new Error('[Exporter] Cannot change options after dispose.');
    }
    const newOptions = merge({}, this.options, options);

    this.options = newOptions;
    this.exportMedia.setOptions(newOptions);
  }

  /**
   * Export the product by grouping it by filename and trigger browser download.
   * @param params Download naming information for each task.
   * @param buffers Buffer collection for the main product
   * @param extras Collection of additional product buffers
   * @remarks Generates ZIP asynchronously but returns `void`; it cannot await browser download completion.
   */
  downloadByMediaBuffers (params: ExportMediaItemDownloadInfo[], buffers: Buffers, extras: Extras): void {
    const { suffix, error } = EXPORT_MEDIA_MAP[this.options.mediaType];

    if (buffers?.length == null || buffers?.length === 0 || !suffix) {
      logger('info', ['@galacean/artis', 'downloadByMediaBuffers is error', 'buffers or suffix is empty']);

      return;
    }
    const folderName = params[0]?.folderName;
    const zip = new JSZip();

    buffers.forEach((buffer, idx) => {
      if (buffer == null) {
        return;
      }
      const { name } = params[idx] ?? {};

      if (name) {
        zip.file(`${name}.${suffix}`, buffer);
        if (extras?.[idx]?.byteLength != null && extras?.[idx]?.byteLength !== 0) {
          zip.file(`${name}.jpeg`, extras[idx]);
        }
      }
    });
    zip
      .generateAsync({ type: 'blob' })
      .then((blob: Blob) => {
        downloadBlob(blob, `${folderName}.zip`, 'application/zip');
      })
      .catch((e: unknown) => {
        const errMessage = error ?? 'export media is error';

        logger('error', ['@galacean/artis'], errMessage, e);
      });
  }

  /**
   * Forward media export progress events
   * @param progress Current progress (0-1)
   */
  private onExportProgress (progress: number) {
    this.emit('progress', progress);
  }

  /**
   * "Forward the completion event of a single task."
   * @param current Current task information
   * @param success is success
   * @param buffer Product buffer
   * @param extra Additional product buffer
   */
  private onExportDone (current: ExportItemParams | undefined, success: boolean, buffer: Buffer, extra: Extra) {
    this.emit('done', current, success, buffer, extra);
  }

  /**
   * Handle export exceptions: set error state and log the log.
   * @param error Exception object
   */
  private onExportError (error: unknown) {
    this._status = EXPORT_STATUS_MAP.ERROR;
    logger('error', ['@galacean/artis'], 'export is error', error);
  }

  /**
   * Start a batch of export tasks. Set `isOutputBuffer` to `true` to disable automatic download.
   * @returns Export a Promise that resolves, rejects, or is cancelled based on the `complete` event's success flag.
   * @throws An exception is thrown when the instance is destroyed or an export task is running.
   */
  onExport (params: ExportParams): Promise<void> {
    if (this.disposed) {
      throw new Error('[Exporter] Cannot export after dispose.');
    }
    if (this.activeExport) {
      throw new Error('[Exporter] An export is already running.');
    }
    this.bindEventBridges();
    this._status = EXPORT_STATUS_MAP.EXPORTING;
    let resolveExport!: () => void;
    const completion = new Promise<void>(resolve => {
      resolveExport = resolve;
    });
    /**
     * Only handle the final result for this run and settle the public Promise.
     * @param success Are all tasks completed successfully?
     * @param taskInfos Completed task information
     * @param buffers Set of main products
     * @param extras Collection of additional products
     */
    const onFinish = (success: boolean, taskInfos: ExportParams, buffers: Buffers, extras: Extras): void => {
      this.exportMedia.off('finish', onFinish);
      this.activeExport = undefined;
      this._status = success ? EXPORT_STATUS_MAP.SUCCESS : EXPORT_STATUS_MAP.ERROR;
      this.emit('complete', success, taskInfos, buffers, extras);
      if (this.options.isOutputBuffer !== true && buffers && buffers.length > 0) {
        this.downloadByMediaBuffers(params, buffers, extras);
      }
      resolveExport();
    };

    this.exportMedia.on('finish', onFinish);
    this.activeExport = completion;
    void this.exportMedia.onExport(params).catch((error: unknown) => {
      this.exportMedia.off('finish', onFinish);
      this.activeExport = undefined;
      this.onExportError(error);
      this.emit('complete', false, [], [], []);
      resolveExport();
    });

    return completion;
  }

  /** Cancel the current export; report the result through the `complete` event in the failure state. */
  onCancel (): void {
    if (!this.activeExport) {
      return;
    }
    this._status = EXPORT_STATUS_MAP.ERROR;
    this.exportMedia.onCancel();
  }

  /** Release internal media export instance resources; the call has no effect. */
  dispose (): void {
    if (this.disposed) {
      return;
    }
    if (this.activeExport) {
      this.onCancel();
    }
    this.disposed = true;
    this.exportMedia.dispose();
  }
}
