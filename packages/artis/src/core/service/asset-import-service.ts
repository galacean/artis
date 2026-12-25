import type {
  AssetSize,
  AssetImportKind,
  ArtisWarningEventInfo,
  ArtisAssetImportProvider,
} from '../types';
import { AssetImportLayoutScheduler } from './asset-import-layout-scheduler';
import type { AssetImportLayoutContext, AssetImportLayoutTaskHandle } from './asset-import-layout-scheduler';
import { createAbortError } from '../../utils/abort-error';
import { enrichResourceError } from '../asset/resource-error';
import type { ResourceResolver } from '../asset/resource-resolver';

/**
 * @internal
 * Effect on post-processed resources and deprecation warnings.
 */
export type PreparedEffectAsset = {
  /** The file can be imported into the import process. */
  file: File;
  /** The dimensions of the detected resources. */
  size?: AssetSize;
  /** Preprocess warnings for recoverability during the process. */
  warnings: string[];
}

/**
 * @internal
 * Detect the native dimensions of media resources and respond to the cancellation signal of the import session.
 * @param url The URL of the media resource to be probed.
 * @param signal Signal to cancel dimension detection.
 */
export type AssetImportProbe = (url: string, signal: AbortSignal) => Promise<AssetSize>

/**
 * @internal
 * Host dependencies and resource handling hooks for AssetImportService.
 */
export type AssetImportServiceOptions = {
  /** Resolve original references only while probing; do not rewrite import results. */
  resolveResource?: ResourceResolver;
  /** optional Effect pre-processing and upload provider. */
  provider?: ArtisAssetImportProvider;
  /** Image resource dimension detector. */
  probeImageSize?: AssetImportProbe;
  /** Video resource dimension detector. */
  probeVideoSize?: AssetImportProbe;
  /**
   * Create a Blob URL for local files that are accessible for preview and dimension detection.
   * @param file Create a file for the temporary address.
   */
  createObjectURL?: (file: File) => string;
  /**
   * Release Blob URLs no longer used by the session.
   * @param url The address of the temporary resources that need to be released.
   */
  revokeObjectURL?: (url: string) => void;
  /**
   * Report downgrade information for resources imported from the host event export.
   * @param info Event information includes warning codes, message contents, and associated elements.
   */
  emitWarning?: (info: ArtisWarningEventInfo) => void;
}

type SessionOptions = Required<Pick<
  AssetImportServiceOptions,
  'probeImageSize' | 'probeVideoSize' | 'createObjectURL' | 'revokeObjectURL'
>> & Pick<AssetImportServiceOptions, 'provider' | 'emitWarning' | 'resolveResource'>

/**
 * @internal
 * Isolate the cancel, Blob URL, and late result boundaries for single-time resource imports.
 */
export class AssetImportSession {
  readonly generation: number;
  readonly signal: AbortSignal;

  private readonly options: SessionOptions;
  private readonly controller = new AbortController();
  private readonly blobUrls = new Set<string>();
  private readonly layoutTasks = new Set<AssetImportLayoutTaskHandle<unknown>>();
  private readonly layoutScheduler: AssetImportLayoutScheduler;
  private readonly onDispose: () => void;
  private disposed = false;

  /**
   * Establish an independent resource import session to manage cancellation signals and resource release uniformly.
   * @param generation Imported session sequence number for the associated service.
   * @param options Resource discovery, upload, Blob URL capabilities, and warning reporting.
   * @param layoutScheduler The layout task scheduler for the Artis instance shared layout.
   * @param onDispose The callback for logging out from the service to which the session is associated after the session is released.
   */
  constructor (
    generation: number,
    options: SessionOptions,
    layoutScheduler: AssetImportLayoutScheduler,
    onDispose: () => void,
  ) {
    this.generation = generation;
    this.options = options;
    this.layoutScheduler = layoutScheduler;
    this.onDispose = onDispose;
    this.signal = this.controller.signal;
  }

  /** Check if the session is still acceptable for resource processing results and layout submission. */
  get active (): boolean {
    return !this.disposed && !this.signal.aborted;
  }

  /**
   * Create and register a Blob URL that is exclusive to this session.
   * @param file Create a local file path for a temporary resource.
   */
  createObjectURL (file: File): string {
    this.assertActive();
    const url = this.options.createObjectURL(file);

    if (typeof url !== 'string' || url.length === 0) {
      throw new Error('[Artis] AssetImportService 创建 Blob URL 失败');
    }
    this.blobUrls.add(url);

    return url;
  }

  /**
   * Release a single Blob URL early; do not have any side effects on subsequent calls.
   * @param url A Blob URL created during the current session, which should be released beforehand.
   */
  revokeObjectURL (url: string): void {
    if (!this.blobUrls.delete(url)) {
      return;
    }
    this.options.revokeObjectURL(url);
  }

