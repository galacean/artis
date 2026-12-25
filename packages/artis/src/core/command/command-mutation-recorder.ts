import type {
  CommandMutation,
  CommandMutationSink,
  CommandMutationBatch,
} from './types';

type RecordedMutation = {
  mutation: CommandMutation;
  deferred: boolean;
}

/**
 * @internal
 * The mutation session for a single Command stage will continue to receive asynchronous writes before completion.
 */
export class CommandMutationSession {
  private readonly records: RecordedMutation[] = [];
  private synchronousPhaseFinished = false;
  private closed = false;
  private completion?: Promise<CommandMutationBatch>;

  /**
   * Explicitly exported mutation for safe delivery to asynchronous services.
   * @param mutation Item or scene change already committed by the low-level write entry point.
   */
  readonly sink: CommandMutationSink = mutation => {
    if (this.closed || isEmptyMutation(mutation)) {
      return;
    }
    this.records.push({
      mutation,
      deferred: this.synchronousPhaseFinished,
    });
  };

  /** The current synchronous mutation that has been confirmed. */
  get synchronousMutations (): CommandMutation[] {
    return normalizeMutations(
      this.records
        .filter(record => !record.deferred)
        .map(record => record.mutation),
    );
  }

  /** Mark the synchronous call stack as finished; all subsequent writes are deferred mutations. */
  finishSynchronousPhase (): void {
    this.synchronousPhaseFinished = true;
  }

  /**
   * Wait for the Command to complete, settle, and close the session.
   * Even if the mutation fails, it will still return the already submitted mutation; the original completion retains its own rejection.
   * @param completion Signal the asynchronous completion of the command; immediately settle the session upon omission.
   */
  complete (completion?: Promise<void>): Promise<CommandMutationBatch> {
    if (!this.completion) {
      /** Close the session and aggregate the changes made during the entire process. */
      const settle = (): CommandMutationBatch => {
        this.closed = true;
        const mutations = this.records.map(record => record.mutation);
        const deferredMutations = this.records
          .filter(record => record.deferred)
          .map(record => record.mutation);

        return {
          mutations: normalizeMutations(mutations),
          deferredMutations: normalizeMutations(deferredMutations),
        };
      };

      this.completion = completion
        ? completion.then(settle, settle)
        : Promise.resolve(settle());
    }

    return this.completion;
  }

  /** Close the session if synchronous execution throws, rejecting dangling asynchronous writes. */
  abort (): void {
    this.closed = true;
  }
}

/**
 * @internal
 * Collect elements and scenarios confirmed by the underlying write entry during the Command phase.
 */
export class CommandMutationRecorder {
  private readonly sessions: CommandMutationSession[] = [];

  /**
   * In an independent synchronous transaction, execute mutations and return a session that can be continued to completion.
   * @param action In the current transaction, perform a synchronous operation that produces a true write.
   */
  capture (action: () => void): CommandMutationSession {
    const session = new CommandMutationSession();

    this.sessions.push(session);
    try {
      action();
      session.finishSynchronousPhase();
    } catch (error) {
      session.abort();
      this.releaseSession(session);
      throw error;
    }
    this.releaseSession(session);

    return session;
  }

  /** Pop the current session and validate transaction stack order; abort all sessions and throw if out of order. @param session Session to release, expected at the stack top */
  private releaseSession (session: CommandMutationSession): void {
    const current = this.sessions.pop();

    if (current !== session) {
      this.sessions.length = 0;
      session.abort();
      throw new Error('[CommandMutationRecorder] transaction 栈顺序异常');
    }
  }

  /**
   * Record the actual mutations that have been committed within the current synchronous transaction; ignore if there is no active transaction.
   * @param mutation Item or scene change already committed by the low-level write entry point.
   */
  record (mutation: CommandMutation): void {
    this.sessions[this.sessions.length - 1]?.sink(mutation);
  }

  /** Capture the explicit export from the current Command session, to be recorded as a synchronous stack ends, allowing for asynchronous callbacks to continue. */
  captureSink (): CommandMutationSink | undefined {
    return this.sessions[this.sessions.length - 1]?.sink;
  }
}

/**
 * Check for missing valid targets or properties in the change log, suitable for filtering during record and summary.
 * @param mutation Elements or scenarios to be checked or updated.
 */
function isEmptyMutation (mutation: CommandMutation): boolean {
  if (mutation.type === 'item.property') {
    return mutation.itemId.length === 0 || mutation.propertyKeys.length === 0;
  }
  if (mutation.type === 'item.create' || mutation.type === 'item.delete') {
    return mutation.itemIds.length === 0;
  }

  return false;
}

/**
 * Merge records by item and change type, deduplicating property names and item IDs and removing empty changes.
 * @param mutations Collect changes in the order they were submitted.
 */
function normalizeMutations (mutations: CommandMutation[]): CommandMutation[] {
  const result: CommandMutation[] = [];
  const propertyMutations = new Map<string, Extract<CommandMutation, { type: 'item.property' }>>();

  type ItemListMutation = Extract<CommandMutation, { type: 'item.create' }>
    | Extract<CommandMutation, { type: 'item.delete' }>
  const itemMutations = new Map<'item.create' | 'item.delete', ItemListMutation>();
  let sceneRefresh: Extract<CommandMutation, { type: 'scene.refresh' }> | undefined;

  for (const mutation of mutations) {
    if (isEmptyMutation(mutation)) {
      continue;
    }
    if (mutation.type === 'item.property') {
      let normalized = propertyMutations.get(mutation.itemId);

      if (!normalized) {
        normalized = { type: 'item.property', itemId: mutation.itemId, propertyKeys: [] };
        propertyMutations.set(mutation.itemId, normalized);
        result.push(normalized);
      }
      for (const propertyKey of mutation.propertyKeys) {
        if (propertyKey.length > 0 && !normalized.propertyKeys.includes(propertyKey)) {
          normalized.propertyKeys.push(propertyKey);
        }
      }
      continue;
    }
    if (mutation.type === 'item.create' || mutation.type === 'item.delete') {
      let normalized = itemMutations.get(mutation.type);

      if (!normalized) {
        normalized = mutation.type === 'item.create'
          ? { type: 'item.create', itemIds: [] }
          : { type: 'item.delete', itemIds: [] };
        itemMutations.set(mutation.type, normalized);
        result.push(normalized);
      }
      for (const itemId of mutation.itemIds) {
        if (itemId.length > 0 && !normalized.itemIds.includes(itemId)) {
          normalized.itemIds.push(itemId);
        }
      }
      continue;
    }
    if (!sceneRefresh) {
      sceneRefresh = { type: 'scene.refresh' };
      result.push(sceneRefresh);
    }
  }

  return result.filter(mutation => !isEmptyMutation(mutation));
}
