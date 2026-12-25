/**
 * Export multimedia assets
 * Export MP4 / AlphaMaskVideo / GIF / Images
 */
import JSZip from 'jszip';
import type { FFmpeg, LogEvent } from '@ffmpeg/ffmpeg';
import { merge } from 'lodash-es';
import { loadFFmpegHelper } from '../ffmpeg';
import { assertExist, asserts, logger } from '../utils';
import { EventEmitter } from '../compat';
import type { Player } from '../compat';
import type { GifConfig, MP4Config, ApngConfig } from '../types';
import type { Extra, Stage, Buffer, Config, Extras, Status, Buffers, MediaType, FileBuffer, ExportParams, Img2WebPCore, ExportItemParams, RunExportTaskOptions, ExportMediaInitOptions, ExportImageFrameOptions } from './types';
import { STAGE_MAP, MEDIA_TYPE, STATUS_MAP, EXPORT_NEED_TRANS_IMAGES_MAP } from './const';
import { WavAudio } from './audio/wav-audio';
import { captureFrame, captureWebMFrame } from './capture/frame-capture';
import { WebMRecorderSession } from './recording/webm-recorder-session';
import { buildGifArguments, buildApngArguments, buildVideoArguments, buildAudioMuxArguments } from './encode/ffmpeg-arguments';
import { ExportRuntime, seekExportPlayer, countExportFrames, resolveExportConfig, resolveExportFrameCount, resolveExportOutputSize } from './runtime/export-runtime';
import { padZero, parseArgs, getTwoDecimal, loadWebpHelper, sleepForOneFrame } from './utils';

const loggerPrefix = ['@galacean/artis', 'exporter'];

/** @internal */
export type ExportMediaEvent = {
  /**
   * Environment preparation is complete.
   */
  ready: [mediaType: MediaType];
  /**
   * Overall progress
   */
  progress: [progress: number];
  /**
   * A single task is completed.
   */
  done: [item: ExportItemParams | undefined, success: boolean, buffer: Buffer, extra: Extra];
  /**
   * All tasks are completed.
   */
  finish: [success: boolean, taskInfos: ExportParams, buffers: Buffers, extras: Extras];
  /**
   * exception
   */
  error: [error: unknown];
};

/**
 * @internal
 * Schedule the media export task to generate the corresponding format product.
 */
export class ExportMedia extends EventEmitter<ExportMediaEvent> {
  private readonly runtime = new ExportRuntime(error => {
    this.onError(error);
  });

  private status: Status = STATUS_MAP.READY;

  private stage: Stage = STAGE_MAP.IDLE;

  private player?: Player;

  private options: ExportMediaInitOptions;

  private timeOuter?: ReturnType<typeof setTimeout>;

  private requestAnimationFrameId = 0;

  private playerCanvas?: HTMLCanvasElement;

  private ffmpegCore?: FFmpeg;

  private img2WebPCore?: Img2WebPCore;

  private webMRecorder?: WebMRecorderSession;

  private imageFileNames: string[] = [];

  private currentTaskIndex = 0;

  private currentTask?: ExportItemParams;

  private completedTaskPercentArray: number[] = [];

  private currentTaskFrameIndex = 0;

  private currentTaskTotalFrames = 0;

  private allTaskFrames = 0;

  private currentTaskInTranscodingFrameIndex = 0;

  private allSuccessTaskInfos: ExportParams = [];

  private allSuccessTaskBuffers: FileBuffer[] = [];

  private allSuccessTaskExtraBuffers: (FileBuffer|null)[] | null = null;

  private allTaskSuccess = true;

  /** Initialization task; export entry points await settlement to avoid ready-event races. */
  private initPromise: Promise<Status>;
  private initGeneration = 0;

  /** The current iteration; cancelling, destroying, or starting a new task will cause the old asynchronous callback to fail. */
  private runGeneration = 0;

  private running = false;

  private disposed = false;

  /** Set up the event waiting mechanism to cancel or destroy the RAF chain. */
  private cancelCurrentTask?: () => void;

  /**
   * Create an instance of the exporter, merge default options, and trigger initialization.
   * @param options Export the initialization configuration.
   */
  constructor (options: ExportMediaInitOptions) {
    super();
    this.options = merge({ loggerInTranscoding: false, multiThreading: false }, options);
    this.initPromise = this.onInit();
  }

  /**
   * Merge the update export options and trigger a switch when the media type changes.
   * @param options The merged option fragments.
   */
  setOptions (options: Partial<ExportMediaInitOptions>) {
    if (this.disposed || this.running) {
      throw new Error('[Exporter] Cannot change options while exporting or after dispose.');
    }
    const newOptions = merge({}, this.options, options);
    const threadingChanged = this.options.multiThreading !== newOptions.multiThreading;
    const needsInit = threadingChanged || this.options.mediaType !== newOptions.mediaType;

    this.options = newOptions;
    if (needsInit) {
      if (threadingChanged) {
        this.clearFFMpegCore();
      }
      this.onReset();
      this.initPromise = this.onInit();
    }
  }

