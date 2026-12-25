import { createAbortError } from '../../utils/abort-error';

/**
 * @internal
 * The context for the layout task callback in the AssetImportService.
 */
export type AssetImportLayoutContext = {
  /** ID of placeholders for imports that are not yet completed, to be used for automatic fallback exclusion. */
  pendingIds: string[];
  /** The signal for canceling the current layout task. */
  signal: AbortSignal;
}

/**
 * @internal
 * The cancel and result handle for the layout task of the AssetImportService.
 */
export type AssetImportLayoutTaskHandle<T> = {
  promise: Promise<T>;
  /** Cancel the current queue or in-progress positioning task and make the task Promise reject. */
  cancel(): void;
}

type PendingTask = {
  pendingId: string;
  controller: AbortController;
}

/** Instance-level synchronization critical section in the AssetImportService. @internal */
export class AssetImportLayoutScheduler {
  private readonly tasks = new Set<PendingTask>();
  private readonly pendingCounts = new Map<string, number>();
  private tail: Promise<void> = Promise.resolve();
  private disposed = false;

  /**
   * Execute layout tasks sequentially; ensure that the task submits its position before proceeding, so that the next task sees the latest Store.
   * @param pendingId The ID of the placeholder element, which is used to exclude concurrent placements.
   * @param task Handle a layout task that receives a pending element ID and a cancellation signal.
   */
  schedule<T> (
    pendingId: string,
    task: (context: AssetImportLayoutContext) => T | Promise<T>,
  ): AssetImportLayoutTaskHandle<T> {
    if (this.disposed) {
      throw new Error('[Artis] AssetImportService 已销毁');
    }
    if (typeof pendingId !== 'string' || pendingId.length === 0) {
      throw new Error('[Artis] AssetImportService 布局任务 pendingId 不能为空');
    }

    const controller = new AbortController();
    const pendingTask = { pendingId, controller };

    this.tasks.add(pendingTask);
    this.pendingCounts.set(pendingId, (this.pendingCounts.get(pendingId) ?? 0) + 1);
    let released = false;
    /** Remove the task and release the count of pending tasks for the corresponding placeholder element. */
    const release = (): void => {
      if (released) {
        return;
      }
      released = true;
      this.tasks.delete(pendingTask);
      const count = this.pendingCounts.get(pendingId) ?? 0;

      if (count <= 1) {
        this.pendingCounts.delete(pendingId);
      } else {
        this.pendingCounts.set(pendingId, count - 1);
      }
    };

    const execution = this.tail.then(async () => {
      throwIfAborted(controller.signal);
      try {
        return await task({
          pendingIds: [...this.pendingCounts.keys()],
          signal: controller.signal,
        });
      } finally {
        release();
      }
    });

    this.tail = execution.then(() => undefined, () => undefined);

    let rejectAbort!: (error: Error) => void;
    const aborted = new Promise<never>((_resolve, reject) => {
      rejectAbort = reject;
    });
    /** Release the placeholder record for a canceled task and reject the Promise for the branch cancellation. */
    const onAbort = (): void => {
      release();
      rejectAbort(createAbortError(`布局任务 ${pendingId} 已取消`));
    };

    controller.signal.addEventListener('abort', onAbort, { once: true });
    const promise = Promise.race([execution, aborted]).finally(() => {
      controller.signal.removeEventListener('abort', onAbort);
      release();
    });

    void promise.catch(() => undefined);

    return {
      promise,
      /** Abort the layout task and notify its execution context and waiting party. */
      cancel: () => {
        controller.abort();
      },
    };
  }

  /** Cancel all in-progress layout tasks and disable further queuing. */
  dispose (): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    for (const task of [...this.tasks]) {
      task.controller.abort();
    }
  }
}

/**
 * Check for cancellation signals before the layout task is executed, and throw an `AbortError` if cancellation is requested.
 * @param signal The signal for canceling the current layout task.
 */
function throwIfAborted (signal: AbortSignal): void {
  if (signal.aborted) {
    throw createAbortError('布局任务已取消');
  }
}