  /**
   * Detect the native dimensions of images or videos.
   * @param kind The media type to be probed: images or videos.
   * @param url The URL to probe.
   */
  async probeSize (kind: 'image' | 'video', url: string): Promise<AssetSize> {
    this.assertActive();
    if (typeof url !== 'string' || url.trim().length === 0) {
      throw new Error('[Artis] AssetImportService 资源 URL 不能为空');
    }
    const probe = kind === 'image'
      ? this.options.probeImageSize
      : this.options.probeVideoSize;
    let size: AssetSize;
    let requestUrl = url;

    try {
      requestUrl = this.options.resolveResource?.(url) ?? url;
      size = await probe(requestUrl, this.signal);
    } catch (error) {
      throw await enrichResourceError(error, requestUrl, { resourceUrl: url });
    }

    this.assertActive();

    return validateSize(size, `${kind} 资源`);
  }

  /**
   * Call the optional Effect preprocessor and forward deprecation warnings via the Artis warning export.
   * @param file The file to be preprocessed by the host before being sent.
   * @param itemId The ID associated with the element, used to locate the warning generated during preprocessing.
   */
  async prepareEffect (file: File, itemId?: string): Promise<PreparedEffectAsset> {
    this.assertActive();
    const prepare = this.options.provider?.prepareEffect;

    if (!prepare) {
      return { file, warnings: [] };
    }
    const result = await prepare({ file, signal: this.signal });

    this.assertActive();
    if (result?.file == null) {
      throw new Error('[Artis] AssetImportService prepareEffect 未返回文件');
    }
    const warnings = (result.warnings ?? []).filter(
      (warning): warning is string => typeof warning === 'string' && warning.length > 0,
    );

    for (const warning of warnings) {
      this.options.emitWarning?.({
        code: 'asset-import-effect-warning',
        message: warning,
        itemId,
        params: { generation: this.generation },
        timestamp: Date.now(),
      });
    }

    return {
      file: result.file,
      size: result.size === undefined ? undefined : validateSize(result.size, 'Effect'),
      warnings,
    };
  }

  /**
   * Upload a file and reject an empty URL; the provider ignores the signal, but the generation session intercepts late results.
   * @param kind The media type of uploaded resources.
   * @param file The file to be uploaded to the host.
   */
  async uploadAsset (kind: AssetImportKind, file: File): Promise<{ url: string }> {
    this.assertActive();
    const upload = this.options.provider?.uploadAsset;

    if (!upload) {
      throw new Error('[Artis] 文件资源导入需要配置 assetImportProvider.uploadAsset');
    }
    const result = await upload({ kind, file, signal: this.signal });

    this.assertActive();
    const url = result?.url?.trim();

    if (!url) {
      throw new Error('[Artis] assetImportProvider.uploadAsset 未返回有效 URL');
    }

    return { url };
  }

  /**
   * Execute auto-positioning within the shared critical region of the Artis instance; cancel session to also cancel the task.
   * @param pendingId The ID of the placeholder element being imported.
   * @param task Handle a layout task that receives a pending element ID and a cancellation signal.
   */
  scheduleLayout<T> (
    pendingId: string,
    task: (context: AssetImportLayoutContext) => T | Promise<T>,
  ): Promise<T> {
    this.assertActive();
    const handle = this.layoutScheduler.schedule(pendingId, task);

    this.layoutTasks.add(handle);
    /** After completing the layout task settlement, unconditionally log out the task handle of the current session. */
    const release = (): void => {
      this.layoutTasks.delete(handle);
    };

    void handle.promise.then(release, release);

    return handle.promise;
  }

  /** Do not allow subsequent submissions of canceled session, which is a unified generation guard for asynchronous late results. */
  assertActive (): void {
    if (!this.active) {
      throw createAbortError(`资源导入 generation ${this.generation} 已取消`);
    }
  }

  /** Cancel I/O, release the Blob URL, and log out from the associated service. */
  cancel (): void {
    this.dispose();
  }

  /** Release session; idempotent. */
  dispose (): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.controller.abort();
    for (const task of [...this.layoutTasks]) {
      task.cancel();
    }
    this.layoutTasks.clear();
    for (const url of this.blobUrls) {
      this.options.revokeObjectURL(url);
    }
    this.blobUrls.clear();
    this.onDispose();
  }
}

/**
 * @internal
 * Create isolated resource imports for a single Artis instance.
 */
export class AssetImportService {
  private readonly options: SessionOptions;
  private readonly sessions = new Set<AssetImportSession>();
  private readonly layoutScheduler = new AssetImportLayoutScheduler();
  private generation = 0;
  private disposed = false;

  /**
   * Initialize the instance-level import of the service and use browser implementation for the missing media capabilities.
   * @param options Hosted injection capabilities for uploading, probing, Blob URL handling, and warning reporting.
   */
  constructor (options: AssetImportServiceOptions = {}) {
    this.options = {
      provider: options.provider,
      probeImageSize: options.probeImageSize ?? probeImageSize,
      probeVideoSize: options.probeVideoSize ?? probeVideoSize,
      createObjectURL: options.createObjectURL ?? defaultCreateObjectURL,
      revokeObjectURL: options.revokeObjectURL ?? defaultRevokeObjectURL,
      emitWarning: options.emitWarning,
      resolveResource: options.resolveResource,
    };
  }