  /** Is the component currently in the destroyed (cancelled) state? */
  get canceled (): boolean {
    return this.status === STATUS_MAP.DISPOSE;
  }

  /** Assemble the required runtime configuration based on the current task and playback information. */
  private get config (): Config {
    return resolveExportConfig(this.player, this.currentTask);
  }

  /** Current MP4 export parameters for the task. */
  private get mp4Config (): MP4Config | undefined {
    return this.currentTask?.mp4Config;
  }

  /** Current task's GIF export parameters */
  private get gifConfig (): GifConfig | undefined {
    return this.currentTask?.gifConfig;
  }

  /** Current task's APNG export parameters */
  private get apngConfig (): ApngConfig | undefined {
    return this.currentTask?.apngConfig;
  }

  /** Calculate the overall progress (0-1) by combining the progress from frame interpolation and video encoding. */
  private get progress (): number {
    const CONVERT_IMAGE_PROPORTION = 0.4;
    const TRANSCODING_PROPORTION = 0.6;
    const totalFrames = this.currentTaskTotalFrames || 1;
    const allTaskFrames = this.allTaskFrames || 1;
    const percent = Math.min(totalFrames / allTaskFrames, 1);
    // Each task is 40% capture frames and 60% encode.
    const convertImageProgress =
      (Math.min(this.currentTaskFrameIndex, totalFrames) / totalFrames) * CONVERT_IMAGE_PROPORTION;
    const transcodingProgress =
      (Math.min(this.currentTaskInTranscodingFrameIndex, totalFrames) / totalFrames) * TRANSCODING_PROPORTION;
    const currentCompleted = Math.min(convertImageProgress + transcodingProgress, 1);

    this.completedTaskPercentArray[this.currentTaskIndex] = percent;
    // Previous serial tasks are complete; only the current task needs weighting by its local progress.
    const completedPercent = this.completedTaskPercentArray.reduce(
      (sum, p, idx) => (idx < this.currentTaskIndex ? sum + (p || 0) : sum),
      0,
    );
    const result = completedPercent + currentCompleted * percent;

    return Math.min(getTwoDecimal(result), 1);
  }

  /** Determine the image format to use based on the current media type. */
  private get transImageType (): string {
    if (this.options.mediaType === MEDIA_TYPE.MP4) {
      return EXPORT_NEED_TRANS_IMAGES_MAP.JPEG;
    }
    if (this.options.mediaType === MEDIA_TYPE.WebP) {
      return EXPORT_NEED_TRANS_IMAGES_MAP.WEBP;
    }

    return EXPORT_NEED_TRANS_IMAGES_MAP.PNG;
  }

  /**
   * Initialize the export environment, load the necessary helpers by media type, and emit the `ready` event.
   * @returns The initial state after initialization.
   */
  private async onInit () {
    const generation = ++this.initGeneration;

    try {
      logger('log', [...loggerPrefix, 'ready'], 'starting');

      this.status = STATUS_MAP.READY;

      await this.loadHelper(this.options.mediaType, generation);
      if (this.disposed || generation !== this.initGeneration) {
        return this.status;
      }

      this.status = STATUS_MAP.EXECUTABLE;

      logger('log', [...loggerPrefix, 'ready'], 'success');

      this.emit('ready', this.options.mediaType);
    } catch (e) {
      if (!this.disposed && generation === this.initGeneration) {
        this.onError(e);
      }
    }

    return this.status;
  }

  /** Reset the running state: clean timers, animation frames, player, and task progress. */
  private onReset () {
    this.stage = STAGE_MAP.IDLE;

    clearTimeout(this.timeOuter);

    window.cancelAnimationFrame(this.requestAnimationFrameId);
    this.requestAnimationFrameId = 0;
    this.timeOuter = undefined;

    this.player?.pause();
    this.clearTaskInfo();
    this.setProgress();
  }

  /**
   * Check if an asynchronous callback is still within the current execution context.
   * @param generation Capturing the number of iterations of the execution context.
   */
  private isRunActive (generation: number): boolean {
    return !this.disposed && !this.canceled && generation === this.runGeneration;
  }

  /**
   * Handle the export exception: end the current task and release the fault resources, allowing the next export to reinitialize.
   * @param error throws the exception object
   */
  private onError (error: unknown): void {
    logger('log', [...loggerPrefix, 'error'], error);
    this.emit('error', error);
    this.onCancel();
    this.runtime.dispose();
    this.player = undefined;
    this.playerCanvas = undefined;
  }

  /**
   * End process: complete the progress and emit the finish event to the outside.
   * @param success "Check if all exports were successful."
   * @param taskInfos Collection of task information.
   * @param buffers Output file buffer collection
   * @param extras Output file buffer collection
   */
  private onFinish (success: boolean, taskInfos: ExportParams, buffers: Buffers, extras: Extras): void {
    if (success) {
      logger('log', [...loggerPrefix, 'finish'], 'success');
    } else {
      logger('log', [...loggerPrefix, 'finish'], 'failed');
    }
    this.emit('progress', 1);
    this.emit('finish', success, taskInfos, buffers, extras);
  }

