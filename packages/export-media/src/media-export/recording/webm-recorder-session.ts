const DEFAULT_STOP_TIMEOUT = 5000;

/**
 * @internal
 * Manage the single-time Canvas MediaRecorder recording and its asynchronous tailing.
 */
export class WebMRecorderSession {
  private readonly stream: MediaStream;
  private readonly recorder: MediaRecorder;
  private readonly chunks: Blob[] = [];
  private readonly completion: Promise<Blob>;
  private readonly stopTimeout: number;
  private resolveCompletion!: (blob: Blob) => void;
  private rejectCompletion!: (error: unknown) => void;
  private timeoutId: ReturnType<typeof setTimeout> | undefined;
  private settled = false;
  private released = false;
  private stopRequested = false;

  /**
   * Save non-empty recorded segments until the `stop` event is triggered and then assemble them.
   * @param event "Event emitted when a media data chunk is produced by the MediaRecorder."
   */
  private readonly handleData = (event: BlobEvent): void => {
    if (event.data.size > 0) {
      this.chunks.push(event.data);
    }
  };

  /** Complete recording after the browser dispatches the dataavailable event. */
  private readonly handleStop = (): void => {
    const blob = new Blob(this.chunks, {
      type: this.recorder.mimeType || 'video/webm',
    });

    if (blob.size === 0) {
      this.fail(new Error('[WebMRecorderSession] MediaRecorder 未产生有效数据。'));

      return;
    }
    this.succeed(blob);
  };

  /**
   * Convert the MediaRecorder error event to a completion rejection.
   * @param event "Error event on MediaRecorder"
   */
  private readonly handleError = (event: Event): void => {
    const recorderError = (event as Event & { error?: unknown }).error;

    this.fail(recorderError ?? new Error('[WebMRecorderSession] MediaRecorder 录制失败。'));
  };

  /**
   * Create and start a Canvas WebM recording immediately.
   * @param canvas need the canvas to record the output.
   * @param stopTimeout set the timeout for the final stop event
   */
  constructor (canvas: HTMLCanvasElement, stopTimeout = DEFAULT_STOP_TIMEOUT) {
    this.stopTimeout = stopTimeout;
    this.stream = canvas.captureStream(0);
    this.recorder = new MediaRecorder(this.stream, {
      mimeType: 'video/webm;codecs=vp9',
    });
    this.completion = new Promise<Blob>((resolve, reject) => {
      this.resolveCompletion = resolve;
      this.rejectCompletion = reject;
    });
    // dispose/timeout may precede the caller's await stop; attach a rejection handler early to prevent unhandled Promises.
    void this.completion.catch(() => undefined);

    this.recorder.addEventListener('dataavailable', this.handleData);
    this.recorder.addEventListener('stop', this.handleStop);
    this.recorder.addEventListener('error', this.handleError);
    try {
      this.recorder.start(0);
    } catch (error) {
      this.fail(error);
      this.release();
      throw error;
    }
  }

  /** Capture this frame after it has been drawn; the frame interval is scheduled by the export task at the FPS rate. */
  requestFrame (): void {
    const track = this.stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;

    track.requestFrame();
  }

  /**
   * Stop recording and wait for the browser to complete the final shard dispatch.
   * @returns non-empty WebM ArrayBuffer
   */
  async stop (): Promise<ArrayBuffer> {
    if (this.released) {
      throw new Error('[WebMRecorderSession] 录制会话已释放。');
    }

    if (!this.settled && this.timeoutId === undefined) {
      this.timeoutId = setTimeout(() => {
        this.fail(new Error(`[WebMRecorderSession] 等待 MediaRecorder stop 超时（${this.stopTimeout}ms）。`));
      }, this.stopTimeout);
      try {
        this.requestStop();
      } catch (error) {
        this.fail(error);
      }
    }

    try {
      const blob = await this.completion;
      const buffer = await blob.arrayBuffer();

      if (buffer.byteLength === 0) {
        throw new Error('[WebMRecorderSession] WebM 产物为空。');
      }

      return buffer;
    } finally {
      this.release();
    }
  }

  /** Cancel and reset the recorder, listener, and all MediaStream tracks. */
  dispose (): void {
    if (this.released) {
      return;
    }
    if (!this.settled) {
      this.fail(new Error('[WebMRecorderSession] 录制会话已取消。'));
    }
    this.release();
  }

  /**
   * Only one successful result should be settled.
   * @param blob Completed non-empty WebM data
   */
  private succeed (blob: Blob): void {
    if (this.settled) {
      return;
    }
    this.settled = true;
    this.clearTimeout();
    this.resolveCompletion(blob);
  }

  /**
   * Only settle the failure result once.
   * @param error Capture errors during the recording or tail phase.
   */
  private fail (error: unknown): void {
    if (this.settled) {
      return;
    }
    this.settled = true;
    this.clearTimeout();
    this.rejectCompletion(error);
  }

  /** Stop the recorder that is still active and release event and track resources. */
  private release (): void {
    if (this.released) {
      return;
    }
    this.released = true;
    this.clearTimeout();
    this.recorder.removeEventListener('dataavailable', this.handleData);
    this.recorder.removeEventListener('stop', this.handleStop);
    this.recorder.removeEventListener('error', this.handleError);
    try {
      this.requestStop();
    } catch {
      // MediaRecorder synchronous exceptions must not interrupt disposal/error cleanup.
    }
    for (const track of this.stream.getTracks()) {
      track.stop();
    }
    this.chunks.length = 0;
  }

  /** Ensure that each MediaRecorder requests a maximum of one stop(). */
  private requestStop (): void {
    if (this.stopRequested || this.recorder.state === 'inactive') {
      return;
    }
    this.stopRequested = true;
    this.recorder.stop();
  }

  /** Clear the `stop` waiting timeout timer. */
  private clearTimeout (): void {
    if (this.timeoutId !== undefined) {
      clearTimeout(this.timeoutId);
      this.timeoutId = undefined;
    }
  }
}
