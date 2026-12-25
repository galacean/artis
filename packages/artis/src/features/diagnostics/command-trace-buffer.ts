import { serializeReplayArgs } from '../../utils/replay-utils';
import type { CommandLifecycleEvent, CommandPhase } from '../../core/command/types';
import { CommandTraceStatus } from '../../core/quality/stats-report/types';
import type {
  CommandSnapshot,
  CommandSnapshotReader,
} from '../../core/quality/error-monitor/types';
import type {
  CommandTraceEntry,
  InteractionSnapshot,
} from '../../core/quality/stats-report/types';
import type { CommandTraceCommand, CommandTraceListener, CommandTraceSource } from './types';

/** Internal Buffer run association; excluded from diagnostic reports and error snapshots. */
type InternalCommandTraceEntry = CommandTraceEntry & {
  readonly sourceRunId?: number;
};

/**
 * @internal
 * The latest trajectory capacity: diagnose internal constants, not as public configuration.
 */
export const COMMAND_TRACE_CAPACITY = 100;

/**
 * Save the diagnostic command trace in the order of actual occurrence, including the Command stage and the complete business parameters.
 */
export class CommandTraceBuffer implements CommandSnapshotReader {
  private readonly entries: InternalCommandTraceEntry[] = [];
  private readonly listeners = new Set<CommandTraceListener>();
  /** Avoid recording the same Command twice through backfill and lifecycle events. */
  private recordedCommands = new WeakSet<object>();
  /** Prevent old completion callbacks from overwriting earlier records with later-stage parameters of the same Command. */
  private latestEntries = new WeakMap<object, InternalCommandTraceEntry>();
  private readonly entriesBySourceRunId = new Map<number, InternalCommandTraceEntry>();
  private source?: CommandTraceSource;
  private unregisterSource?: () => void;
  private unregisterAfterExecute?: () => void;
  private readonly maxLength: number;
  /** Reject writes, subscriptions, and new sources after dispose so old paths cannot reuse disposed traces. */
  private disposed = false;

  /** @param maxLength Maximum retained length; defaults to 100, overridable only by tests/internal assembly. */
  constructor (maxLength: number = COMMAND_TRACE_CAPACITY) {
    if (!Number.isInteger(maxLength) || maxLength < 1) {
      throw new RangeError(`[CommandTraceBuffer] maxLength must be a positive integer, received ${maxLength}.`);
    }
    this.maxLength = maxLength;
  }

  /** Current number of trajectory entries. */
  get size (): number {
    return this.entries.length;
  }

  /**
   * Access the CommandService lifecycle; re-entrance will first terminate the old source.
   * @param source The source of the command lifecycle events and the afterExecute hook, which is the CommandService.
   * @returns The function for logging out; after calling, it cancels all subscriptions from this source.
   */
  attach (source: CommandTraceSource): () => void {
    if (this.disposed) {
      // The trajectory has been released, and the reusable function has been returned; the calling function does not need to check for null or undefined.
      return () => {};
    }
    this.detach();
    this.source = source;
    try {
      this.unregisterSource = source.onCommandLifecycle(event => this.recordLifecycle(event));
    } catch {
      this.unregisterSource = undefined;
    }
    try {
      // CommandService has already solidified the final replay in pushToHistory(). Directly passing in the pure data is sufficient.
      // Avoid calling serializer again in the trace layer, preventing side effects and duplicate work.
      if (source.addAfterExecuteWithRunId) {
        this.unregisterAfterExecute = source.addAfterExecuteWithRunId(
          (command, runId) => this.refreshReplay(command, command.replay, runId),
        );
      } else {
        this.unregisterAfterExecute = source.addAfterExecute?.(command => this.refreshReplay(command, command.replay));
      }
    } catch {
      this.unregisterAfterExecute = undefined;
    }

    return () => {
      if (this.source === source) {
        this.detach();
      }
    };
  }