  /** Save results before notifying the caller so cancellation inside done cannot discard the just-completed result. */
  private onTaskDone (success: boolean, buffer?: FileBuffer, extra?: FileBuffer | null): void {
    if (this.currentTask) {
      this.allSuccessTaskInfos[this.currentTaskIndex] = this.currentTask;
      if (success && buffer) {
        this.allSuccessTaskBuffers[this.currentTaskIndex] = buffer;
        (this.allSuccessTaskExtraBuffers ??= [])[this.currentTaskIndex] = extra ?? null;
      }
    }
    this.emit('done', this.currentTask, success, buffer, extra);
  }

  /**
   * Load WebP/FFmpeg helper based on media type and register log listener for FFmpeg to update transcoding frame progress.
   * @param mediaType The current media type.
   */
  private async loadHelper (mediaType: MediaType, generation: number): Promise<void> {
    const isLoadWebP = mediaType === 'WebP' && !this.img2WebPCore;
    const isLoadFFMpeg =
      // @ts-expect-error Select only the required subset of type fields here.
      [MEDIA_TYPE.MP4, MEDIA_TYPE.APNG, MEDIA_TYPE.GIF, MEDIA_TYPE.AlphaMaskVideo].includes(mediaType) &&
      !this.ffmpegCore;

    if (isLoadWebP) {
      const core = await loadWebpHelper();

      if (this.disposed || generation !== this.initGeneration) {
        core.FS.quit();

        return;
      }
      this.img2WebPCore = core;
    }

    if (isLoadFFMpeg) {
      const core = await loadFFmpegHelper({ multiThreading: this.options.multiThreading });

      if (this.disposed || generation !== this.initGeneration) {
        core.terminate();

        return;
      }
      this.ffmpegCore = core;
      core.on('log', ({ message }: LogEvent) => {
        if (this.options.loggerInTranscoding === true) {
          logger('log', [...loggerPrefix, 'transcoding log'], message);
        }
        // Ignore encoder logs outside the active transcoding stage so stale Workers cannot advance progress.
        if (this.canceled || this.stage !== STAGE_MAP.TRANSCODING) {
          return;
        }
        const match = /frame=\s*(\d+)/.exec(message);
        const target = match?.[1];
        const frame = Number(target);

        if (frame >= this.currentTaskInTranscodingFrameIndex) {
          this.setProgress({
            currentTaskInTranscodingFrameIndex: frame,
          });
        }
      });
    }
  }

  /**
   * Update internal fields related to progress and expose the `progress` event externally.
   * @param options Update the progress subfield
   */
  private setProgress (options?: {
    completedTaskPercentArray?: number[];
    currentTaskFrameIndex?: number;
    currentTaskTotalFrames?: number;
    currentTaskInTranscodingFrameIndex?: number;
    allTaskFrames?: number;
  }): void {
    if (options?.completedTaskPercentArray !== undefined) {
      this.completedTaskPercentArray = options.completedTaskPercentArray;
    }
    if (options?.currentTaskFrameIndex !== undefined) {
      this.currentTaskFrameIndex = options.currentTaskFrameIndex;
    }
    if (options?.currentTaskTotalFrames !== undefined) {
      this.currentTaskTotalFrames = options.currentTaskTotalFrames;
    }
    if (options?.currentTaskInTranscodingFrameIndex !== undefined) {
      this.currentTaskInTranscodingFrameIndex = options.currentTaskInTranscodingFrameIndex;
    }
    if (options?.allTaskFrames !== undefined) {
      this.allTaskFrames = options.allTaskFrames;
    }
    this.emit('progress', this.progress);
  }

  /**
   * Package the sequence frame buffer into a zip and return the entire ArrayBuffer.
   * @param folderName Get the directory name from the zip file.
   * @param imageBuffers Buffer each frame image.
   * @returns The ArrayBuffer after the build process.
   */
  private async getImagesZip (folderName: string, imageBuffers: ArrayBuffer[]): Promise<ArrayBuffer> {
    const zip = new JSZip();
    const folder = zip.folder(folderName);

    assertExist(folder);
    this.imageFileNames.forEach((imageName, index) => {
      folder.file(imageName, imageBuffers[index]);
    });

    return zip.generateAsync({ type: 'arraybuffer' });
  }

  /**
   * Call img2webp to merge a sequence of frames into a WebP animated GIF, then clean up the intermediate files.
   * @returns The byte size of the WebP file after synthesis.
   */
  private getWebP (): Uint8Array {
    assertExist(this.img2WebPCore);
    // Set speed to 1 initially; support for subsequent requests.
    const speed = 1;
    const duration = Math.round(1000 / this.config.fps / speed);
    const outputFileName = 'out.webp';
    // @docs https://developers.google.com/speed/webp/docs/img2webp
    // C main skips argv[0]; frame options must precede the first image.
    const args = ['img2webp', '-loop', this.config.loop ? '0' : '1', '-d', String(duration), ...this.imageFileNames, '-o', outputFileName];
    const main = this.img2WebPCore.cwrap('main', 'number', ['number', 'number']);
    const [argc, argv] = parseArgs(this.img2WebPCore, args);

    asserts(argc && argv, 'getWebP has error');
    asserts(main(argc, argv) === 0, 'img2webp encoding failed');
    const outBuffer = this.img2WebPCore.FS.readFile(outputFileName);

    this.imageFileNames.forEach(fileName => {
      this.img2WebPCore?.FS.unlink(fileName);
    });

    return outBuffer;
  }

