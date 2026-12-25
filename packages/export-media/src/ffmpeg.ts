import { HELPER_CONFIG } from './media-export/config';

/** Initialization options for FFmpeg helper. */
export type LoadFFmpegHelperOptions = {
  /** Whether to load multi-threaded FFmpeg; default disabled. */
  multiThreading?: boolean;
}

/**
 * Load and initialize an FFmpeg instance dynamically.
 *
 * Each call creates a new instance. After use, the instance returned by `terminate()` releases.
 * Worker, WASM runtime, and Blob URLs created during loading.
 *
 * @param options Load options; use single-threaded FFmpeg when not specified.
 * @returns A FFmpeg instance with the internal codec loaded.
 * @throws When multithreading mode is missing source isolation or `SharedArrayBuffer`, an exception is thrown even when loading fails. After resources are released, the original exception is rethrown.
 */
export async function loadFFmpegHelper (options: LoadFFmpegHelperOptions = {}) {
  if (options.multiThreading === true && (!globalThis.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined')) {
    throw new Error('[Exporter] Multi-threaded FFmpeg requires cross-origin isolation and SharedArrayBuffer.');
  }
  const [{ FFmpeg }, { toBlobURL }] = await Promise.all([import('@ffmpeg/ffmpeg'), import('@ffmpeg/util')]);
  const ffmpeg = new FFmpeg();
  const base = options.multiThreading === true ? HELPER_CONFIG.FFMPEG.MT : HELPER_CONFIG.FFMPEG.DEFAULT;
  const urls: string[] = [];
  const terminate = ffmpeg.terminate;

  // MT may create more threads during exec; the URL must remain alive throughout core use.
  ffmpeg.terminate = () => {
    terminate();
    urls.splice(0).forEach(url => URL.revokeObjectURL(url));
  };
  const blobURL = async (url: string, mime: string): Promise<string> => {
    const result = await toBlobURL(url, mime);

    urls.push(result);

    return result;
  };

  try {
    const config: Record<string, string> = {
      coreURL: await blobURL(base.CORE, 'text/javascript'),
      wasmURL: await blobURL(base.WASM, 'application/wasm'),
      classWorkerURL: await blobURL(HELPER_CONFIG.FFMPEG.CLASSWORKER, 'text/javascript'),
    };

    if (options.multiThreading === true) {
      config.workerURL = await blobURL(HELPER_CONFIG.FFMPEG.MT.WORKER, 'text/javascript');
    }
    await ffmpeg.load(config);

    return ffmpeg;
  } catch (error) {
    ffmpeg.terminate();
    throw error;
  }
}