  /** Unsubscribe from the CommandService's lifecycle. */
  detach (): void {
    try {
      this.unregisterSource?.();
    } catch {
      // Unbinding fails, but the trajectory's reading and cleaning continue.
    }
    try {
      this.unregisterAfterExecute?.();
    } catch {
      // replay listens for refresh events, and unbinding fails without affecting the reading and cleaning of the trajectory.
    }
    this.unregisterSource = undefined;
    this.unregisterAfterExecute = undefined;
    this.source = undefined;
  }

  /**
   * Subscribe for addition, update, and clear; Consume on-demand to read the current snapshot.
   * @param listener Listener for track changes.
   * @returns The function for logging out; called after it removes the listener.
   */
  subscribe (listener: CommandTraceListener): () => void {
    if (this.disposed) {
      return () => {};
    }
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  /**
   * Return plain-data copies in occurrence order; indices indicate positions only within this snapshot.
   * @param limit Read the number of the latest entries; default to the maximum retention length.
   * @returns Clone of the trajectory array after cloning.
   */
  getRecentEntries (limit: number = this.maxLength): CommandTraceEntry[] {
    const source = this.entries.slice(Math.max(0, this.entries.length - Math.max(0, limit)));

    return source.map(entry => this.cloneEntry(entry));
  }

  /**
   * The consumed command projection by ErrorMonitor is sorted in reverse chronological order by diagnostic trace time.
   * traceIndex represents the distance from the latest record; the latest is 0.
   * @param limit Read the number of records to be read.
   * @returns Take a snapshot of the command array.
   */
  getRecentCommands (limit: number): readonly CommandSnapshot[] {
    const total = this.entries.length;
    const start = Math.max(0, total - Math.max(0, limit));
    const snapshots: CommandSnapshot[] = [];

    for (let index = total - 1; index >= start; index--) {
      const entry = this.entries[index];

      snapshots.push({
        commandId: entry.commandId,
        traceIndex: total - 1 - index,
        params: entry.params ? serializeReplayArgs(entry.params).args : {},
        args: serializeReplayArgs(entry.args).args,
        replayable: entry.replayable,
      });
    }

    return snapshots;
  }

  /**
   * Record the executed Command that does not trigger lifecycle events.
   * @param command The command object to be supplemented.
   */
  recordExternal (command: CommandTraceCommand): void {
    if (!this.recordedCommands.has(command)) {
      this.recordCommand('execute', command);
    }
  }

  /**
   * After the Command completes and solidifies the serializer result, refresh the record of the most recent one.
   * Some commands obtain final item IDs or merged parameters only after execution, so lifecycle events do not yet have that data.
   * @param command The object representing the command executed immediately.
   * @param replay The command is solidified replay; the default is to call the serializer to capture the event locally.
   * @param sourceRunId The `runId` is used in the `CommandService` to precisely locate the same run of the command.
   */
  refreshReplay (
    command: CommandTraceCommand,
    replay?: { args: Record<string, unknown>; replayable: boolean },
    sourceRunId?: number,
  ): void {
    const entry = sourceRunId === undefined
      ? this.latestEntries.get(command)
      : this.entriesBySourceRunId.get(sourceRunId);

    if (!entry) {
      return;
    }
    const replaySnapshot = replay === undefined
      ? this.captureReplay(command)
      : serializeReplayArgs(replay.args);
    const nextReplay = {
      args: replaySnapshot.args,
      replayable: replay !== undefined ? replay.replayable && replaySnapshot.replayable : replaySnapshot.replayable,
    };

    if (entry.replayable === nextReplay.replayable && sameReplayArgs(entry.args, nextReplay.args)) {
      return;
    }
    Object.assign(entry, nextReplay);
    const index = this.entries.indexOf(entry);

    if (index >= 0) {
      this.emit({ type: 'update', index, entry });
    }
  }

  /** Returns whether the current interaction is unsubmitted and the type of the last command. */
  getInteractionSnapshot (): InteractionSnapshot {
    let active = false;
    let actionType: string | undefined;

    try {
      active = this.source?.isInInteraction === true;
      actionType = this.source?.interactionCommandId;
    } catch {
      // Handle when the source is not readable by ignoring the interaction.
    }
    const last = this.entries[this.entries.length - 1];

    if (!active) {
      return { active: false };
    }
    const resolvedType = actionType ?? last?.commandId;

    return resolvedType === undefined
      ? { active: true }
      : { active: true, actionType: resolvedType };
  }

  /** Clear traces; old asynchronous callbacks must not update new traces. */
  clear (): void {
    this.entries.length = 0;
    this.recordedCommands = new WeakSet<object>();
    this.latestEntries = new WeakMap<object, InternalCommandTraceEntry>();
    this.entriesBySourceRunId.clear();
    this.emit({ type: 'clear' });
  }

  /** Release the source and subscription; release after the write operation is completed. */
  dispose (): void {
    this.disposed = true;
    this.detach();
    this.listeners.clear();
    this.clear();
  }

  /** The unified entry point for lifecycle events; split by event fields and handed over to recordCommand. */
  private recordLifecycle (event: CommandLifecycleEvent): void {
    this.recordCommand(event.phase, event.command, event.failed, event.rawCompletion, event.runId);
  }

  /**
   * Each actual phase is recorded separately, with the state updated by referencing the corresponding entry.
   * @param phase The current command stage.
   * @param command The command object for the current execution.
   * @param failed Whether lifecycle marked failure; failed entries freeze immediately and stop tracking completion
   * @param rawCompletion The original `Promise` passed to the lifecycle hook; observe it to record the true failure state.
   * @param sourceRunId The `runId` assigned by the `CommandService`; defaults to the external import.
   */
  private recordCommand (
    phase: CommandPhase,
    command: CommandTraceCommand,
    failed = false,
    rawCompletion?: Promise<void>,
    sourceRunId?: number,
  ): void {
    if (this.disposed || command.recordable === false) {
      return;
    }
    this.recordedCommands.add(command);
    // Lifecycle completion collects mutation and resolves even on failure; observe the original Promise for status.
    const completion = rawCompletion ?? command.completion;
    const initialReplay = command.replay;
    const entry: InternalCommandTraceEntry = {
      ...(sourceRunId === undefined ? {} : { sourceRunId }),
      commandId: command.commandId,
      phase,
      ...this.captureParams(command),
      ...this.captureReplay(command),
      status: failed ? CommandTraceStatus.FAILED
        : completion ? CommandTraceStatus.PENDING : CommandTraceStatus.COMPLETED,
    };

    this.latestEntries.set(command, entry);
    if (sourceRunId !== undefined) {
      this.entriesBySourceRunId.set(sourceRunId, entry);
    }
    this.entries.push(entry);
    if (this.entries.length > this.maxLength) {
      for (const removed of this.entries.splice(0, this.entries.length - this.maxLength)) {
        this.forgetEntry(removed);
      }
    }
    this.emit({ type: 'append', entry });
    if (!failed && completion) {
      const finish = (status: CommandTraceStatus): void => {
        this.settle(
          command,
          entry,
          status,
          command.serializeReplay !== undefined || command.replay !== initialReplay,
        );
      };

      void completion.then(
        () => finish(CommandTraceStatus.COMPLETED),
        () => finish(CommandTraceStatus.FAILED),
      );
    }
  }

  /**
   * Command-declared key parameters are for error diagnostics only; omit the field when undeclared.
   * @param command Capture the command object to handle critical parameters.
   */
  private captureParams (command: CommandTraceCommand): Pick<CommandTraceEntry, 'params'> {
    if (command.params === undefined) {
      return {};
    }

    return { params: serializeReplayArgs(command.params).args };
  }

  /**
   * Prioritize the use of the replay; fall back to the serializer only if the replay is not available.
   * @param command Capture the command object to handle replay parameters.
   */
  private captureReplay (command: CommandTraceCommand): Pick<CommandTraceEntry, 'args' | 'replayable'> {
    const currentReplay = command.replay;
    let replay = currentReplay;
    let serializationFailed = false;
    let serializerReplayable: boolean | undefined;

    try {
      const serialized = command.serializeReplay?.();

      if (serialized !== undefined) {
        serializerReplayable = serialized.replayable;
      }
      if (
        serialized !== undefined
        && (serialized.replayable || Object.keys(serialized.args).length > 0 || currentReplay === undefined)
      ) {
        replay = serialized;
      }
    } catch {
      serializationFailed = true;
    }
    const snapshot = serializeReplayArgs(replay?.args ?? {});

    return {
      args: snapshot.args,
      replayable: !serializationFailed
        && (serializerReplayable ?? replay?.replayable === true)
        && snapshot.replayable,
    };
  }

  /**
   * Settle the current run; evicted or cleared entries must not borrow new entries' indices.
   * @param command The command object associated with this entry, used to confirm the replay refresh target.
   * @param entry Internal entries waiting for settlement.
   * @param status the final state of completion
   * @param refreshReplay Do you need to refresh the replay projection before settling?
   */
  private settle (
    command: CommandTraceCommand,
    entry: InternalCommandTraceEntry,
    status: CommandTraceStatus,
    refreshReplay = false,
  ): void {
    const index = this.entries.indexOf(entry);

    if (index < 0 || entry.status !== CommandTraceStatus.PENDING) {
      return;
    }
    if (refreshReplay && this.latestEntries.get(command) === entry) {
      Object.assign(entry, this.captureReplay(command));
    }
    entry.status = status;
    this.emit({ type: 'update', index, entry });
  }

  /** Clear runId indices when entries are evicted so old runs cannot retain mappings. */
  private forgetEntry (entry: InternalCommandTraceEntry): void {
    if (entry.sourceRunId !== undefined && this.entriesBySourceRunId.get(entry.sourceRunId) === entry) {
      this.entriesBySourceRunId.delete(entry.sourceRunId);
    }
  }

  /** Clone internal entries and ensure that the external copy does not contain the running fields. */
  private cloneEntry (entry: InternalCommandTraceEntry): CommandTraceEntry {
    return {
      commandId: entry.commandId,
      phase: entry.phase,
      replayable: entry.replayable,
      status: entry.status,
      args: serializeReplayArgs(entry.args).args,
      ...(entry.params !== undefined ? { params: serializeReplayArgs(entry.params).args } : {}),
    };
  }

  /**
   * Broadcast changes to subscribers; entries are unified cloned by this method and passed to the point as the internal entry.
   * @param change Add/Update/Reset Three Types of Change Events
   */
  private emit (
    change:
      | { type: 'clear' }
      | { type: 'append'; entry: InternalCommandTraceEntry }
      | { type: 'update'; index: number; entry: InternalCommandTraceEntry },
  ): void {
    for (const listener of this.listeners) {
      try {
        listener(change.type === 'clear' ? change : { ...change, entry: this.cloneEntry(change.entry) });
      } catch (error) {
        console.error('[CommandTraceBuffer] listener failed:', error);
      }
    }
  }
}

/**
 * Compare the de-identified `replay` parameter, preserving the differences in `undefined` fields.
 * @param left Left parameter projection
 * @param right Right parameter projection
 */
function sameReplayArgs (left: Record<string, unknown>, right: Record<string, unknown>): boolean {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);

  if (leftKeys.length !== rightKeys.length) {
    return false;
  }

  return leftKeys.every(key => Object.hasOwn(right, key) && sameReplayValue(left[key], right[key]));
}

/** Compare a single `replay` value recursively: handle the original value, array, and plain object separately. */
function sameReplayValue (left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, index) => sameReplayValue(value, right[index]));
  }
  if (isReplayRecord(left) && isReplayRecord(right)) {
    return sameReplayArgs(left, right);
  }

  return false;
}

/** Determine if a value is an ordinary object literal for recursive comparison (not an array or a class instance). */
function isReplayRecord (value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const prototype: unknown = Object.getPrototypeOf(value);

  return prototype === Object.prototype || prototype === null;
}