  /**
   * Combine image-sequence frames into APNG through ffmpeg; throw on failure.
   * @returns Generate the filename of the generated APNG file.
   */
  private async getAPNG (): Promise<string> {
    // APNG requires transparency.
    assertExist(this.ffmpegCore);
    this.stage = STAGE_MAP.TRANSCODING;
    const output = 'export.apng';
    const response = await this.ffmpegCore.exec(buildApngArguments({
      sourceFps: this.config.fps,
      imageType: this.transImageType,
      loop: this.config.loop,
    }, this.apngConfig, output));

    if (response !== 0) {
      throw new Error('the command executed by ffmpeg to generate a apng failed.');
    }

    return output;
  }

  /**
   * Use `ffmpeg` to concatenate frames into a GIF, throwing an exception on failure.
   * @returns Generate the filename of the generated GIF.
   */
  private async getGIF (): Promise<string> {
    // gif requires transparency
    assertExist(this.ffmpegCore);
    this.stage = STAGE_MAP.TRANSCODING;
    const output = 'export.gif';
    const response = await this.ffmpegCore.exec(buildGifArguments({
      sourceFps: this.config.fps,
      imageType: this.transImageType,
      loop: this.config.loop,
    }, this.gifConfig, output));

    if (response !== 0) {
      throw new Error('the command executed by ffmpeg to generate a gif failed.');
    }

    return output;
  }

  /**
   * Use ffmpeg to concatenate MP4 files, optionally mix in audio, and optionally output the last frame as a JPEG. Return the file name of the resulting file.
   * @param oldTotalTime Total duration
   * @param newTotalTime Target total duration used to change playback speed
   * @returns The video file name and the optional file name for the last frame.
   */
  private async getMP4 (oldTotalTime: number, newTotalTime?: number): Promise<{
    video: string;
    lastFrame: string;
  }> {
    assertExist(this.ffmpegCore);
    this.stage = STAGE_MAP.TRANSCODING;

    const videoOutput = 'export.mp4';
    let videoWithAudioOutput: string | undefined;
    const duration = newTotalTime ?? oldTotalTime;
    const { isExportLastFrameJPEG } = this.mp4Config ?? {};

    // 1. Prepare the video encoding with an optional silence track.
    const audioFileName = 'audio.wav';

    if (this.config.audioEnable) {
      await this.ffmpegCore.writeFile(audioFileName, new WavAudio({ duration }).getBuffer());
    }

    // 2. Limit the peak memory usage when exporting large files.
    const videoOfResponse = await this.ffmpegCore.exec(buildVideoArguments({
      sourceFps: this.config.fps,
      imageType: this.transImageType,
      oldTotalTime,
      newTotalTime,
      output: videoOutput,
    }));

    if (videoOfResponse !== 0) {
      throw new Error('the command executed by ffmpeg to generate a mp4 failed.');
    }
    // 3. The video encoder releases the input load before mixing the audio.
    if (this.config.audioEnable) {
      this.stage = STAGE_MAP.AUDIO;
      videoWithAudioOutput = 'export-with-audio.mp4';
      const audioOfResponse = await this.ffmpegCore.exec(buildAudioMuxArguments(
        videoOutput,
        audioFileName,
        duration,
        videoWithAudioOutput,
      ));

      if (audioOfResponse !== 0) {
        throw new Error('the command executed by ffmpeg to generate a audio of video failed.');
      }
      await this.ffmpegCore.deleteFile(audioFileName);
    }

    const finalVideoFile = videoWithAudioOutput ?? videoOutput;
    let lastFrameOutput = '';

    if (isExportLastFrameJPEG === true) {
      lastFrameOutput = `image-${padZero(this.currentTaskTotalFrames, 4)}.${this.transImageType}`;
    }

    // 4. Select the deliverable; release the intermediate video when audio is mixed.
    if (videoWithAudioOutput != null && videoWithAudioOutput !== '') {
      await this.ffmpegCore.deleteFile(videoOutput).catch(() => {
        logger('log', [...loggerPrefix, 'ffmpeg delete file error']);
      });
    }

    return {
      video: finalVideoFile,
      lastFrame: lastFrameOutput,
    };
  }

  /**
   * Use ffmpeg to composite an AlphaMask into a video.
   * @param oldTotalTime Total duration
   * @param newTotalTime Target total duration used to change playback speed
   * @returns Generate the filename of the generated video.
   */
  private async getAlphaMaskVideo (oldTotalTime: number, newTotalTime?: number): Promise<string> {
    // Transparency is required for the video.
    assertExist(this.ffmpegCore);
    this.stage = STAGE_MAP.TRANSCODING;
    const output = 'export.mp4';

    await this.ffmpegCore.exec(buildVideoArguments({
      sourceFps: this.config.fps,
      imageType: this.transImageType,
      oldTotalTime,
      newTotalTime,
      output,
    }));

    return output;
  }