  /** Create an independent session that is concurrent; generation within the instance is monotonically increasing. */
  createSession (): AssetImportSession {
    if (this.disposed) {
      throw new Error('[Artis] AssetImportService 已销毁');
    }
    const session = new AssetImportSession(
      ++this.generation,
      this.options,
      this.layoutScheduler,
      () => {
        this.sessions.delete(session);
      },
    );

    this.sessions.add(session);

    return session;
  }

  /** Number of unreleased sessions, for lifecycle observation only. */
  get activeSessionCount (): number {
    return this.sessions.size;
  }

  /** Cancel all outstanding I/O and release all Blob URLs for this instance. */
  dispose (): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    for (const session of [...this.sessions]) {
      session.dispose();
    }
    this.layoutScheduler.dispose();
  }
}

/**
 * Create a Blob URL using the browser's URL API, throwing an error when the Blob URL creation is not supported.
 * @param file Generate a local file with a temporary address.
 */
function defaultCreateObjectURL (file: File): string {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new Error('[Artis] 当前环境不支持 URL.createObjectURL');
  }

  return URL.createObjectURL(file);
}

/**
 * Release a temporary resource address through the browser's URL API.
 * @param url The Blob URL that needs to be released.
 */
function defaultRevokeObjectURL (url: string): void {
  URL.revokeObjectURL?.(url);
}

/**
 * Load an image to read its native dimensions, rejecting the Promise on failure or cancellation.
 * @param url The URL of the loaded image resource.
 * @param signal Signal to cancel the current dimension detection.
 */
function probeImageSize (url: string, signal: AbortSignal): Promise<AssetSize> {
  if (typeof Image === 'undefined') {
    return Promise.reject(new Error('[Artis] 当前环境不支持图片尺寸探测'));
  }

  return new Promise((resolve, reject) => {
    const image = new Image();
    let settled = false;
    /** Remove the image load and unload listeners to prevent double callbacks after the checkout. */
    const cleanup = () => {
      image.onload = null;
      image.onerror = null;
      signal.removeEventListener('abort', onAbort);
    };
    /**
     * Settle image probe results only once, removing related listeners first.
     * @param action Execute the success or failure of the settlement operation after cleanup.
     */
    const settle = (action: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      action();
    };
    /** Set the image size detection to cancel the error. */
    const onAbort = () => {
      settle(() => {
        reject(createAbortError('图片尺寸探测已取消'));
      });
    };

    image.onload = () => {
      settle(() => {
        resolve({
          width: image.naturalWidth || image.width,
          height: image.naturalHeight || image.height,
        });
      });
    };
    image.onerror = () => {
      settle(() => {
        reject(new Error(`[Artis] 图片尺寸探测失败: ${url}`));
      });
    };
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) {
      onAbort();

      return;
    }
    image.crossOrigin = 'anonymous';
    image.src = url;
  });
}

/**
 * Load video metadata to read native pixel dimensions, or reject the Promise on failure or cancellation.
 * @param url The URL of the video resource to be loaded.
 * @param signal Signal to cancel the current dimension detection.
 */
function probeVideoSize (url: string, signal: AbortSignal): Promise<AssetSize> {
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('[Artis] 当前环境不支持视频尺寸探测'));
  }

  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    let settled = false;
    /** Remove video metadata and unhook the listener to prevent duplicate callbacks after settlement. */
    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
      signal.removeEventListener('abort', onAbort);
    };
    /**
     * Settle video probe results only once, removing related listeners first.
     * @param action Execute the success or failure of the settlement operation after cleanup.
     */
    const settle = (action: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      action();
    };
    /** Set the video size detection to cancel the error. */
    const onAbort = () => {
      settle(() => {
        reject(createAbortError('视频尺寸探测已取消'));
      });
    };

    video.onloadedmetadata = () => {
      settle(() => {
        resolve({
          width: video.videoWidth,
          height: video.videoHeight,
        });
      });
    };
    video.onerror = () => {
      settle(() => {
        reject(new Error(`[Artis] 视频尺寸探测失败: ${url}`));
      });
    };
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) {
      onAbort();

      return;
    }
    video.preload = 'metadata';
    video.crossOrigin = 'anonymous';
    video.src = url;
    video.load();
  });
}

/**
 * Validate that the resource width and height are positive finite numbers and return an object containing the dimensions.
 * @param size Detect or preprocess the dimensions of the returned resource pixels.
 * @param label The name of the resource category is included in the error message.
 */
function validateSize (size: AssetSize, label: string): AssetSize {
  if (size == null
    || typeof size.width !== 'number'
    || !Number.isFinite(size.width)
    || size.width <= 0
    || typeof size.height !== 'number'
    || !Number.isFinite(size.height)
    || size.height <= 0) {
    throw new Error(`[Artis] ${label} 尺寸必须为正有限数值`);
  }

  return { width: size.width, height: size.height };
}
