import type { Response } from 'express';
import type { RunSSEEvent } from '@galacean/artis-app-protocol';

export function formatSSEEvent (event: RunSSEEvent): string {
  return `id: ${event.eventId}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

export function prepareSSEResponse (response: Response): void {
  response.status(200).set({
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'Content-Type': 'text/event-stream; charset=utf-8',
  }).flushHeaders();
}

export function writeSSEEvent (response: Response, event: RunSSEEvent): void {
  response.write(formatSSEEvent(event));
}

export function writeSSEKeepAlive (response: Response): void {
  response.write(': keepalive\n\n');
}

export class SSEWriter {
  private readonly queue: { frame: string; bytes: number; resolve(): void; reject(error: Error): void }[] = [];
  private queuedBytes = 0;
  private blocked = false;
  private ending = false;
  private closed = false;
  private stallTimer?: ReturnType<typeof setTimeout>;
  private readonly maxQueuedBytes: number;
  private readonly maxQueuedEvents: number;
  private readonly stallTimeoutMs: number;
  private readonly onDrain = (): void => {
    if (!this.blocked || this.closed) {
      return;
    }
    this.blocked = false;
    clearTimeout(this.stallTimer);
    this.stallTimer = undefined;
    const written = this.queue.shift();

    if (written) {
      this.queuedBytes -= written.bytes;
      written.resolve();
    }
    this.flush();
  };
  private readonly onDisconnect = (): void => {
    this.abort(new Error('SSE connection closed.'));
  };

  constructor (private readonly response: Response, private readonly options: {
    maxQueuedBytes?: number;
    maxQueuedEvents?: number;
    stallTimeoutMs?: number;
    onClose?(): void;
  } = {}) {
    this.maxQueuedBytes = options.maxQueuedBytes ?? 8 * 1024 * 1024;
    this.maxQueuedEvents = options.maxQueuedEvents ?? 256;
    this.stallTimeoutMs = options.stallTimeoutMs ?? 30_000;
    if (![this.maxQueuedBytes, this.maxQueuedEvents, this.stallTimeoutMs].every(value => Number.isSafeInteger(value) && value > 0)) {
      throw new RangeError('SSE writer limits must be positive integers.');
    }
    response.on('drain', this.onDrain);
    response.on('close', this.onDisconnect);
    response.on('error', this.onDisconnect);
  }

  send (event: RunSSEEvent): Promise<void> {
    return this.enqueue(formatSSEEvent(event));
  }

  keepAlive (): void {
    if (!this.closed && !this.ending && this.queue.length === 0) {
      void this.enqueue(': keepalive\n\n').catch(() => undefined);
    }
  }

  end (): void {
    this.ending = true;
    this.flush();
  }

  abort (error = new Error('SSE connection closed.')): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.cleanup();
    for (const entry of this.queue.splice(0)) {
      entry.reject(error);
    }
    this.queuedBytes = 0;
    if (!this.response.destroyed) {
      this.response.destroy();
    }
  }

  private enqueue (frame: string): Promise<void> {
    if (this.closed || this.ending || this.response.destroyed || this.response.writableEnded) {
      return Promise.reject(new Error('SSE connection is not writable.'));
    }
    const bytes = Buffer.byteLength(frame);

    if (this.queue.length >= this.maxQueuedEvents || this.queuedBytes + bytes > this.maxQueuedBytes) {
      const error = new Error('SSE connection buffer exceeded its limit.');

      this.abort(error);

      return Promise.reject(error);
    }

    return new Promise<void>((resolve, reject) => {
      this.queue.push({ frame, bytes, resolve, reject });
      this.queuedBytes += bytes;
      this.flush();
    });
  }

  private flush (): void {
    if (this.closed || this.blocked) {
      return;
    }
    while (this.queue.length > 0) {
      const entry = this.queue[0];

      try {
        if (!this.response.write(entry.frame)) {
          this.blocked = true;
          this.stallTimer = setTimeout(() => {
            this.abort(new Error('SSE connection stalled before drain.'));
          }, this.stallTimeoutMs);
          this.stallTimer.unref?.();

          return;
        }
      } catch (error) {
        this.abort(error instanceof Error ? error : new Error('SSE write failed.'));

        return;
      }
      this.queue.shift();
      this.queuedBytes -= entry.bytes;
      entry.resolve();
    }
    if (this.ending) {
      this.closed = true;
      this.response.end();
      this.cleanup();
    }
  }

  private cleanup (): void {
    clearTimeout(this.stallTimer);
    this.stallTimer = undefined;
    this.response.off('drain', this.onDrain);
    this.response.off('close', this.onDisconnect);
    this.response.off('error', this.onDisconnect);
    this.options.onClose?.();
  }
}