  /**
   * Dispatch to the appropriate synthesis method based on the current media type, and read/write/destroy the products of FFmpeg.
   * @param oldTotalTime Total duration
   * @param newTotalTime Total duration
   * @returns Content of the main product and additional product bytes.
   */
  private async getVideoByType (oldTotalTime: number, newTotalTime?: number): Promise<{ data: Uint8Array | null; extra: Uint8Array | null }> {
    assertExist(this.ffmpegCore);
    const core = this.ffmpegCore;
    const imageFileNames = this.imageFileNames;
    const isAPNG = this.options.mediaType === MEDIA_TYPE.APNG;
    const isGIF = this.options.mediaType === MEDIA_TYPE.GIF;
    const isAlphaMaskVideo = this.options.mediaType === MEDIA_TYPE.AlphaMaskVideo;
    const isMP4 = this.options.mediaType === MEDIA_TYPE.MP4;
    let outputStr = '';
    let extraStr = '';

    // 1. Assign frames to corresponding encoders based on the media type.
    // Include encoding and reading in finally cleanup so leftover frames after failure cannot enter a later, shorter task.
    try {
      if (isAPNG) {
        outputStr = await this.getAPNG();
      }
      if (isGIF) {
        outputStr = await this.getGIF();
      }
      if (isMP4) {
        const { video, lastFrame } = await this.getMP4(oldTotalTime, newTotalTime);

        outputStr = video;
        extraStr = lastFrame;
      }
      if (isAlphaMaskVideo) {
        outputStr = await this.getAlphaMaskVideo(oldTotalTime, newTotalTime);
      }
      this.stage = STAGE_MAP.IDLE;
      // 2. Read the primary product from the virtual file system, optionally reading the auxiliary product.
      let data: Uint8Array | null = null;
      let extra : Uint8Array | null = null;

      assertExist(outputStr);
      const fileData = await core.readFile(outputStr);

      data = typeof fileData === 'string' ? new TextEncoder().encode(fileData) : new Uint8Array(fileData);
      if (extraStr) {
        const fileData = await core.readFile(extraStr).catch(() => {
          logger('log', [...loggerPrefix, 'ffmpeg read extra file error']);

          return new Uint8Array();
        });

        extra = typeof fileData === 'string' ? new TextEncoder().encode(fileData) : new Uint8Array(fileData);
      }

      return { data, extra };
    } catch (e) {
      logger('log', [...loggerPrefix, 'getVideoByType', 'failed'], e);
      throw e;
    } finally {
      // 3. Delete the encoder output and all intermediate frame files.
      for (const fileName of [outputStr, ...imageFileNames]) {
        if (!fileName) {
          continue;
        }
        await core.deleteFile(fileName).catch(() => {
          logger('log', [...loggerPrefix, 'ffmpeg delete file error']);
        });
      }
      if (this.imageFileNames === imageFileNames) {
        this.imageFileNames = [];
      }
    }

  }

  /**
   * Start MediaRecorder to record canvas stream as WebM fragments.
   * @param canvas The canvas being recorded.
   */
  private onRecordWebM (canvas: HTMLCanvasElement) {
    this.webMRecorder?.dispose();
    this.webMRecorder = new WebMRecorderSession(canvas);
  }

  /**
   * Play the video frame by frame and write the corresponding sequence frames to the output channel (ffmpeg/webp/images). After completion, emit "done".
   * @param options Export single frame parameters
   * @param generation Export the current run iteration.
   */
  private async onExportImageFrame (options: ExportImageFrameOptions, generation: number): Promise<void> {
    try {
      if (!this.isRunActive(generation)) {
        return;
      }
      const { canvas, imageBuffers, startTime, oldTotalTime, newTotalTime } = options;

      assertExist(this.player);
      assertExist(this.playerCanvas);
      // 1. Advance the progress and render the current time of the player to the output canvas.
      const index = this.currentTaskFrameIndex + 1;

      this.stage = STAGE_MAP.CONVERT_IMAGE;
      this.setProgress({
        currentTaskInTranscodingFrameIndex: 0,
        currentTaskFrameIndex: index,
      });
      if (!this.isRunActive(generation)) {
        return;
      }
      if (this.options.loggerInTranscoding === true) {
        logger('log', [...loggerPrefix, 'converting log'], `converting ${index} frame image`);
      }

      seekExportPlayer(this.player, (index - 1) / this.config.fps + startTime, this.config);
      // 2. Encode the current frame and write it to the selected memory or virtual file channel.
      const alphaMaskCanvas = this.options.mediaType === MEDIA_TYPE.AlphaMaskVideo
        ? this.options.extraCanvas
        : undefined;

      if (this.options.mediaType === MEDIA_TYPE.AlphaMaskVideo) {
        assertExist(alphaMaskCanvas);
      }
      const buffer = await captureFrame({
        playerCanvas: this.playerCanvas,
        outputCanvas: canvas,
        backgroundColor: this.config.backgroundColor,
        imageType: this.transImageType,
        imageQuality: this.options.imageQuality ?? 1,
        alphaMaskCanvas,
        source: this.currentTask,
      });

      if (!this.isRunActive(generation)) {
        return;
      }
      const fileName = `image-${padZero(index, 4)}.${this.transImageType}`;

      if (this.options.mediaType === MEDIA_TYPE.Images) {
        imageBuffers.push(buffer);
      } else if (this.options.mediaType === MEDIA_TYPE.WebP) {
        assertExist(this.img2WebPCore);
        this.img2WebPCore.FS.writeFile(fileName, new Uint8Array(buffer));
      } else {
        assertExist(this.ffmpegCore);
        await this.ffmpegCore.writeFile(fileName, new Uint8Array(buffer));
      }
      if (!this.isRunActive(generation)) {
        return;
      }
      this.imageFileNames.push(fileName);
      const ended = index === this.currentTaskTotalFrames;

      // 3. Finalize the selected media after the last frame; otherwise schedule the next frame.
      if (ended) {
        // Pause after capture so rendering does not continue while the encoder finalizes.
        this.player?.pause();
        await sleepForOneFrame();
        if (!this.isRunActive(generation)) {
          return;
        }
        let outputFile: FileBuffer | null = null;
        let extraFile: FileBuffer | null = null;

        if (this.options.mediaType === 'Images') {
          outputFile = await this.getImagesZip(this.config.name, imageBuffers);
        } else if (this.options.mediaType === 'WebP') {
          outputFile = this.getWebP();
        } else if (
        // @ts-expect-error Select only the required subset of type fields here.
          [MEDIA_TYPE.MP4, MEDIA_TYPE.APNG, MEDIA_TYPE.GIF, MEDIA_TYPE.AlphaMaskVideo].includes(this.options.mediaType)
        ) {
          const { data, extra } = (await this.getVideoByType(oldTotalTime, newTotalTime)) ?? null;

          outputFile = data;
          extraFile = extra;
        }
        if (!this.isRunActive(generation)) {
          return;
        }
        if (outputFile) {
          logger('log', [...loggerPrefix, 'done'], 'success');
          this.onTaskDone(true, outputFile, extraFile);
        } else {
          this.onTaskDone(false);
        }
      } else {
        this.requestAnimationFrameId = window.requestAnimationFrame(() => {
          if (!this.isRunActive(generation)) {
            return;
          }
          void this.onExportImageFrame({
            canvas,
            imageBuffers,
            startTime,
            oldTotalTime,
            newTotalTime,
          }, generation);
        });
      }
    } catch (e) {
      logger('log', [...loggerPrefix, 'onExportImageFrame', 'failed'], e);
      if (this.isRunActive(generation)) {
        this.onTaskDone(false);
      }
    }
  }

  /**
   * Record the WebM format using the canvas-to-stream recording method, and emit the 'done' event after the recording is complete.
   * @param canvas Output the canvas.
   * @param generation Export the current run iteration.
   */
  private async onExportWebMFrame (canvas: HTMLCanvasElement, generation: number, started = performance.now()): Promise<void> {
    try {
      if (!this.isRunActive(generation)) {
        return;
      }
      assertExist(this.player);
      assertExist(this.playerCanvas);
      const index = this.currentTaskFrameIndex + 1;

      // Each frame of the image retains a complete frame interval, and the last scheduling is responsible for closing the recorder.
      if (index > this.currentTaskTotalFrames) {
        this.player?.pause();
        const recorder = this.webMRecorder;

        assertExist(recorder);
        let buffer: ArrayBuffer;

        try {
          // Add a timestamp at the tail frame to maintain the display duration of the last frame.
          captureWebMFrame(this.playerCanvas, canvas, this.config.backgroundColor, this.currentTask);
          recorder.requestFrame();
          // requestFrame samples during canvas rendering and stops after completing a full draw cycle.
          await sleepForOneFrame();
          await sleepForOneFrame();
          if (!this.isRunActive(generation)) {
            return;
          }
          buffer = await recorder.stop();
        } finally {
          if (this.webMRecorder === recorder) {
            this.webMRecorder = undefined;
          }
        }
        if (!this.isRunActive(generation)) {
          return;
        }
        logger('log', [...loggerPrefix, 'done'], 'success');
        this.onTaskDone(true, buffer);

        return;
      }
      this.stage = STAGE_MAP.CONVERT_IMAGE;
      this.setProgress({ currentTaskInTranscodingFrameIndex: 0, currentTaskFrameIndex: index });
      if (!this.isRunActive(generation)) {
        return;
      }
      seekExportPlayer(this.player, (index - 1) / this.config.fps + this.config.startTime, this.config);
      captureWebMFrame(this.playerCanvas, canvas, this.config.backgroundColor, this.currentTask);
      if (index === 1) {
        this.onRecordWebM(canvas);
        started = performance.now();
      }
      this.webMRecorder?.requestFrame();
      // MediaRecorder uses wall-clock time; schedule by absolute deadlines rather than treating RAF counts as export FPS.
      const delay = Math.max(0, started + index * 1000 / this.config.fps - performance.now());

      this.timeOuter = setTimeout(() => {
        if (this.isRunActive(generation)) {
          void this.onExportWebMFrame(canvas, generation, started);
        }
      }, delay);
    } catch (e) {
      logger('log', [...loggerPrefix, 'done'], 'failed', e);
      if (this.isRunActive(generation)) {
        this.onTaskDone(false);
      }
    }
  }

  /**
   * Execute a single export task: configure the canvas size and dispatch to the frame export process by media type.
   * @param options Execute a single task with parameters.
   * @param generation Export the current run iteration.
   */
  private async runTask (options: RunExportTaskOptions, generation: number) {
    try {
      if (!this.isRunActive(generation)) {
        return;
      }
      assertExist(this.player);
      assertExist(this.playerCanvas);
      // 1. Adjust the player and output canvas dimensions based on the current task.
      const { size, startTime, containerCanvas } = options;
      const { oldTotalTime, newTotalTime } = this.config;
      const [width, height] = size;
      const [outputWidth, outputHeight] = resolveExportOutputSize({ size, crop: this.currentTask?.crop });

      this.playerCanvas.width = width;
      this.playerCanvas.height = height;
      containerCanvas.width = outputWidth;
      containerCanvas.height = outputHeight;
      this.player.resize();

      this.imageFileNames = [];

      // 2. Dispatch to the image sequence or MediaRecorder capture process based on the media type.
      if (
        [
          MEDIA_TYPE.MP4,
          MEDIA_TYPE.APNG,
          MEDIA_TYPE.Images,
          MEDIA_TYPE.WebP,
          MEDIA_TYPE.GIF,
          MEDIA_TYPE.AlphaMaskVideo,
          // @ts-expect-error Select only the required subset of type fields here.
        ].includes(this.options.mediaType)
      ) {
        const exportImageFrameOptions = {
          canvas: containerCanvas,
          imageBuffers: [],
          startTime,
          oldTotalTime,
          newTotalTime,
        };

        await this.onExportImageFrame(exportImageFrameOptions, generation);
      } else if (this.options.mediaType === 'WebM') {
        await this.onExportWebMFrame(containerCanvas, generation);
      }
    } catch (e: unknown) {
      logger('log', [...loggerPrefix, 'run task error'], e);
      if (this.isRunActive(generation)) {
        this.onTaskDone(false);
      }
    }
  }

  /** Clear all progress and cache fields related to the task. */
  private clearTaskInfo (): void {
    this.currentTaskIndex = 0;
    this.currentTask = undefined;
    this.completedTaskPercentArray = [];
    this.currentTaskFrameIndex = 0;
    this.currentTaskTotalFrames = 0;
    this.allTaskFrames = 0;
    this.currentTaskInTranscodingFrameIndex = 0;
    this.allSuccessTaskInfos = [];
    this.allSuccessTaskBuffers = [];
    this.allSuccessTaskExtraBuffers = [];
    this.allTaskSuccess = true;
  }

  /** Clean up the FFmpeg instance and its internal residual files, and terminate the worker. */
  private clearFFMpegCore (): void {
    if (this.ffmpegCore) {
      // The `terminate` method releases the entire WASM file system without requiring an asynchronous delete request.
      this.imageFileNames = [];
      this.ffmpegCore.terminate();
      this.ffmpegCore = undefined;
    }
  }

  /** Close and release the img2webp example. */
  private clearImage2WebPCore (): void {
    if (this.img2WebPCore) {
      this.img2WebPCore.FS.quit();
      this.img2WebPCore = undefined;
    }
  }

  /** Stop MediaRecorder and clear the recorded segments. */
  private clearMediaRecorder (): void {
    this.webMRecorder?.dispose();
    this.webMRecorder = undefined;
  }

  /** Remove all event listeners from the current instance. */
  private clearAllListeners (): void {
    for (const listener of this.getListeners('ready')) {
      this.off('ready', listener);
    }
    for (const listener of this.getListeners('progress')) {
      this.off('progress', listener);
    }
    for (const listener of this.getListeners('done')) {
      this.off('done', listener);
    }
    for (const listener of this.getListeners('finish')) {
      this.off('finish', listener);
    }
    for (const listener of this.getListeners('error')) {
      this.off('error', listener);
    }
  }

  /** Cancel export: trigger failure cleanup, reset state, and release all resources. */
  onCancel (): void {
    if (this.canceled) {
      return;
    }
    this.runGeneration++;
    this.initGeneration++;
    this.running = false;
    this.status = STATUS_MAP.DISPOSE;
    this.cancelCurrentTask?.();
    this.cancelCurrentTask = undefined;
    this.onFinish(false, this.allSuccessTaskInfos, this.allSuccessTaskBuffers, this.allSuccessTaskExtraBuffers);
    this.onReset();
    this.clearMediaRecorder();
    this.clearFFMpegCore();
    this.clearImage2WebPCore();
    logger('log', loggerPrefix, 'canceled');
  }

  /**
   * Serially execute all export tasks, load scenes sequentially, collect products, and trigger finish.
   * @param options Export all task configurations
   */
  async onExport (options: ExportParams): Promise<void> {
    if (this.disposed) {
      throw new Error('[Exporter] Cannot export after dispose.');
    }
    if (this.running) {
      throw new Error('[Exporter] An export is already running.');
    }
    this.running = true;
    const generation = ++this.runGeneration;
    const totalTasks = options.length;

    try {
      // 1. Ensure that the encoding and decoding capabilities are ready, and reset the aggregation task status.
      if (this.status === STATUS_MAP.READY) {
        logger('log', [...loggerPrefix], 'readying');
        await this.initPromise;
      }
      if (this.disposed || generation !== this.runGeneration) {
        return;
      }
      if (this.status === STATUS_MAP.DISPOSE) {
        this.initPromise = this.onInit();
        const status = await this.initPromise;

        if (status === STATUS_MAP.DISPOSE) {
          throw new Error('init environment failed');
        }
      }
      if (!this.isRunActive(generation)) {
        return;
      }

      this.clearTaskInfo();

      // 2. Create or reuse runtime resources for the current exporter instance.
      const resources = this.runtime.ensure();

      this.player = resources.player;
      this.playerCanvas = resources.playerCanvas;
      const containerCanvas = resources.outputCanvas;

      this.setProgress({ allTaskFrames: countExportFrames(options) });

      const taskInfos = this.allSuccessTaskInfos;
      const buffers = this.allSuccessTaskBuffers;
      const extraBuffers: (FileBuffer|null)[] = [];

      this.allSuccessTaskExtraBuffers = extraBuffers;
      let allSuccess = true;

      // 3. Load and execute tasks serially to avoid concurrent sharing of encoder resources.
      for (const [i, option] of options.entries()) {
        if (!this.isRunActive(generation)) {
          allSuccess = false;

          break;
        }

        this.currentTaskIndex = i;

        this.currentTask = option;

        const { size, scene } = option;

        await new Promise<void>(resolve => {
          let settled = false;
          /** Only settle the current task waiter once and remove the corresponding event listener. */
          const settle = (): void => {
            if (settled) {
              return;
            }
            settled = true;
            this.off('done', onDone);
            if (this.cancelCurrentTask === settle) {
              this.cancelCurrentTask = undefined;
            }
            resolve();
          };
          /**
           * Collect results for a single task and end the current serial wait.
           * @param _ Tasks are referenced by the internal event.
           * @param success Is the single task successful?
           */
          const onDone = (_: ExportItemParams | undefined, success: boolean) => {
            if (!success) {
              allSuccess = false;
            }
            settle();
          };

          this.on('done', onDone);
          this.cancelCurrentTask = settle;
          void (async () => {
            try {
              if (!this.player) {
                throw new Error('player not found');
              }
              logger('log', [...loggerPrefix, 'export'], 'start', option);
              await this.runtime.loadScene(scene);
              if (!this.isRunActive(generation)) {
                settle();

                return;
              }

              const duration = this.config.oldTotalTime;
              const startTime = 0;

              this.setProgress({
                currentTaskFrameIndex: 0,
                currentTaskTotalFrames: resolveExportFrameCount(duration, this.config.fps),
              });
              const taskOptions = { size, startTime, containerCanvas };

              await this.runTask(taskOptions, generation);
            } catch (e) {
              logger('log', [...loggerPrefix, 'export error'], e);
              allSuccess = false;
              settle();
            }
          })();
        });
      }
      if (!this.isRunActive(generation)) {
        return;
      }
      // 4. Write the collected task results to the final aggregation state.
      this.allSuccessTaskInfos = taskInfos;
      this.allSuccessTaskBuffers = buffers;
      this.allSuccessTaskExtraBuffers = extraBuffers;
      this.allTaskSuccess = allSuccess;
    } catch (e) {
      if (this.isRunActive(generation)) {
        this.onError(e);
      }
      this.allTaskSuccess = false;
    }

    // 5. Dispatch completion exactly once after successful aggregation or error recovery.
    if (!this.isRunActive(generation)) {
      return;
    }
    this.running = false;
    if (totalTasks >= 1 && this.allTaskSuccess) {
      this.onFinish(true, this.allSuccessTaskInfos, this.allSuccessTaskBuffers, this.allSuccessTaskExtraBuffers);
    } else {
      this.onFinish(false, this.allSuccessTaskInfos, this.allSuccessTaskBuffers, this.allSuccessTaskExtraBuffers);
    }
  }

  /** Destroy instance: Release resources such as the player, helper, and listeners. */
  dispose (): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.runGeneration++;
    this.initGeneration++;
    this.running = false;
    this.cancelCurrentTask?.();
    this.cancelCurrentTask = undefined;
    this.status = STATUS_MAP.DISPOSE;

    this.onReset();

    this.clearMediaRecorder();
    this.clearFFMpegCore();
    this.clearImage2WebPCore();
    this.clearAllListeners();

    this.runtime.dispose();
    this.player = undefined;
    this.playerCanvas = undefined;

  }
}
