import type { CommandErrorReporter } from '../quality/error-monitor/types';
import { getCommandSettlement, getReportedCommandFailure, getReportedFailure } from './failure';
import type { HistoryManager } from '../history';
import { getCommandSyncSource, mergeSyncSources } from './types';
import type {
  Command,
  CommandPhase,
  CommandSyncSource,
  CommandFactory,
  CommandMutation,
  CommandMutationSink,
  CommandLifecycleEvent,
} from './types';
import type { CommandRegistry } from './registry';
import { CompositeCommand } from './commands/common/composite-command';
import { ATOMIC_PLAN_COMMAND_IDS, AtomicCommandPlan } from './commands/common/atomic-command-plan';
import type {
  AtomicCommandStep,
  AtomicPlanCommandId,
  AtomicCommandPlanResult,
} from './commands/common/atomic-command-plan';
import type { ErrorPhase, AnyArtisErrorInfo } from '../quality/error-monitor';
import { serializeReplayArgs } from '../../utils';
import { CommandMutationRecorder } from './command-mutation-recorder';
import type { CommandMutationSession } from './command-mutation-recorder';

/** Preserve the built-in Command ID editor completion while allowing custom string IDs. */
type CommandId = keyof CommandRegistry | (string & {})

type AfterExecute = (command: Command, batchSource?: CommandSyncSource) => void

/** Records of a single command execution or update in a batch. */
type CommandBatchEntry = {
  /** The executed subcommand whose asynchronous write may not be complete. */
  readonly command: Command;
  /** The identifier for the current lifecycle execution, used to update the corresponding command trace when batch submissions are made. */
  readonly runId: number;
}

function isWriteOnly (command: Command): boolean {
  return command instanceof CompositeCommand
    ? command.children.every(isWriteOnly)
    : (command.completionKind ?? 'write') === 'write';
}

const ATOMIC_PLAN_COMMANDS = new Set<AtomicPlanCommandId>(ATOMIC_PLAN_COMMAND_IDS);

/**
 * @internal
 * Before the Command is created, perform validation to throw an exception to reject the current execution.
 * Artis assembles the editing-state guard; business code should not replace it.
 * @param commandId Command Type ID
 * @param args Command factory parameters
 */
export type CommandGuard = (commandId: string, args: unknown) => void

/**
 * @internal
 * Handle Command exceptions and return a reusable error snapshot.
 * Used by error monitoring and event assembly; not a callback contract for externally registered Commands.
 * @param error Original exception
 * @param phase Command phase in which the exception occurred
 * @param ctx Error context
 */
export type CommandErrorEventHandler = (
  error: unknown,
  phase: ErrorPhase,
  ctx: { commandId: string },
) => AnyArtisErrorInfo | undefined

/** Register, execute, and coordinate historical, interactive, and batch command services. */
export class CommandService {
  private factories = new Map<string, CommandFactory>();
  private historyManager: HistoryManager;

  /** The command for unlogged interaction. */
  private interactionCommand: Command | undefined;
  /** The flag indicating the first/last lifecycle run corresponding to the initial/replace write into history for the current interaction. */
  private interactionRunId: number | undefined;
  /** Is the system in an interactive state. */
  private _isInInteraction = false;
  /** The `setAfterExecute` function is a single callback managed by it. */
  private afterExecuteCallback?: AfterExecute;
  /** The collection of callbacks executed after the command is executed. */
  private afterExecuteCallbacks = new Set<(command: Command) => void>();
  /** Stable-running diagnostic callback with no alteration to the existing `afterExecute(command)` form. */
  private afterExecuteTraceCallbacks = new Set<(command: Command, runId: number) => void>();

  /** Collection of command lifecycle subscriptions. */
  private lifecycleListeners = new Set<(event: CommandLifecycleEvent) => void>();
  /** The monotonic-increasing Command phase identifier within the current instance. */
  private lifecycleRunId = 0;
  /** The function for unhooking the history lifecycle bridge. */
  private disposeHistoryBridge: (() => void) | undefined;
  /** The unregistration function of the history undo/redo transaction wrapper. */
  private disposeHistoryExecutionInterceptor: (() => void) | undefined;
  /** Collect the underlying elements of the mutation collector during the synchronous Command phase. */
  private readonly mutationRecorder = new CommandMutationRecorder();
  /** History stores mutations that were pending during the lifecycle callback before they are actually executed. */
  private readonly historyMutations = new WeakMap<Command, {
    phase: 'undo' | 'redo';
    session: CommandMutationSession;
  }>();

  /** Batch nesting depth; write history only at the end of the outermost iteration. */
  private batchDepth = 0;
  /** Collect sub-commands in order, including those that participate in scene synchronization but do not write to history. */
  private batch: CommandBatchEntry[] = [];

  /** The error reporting port for the command injected on demand. */
  private errorReporter?: CommandErrorReporter;

  /** Export the business error event. */
  private errorEventHandler?: CommandErrorEventHandler;

  /** Command execution guard. */
  private guard?: CommandGuard;
  /** Guard for editing state. */
  private editableGuard?: CommandGuard;
  /** When disposing, increment, and prevent the old asynchronous command from being rewritten in the new lifetime. */
  private lifecycleGeneration = 0;
  private readonly pending = new Set<Promise<unknown>>();
  private readonly pendingWrites = new Set<Promise<unknown>>();

  /**
   * Create an independent command service that binds the undo and redo events of the history manager.
   * The canvas is provided by `artis.command` to access registered built-in commands.
   * @param historyManager This service uses the historical management system.
   */
  constructor (historyManager: HistoryManager) {
    this.historyManager = historyManager;
    this.disposeHistoryExecutionInterceptor = historyManager.addCommandExecutionInterceptor(
      (phase, command, execute) => {
        const session = this.captureCommandPhase(phase, command, execute);

        this.historyMutations.set(command, { phase, session });
      },
    );
    // Bridge history undo/redo to central event in the lifecycle.
    this.disposeHistoryBridge = historyManager.addOnChange(operation => {
      if (operation.type === 'undo' || operation.type === 'redo') {
        const command = operation.command;

        if (command) {
          this.observeCompletion(command, operation.type === 'undo' ? 'command-undo' : 'command-redo');
          const captured = this.historyMutations.get(command);
          const session = captured?.phase === operation.type
            ? captured.session
            : this.mutationRecorder.capture(() => undefined);

          this.historyMutations.delete(command);
          this.emitLifecycle(operation.type, command, session);
        }
      }
    });
  }

  /**
   * @internal
   * Replace the callback executed after the Command is performed.
   * The data write callback for unified data rollback during instance assembly process is installed; use `addAfterExecute` or `onCommandLifecycle` for business subscription.
   * @param callback Execute the callback after the operation.
   */
  setAfterExecute (callback: AfterExecute): void {
    this.afterExecuteCallback = callback;
  }

  /**
   * Add the callback for the command executed.
   * @param callback Execute the callback after the operation.
   * @returns Unregister function
   */
  addAfterExecute (callback: (command: Command) => void): () => void {
    this.afterExecuteCallbacks.add(callback);

    return () => this.afterExecuteCallbacks.delete(callback);
  }

  /**
   * @internal
   * Subscribe to the replay with the `run` flag set.
   * This port provides `Command` and `runId` for diagnostic trajectories. The ordinary `afterExecute` callback only receives `Command`.
   * @param callback The completed history/replay command and its corresponding lifecycle runId are solidified.
   */
  addAfterExecuteWithRunId (callback: (command: Command, runId: number) => void): () => void {
    this.afterExecuteTraceCallbacks.add(callback);

    return () => this.afterExecuteTraceCallbacks.delete(callback);
  }

  /**
   * Remove the callback executed after the Command is executed.
   * @param callback Callback to remove
   */
  removeAfterExecute (callback: (command: Command) => void): void {
    if (this.afterExecuteCallback === callback) {
      this.afterExecuteCallback = undefined;
    }
    this.afterExecuteCallbacks.delete(callback);
  }

  /**
   * Subscribe to the Command's lifecycle events.
   * @param listener Lifecycle listener
   * @returns Unregister function
   */
  onCommandLifecycle (listener: (event: CommandLifecycleEvent) => void): () => void {
    this.lifecycleListeners.add(listener);

    return () => this.lifecycleListeners.delete(listener);
  }

  /**
   * Notify of lifecycle events.
   * @param phase Lifecycle phase
   * @param command Command instance
   * @param session Collect changesets for both synchronous and asynchronous writes.
   * @param failed Did the current execution fail; the failure event will be propagated to all lifecycle subscribers.
   */
  private emitLifecycle (
    phase: CommandPhase,
    command: Command,
    session: CommandMutationSession,
    failed = false,
  ): number {
    const runId = ++this.lifecycleRunId;
    const rawCompletion = command.completion;
    const event: CommandLifecycleEvent = {
      runId,
      phase,
      command,
      ...(failed ? { failed } : {}),
      ...(rawCompletion ? { rawCompletion } : {}),
      mutations: session.synchronousMutations,
      completion: session.complete(rawCompletion && getCommandSettlement(rawCompletion)),
    };

    if (rawCompletion) {
      // Wait for mutations to be collected, ensuring that the data write subscription is restored before the waiting party.
      this.observePending(event.completion);
      this.observeWrites(command, event.completion);
    }
    for (const listener of this.lifecycleListeners) {
      try {
        listener(event);
      } catch (error) {
        console.error('[CommandService] lifecycle listener failed:', error);
      }
    }

    return runId;
  }

  /**
   * Log the committed changes to the synchronous call stack of the command.
   * @param mutation Item or scene change already committed by the low-level write entry point.
   */
  recordMutation (mutation: CommandMutation): void {
    this.mutationRecorder.record(mutation);
  }

  /**
   * In the synchronous phase of execute, undo, or redo, capture the record function and pass it to the asynchronous write.
   * The completion settlement function for the current phase is invalid after its effect.
   */
  captureMutationSink (): CommandMutationSink | undefined {
    return this.mutationRecorder.captureSink();
  }

  /**
   * The callback to be invoked after the Command is executed.
   * @param command The executed command
   * @param runId The identifier of the run ID assigned to the lifecycle event subscription; triggered by synchronous subscription to the diagnostic write.
   * @param batchSource When including commands that are not in the history for use in scenario replay, this batch synchronous mode is provided.
   */
  private triggerAfterExecute (command: Command, runId?: number, batchSource?: CommandSyncSource): void {
    if (this.afterExecuteCallback) {
      this.triggerAfterExecuteCallback(this.afterExecuteCallback, command, batchSource);
    }
    for (const cb of this.afterExecuteCallbacks) {
      if (cb !== this.afterExecuteCallback) {
        this.triggerAfterExecuteCallback(cb, command);
      }
    }
    this.triggerAfterExecuteTrace(command, runId);
    // lifecycle is independent of data write-back; undo/redo is bridged by History change.
  }

  /**
   * Trigger the diagnostic write subscription with `runId` only, without triggering ordinary `afterExecute`.
   * @param command The executed command
   * @param runId Lifecycle event allocation ID; defaults to skipping.
   */
  private triggerAfterExecuteTrace (command: Command, runId?: number): void {
    if (runId === undefined) {
      return;
    }
    for (const cb of this.afterExecuteTraceCallbacks) {
      try {
        cb(command, runId);
      } catch (error) {
        console.error('[CommandService] afterExecute trace listener failed:', error);
      }
    }
  }

  /**
   * Isolate individual data write subscribers to prevent exceptions.
   * @param callback Data write subscribers
   * @param command The executed command
   * @param batchSource The synchronous approach required for batch execution.
   */
  private triggerAfterExecuteCallback (callback: AfterExecute, command: Command, batchSource?: CommandSyncSource): void {
    try {
      if (batchSource && batchSource !== getCommandSyncSource(command)) {
        callback(command, batchSource);
      } else {
        callback(command);
      }
    } catch (error) {
      console.error('[CommandService] afterExecute listener failed:', error);
    }
  }

  /**
   * @internal
   * Set the port for reporting command errors.
   * The Artis diagnostic assembly process is injected.
   * @param reporter Error reporting on the port command.
   */
  setErrorMonitor (reporter?: CommandErrorReporter): void {
    this.errorReporter = reporter;
  }

  /**
   * @internal
   * Set the Command error event handler.
   * The Artis event assembly process is injected.
   * @param handler Error event handler
   */
  setErrorEventHandler (handler?: CommandErrorEventHandler): void {
    this.errorEventHandler = handler;
  }

  /**
   * Unsubscribe from historical subscriptions and release the command factory and callbacks. Independent services are released by the creator.
   * The `artis.command` is released when the Artis instance is destroyed.
   */
  dispose (): void {
    this.lifecycleGeneration++;
    this.disposeHistoryBridge?.();
    this.disposeHistoryBridge = undefined;
    this.disposeHistoryExecutionInterceptor?.();
    this.disposeHistoryExecutionInterceptor = undefined;
    this.factories.clear();
    this.interactionCommand = undefined;
    this.interactionRunId = undefined;
    this._isInInteraction = false;
    this.cancelBatch();
    this.afterExecuteCallback = undefined;
    this.afterExecuteCallbacks.clear();
    this.afterExecuteTraceCallbacks.clear();
    this.lifecycleListeners.clear();
    this.guard = undefined;
    this.editableGuard = undefined;
    this.errorReporter = undefined;
    this.errorEventHandler = undefined;
  }

  /**
   * @internal
   * The current pending interaction command type, for diagnostic purposes.
   */
  get interactionCommandId (): string | undefined {
    return this.interactionCommand?.commandId;
  }

  /**
   * @internal
   * Set the Command execution guard before it is executed.
   * The entry point for the application is installed via command. The business logic is controlled by the public preference and command.
   * @param guard Guard function
   */
  setCommandGuard (guard?: CommandGuard): void {
    this.guard = guard;
  }

  /**
   * Execute the Editor state and Command guard in sequence.
   * @param commandId Command Type ID
   * @param args Command factory parameters
   */
  private runGuards (commandId: string, args: unknown): void {
    this.editableGuard?.(commandId, args);
    this.guard?.(commandId, args);
  }

  /**
   * Determine whether to report the Command exception.
   * @param error Command Exception
   * @returns Whether reporting is needed
   */
  private isReportableCommandError (error: unknown): boolean {
    return error == null || (error as { code?: string }).code !== 'IGNORED_INTERACTION';
  }

  /**
   * Send exceptions to the business event and monitoring channels.
   * @param error Original exception
   * @param phase Command phase in which the exception occurred
   * @param commandId ID of the command type that raised the exception
   */
  private reportCommandError (error: unknown, phase: ErrorPhase, commandId: string, reported?: AnyArtisErrorInfo | true): void {
    if (!this.isReportableCommandError(error)) {
      return;
    }
    const ctx = { commandId };
    let capturedInfo: AnyArtisErrorInfo | undefined = reported === true ? undefined : reported;

    try {
      if (reported === undefined) {
        capturedInfo = this.errorEventHandler?.(error, phase, ctx);
      }
    } catch (eventError) {
      // Error listeners themselves cannot cover the original Command exception.
      console.error('[CommandService] artis.error listener failed:', eventError);
    }
    try {
      this.errorReporter?.report(error, phase, ctx, capturedInfo);
    } catch (monitorError) {
      // Monitoring infrastructure failures cannot cover the original Command exceptions.
      console.error('[CommandService] ErrorMonitor reporter failed:', monitorError);
    }
  }

  /**
   * Report asynchronous Command exception.
   * @internal
   * @param error Original exception
   * @param phase Command phase in which the exception occurred
   * @param commandId ID of the command type that raised the exception
   */
  reportError (error: unknown, phase: ErrorPhase, commandId: string): void {
    this.reportCommandError(error, phase, commandId);
  }

  /**
   * Observe the asynchronous run projection, reusing the Command error channel on rejection without changing the synchronous API.
   * @param command "Command with completion"
   * @param phase Lifecycle phase corresponding to completion
   */
  private observeCompletion (command: Command, phase: ErrorPhase): void {
    const completion = command.completion;

    if (command.ready && command.ready !== completion) {
      this.observePending(command.ready);
    }
    if (!completion) {
      return;
    }
    void completion.catch((error: unknown) => {
      const reported = getReportedCommandFailure(completion, error)
        ?? getReportedFailure({ failures: [...(command.failures ?? [])] }, error);

      this.reportCommandError(error, phase, command.commandId, reported);
    });
  }

  /** Publish lifecycle events for synchronous failures too, ensuring every actual run has a definite settled state. */
  private captureCommandPhase (phase: CommandPhase, command: Command, action: () => void): CommandMutationSession {
    try {
      return this.mutationRecorder.capture(action);
    } catch (error) {
      this.observeCompletion(command, phase === 'execute' ? 'command-execute' : phase === 'undo' ? 'command-undo' : 'command-redo');
      this.emitLifecycle(phase, command, this.mutationRecorder.capture(() => undefined), true);
      throw error;
    }
  }

  /**
   * In the mutation transaction, run a single Command phase, and send lifecycle and asynchronous errors uniformly.
   * @param phase Lifecycle phase
   * @param command The current command.
   * @param action Current stage's synchronous write
   */
  private runCommandPhase (phase: CommandPhase, command: Command, action: () => void): number {
    const session = this.captureCommandPhase(phase, command, action);
    const errorPhase: ErrorPhase = phase === 'execute'
      ? 'command-execute'
      : phase === 'undo' ? 'command-undo' : 'command-redo';

    this.observeCompletion(command, errorPhase);

    return this.emitLifecycle(phase, command, session);
  }

  /**
   * @internal
   * Set the editing guard.
   * By Artis installing the current editing state during the instance's lifecycle.
   * @param guard Guard function; undefined indicates clearing.
   */
  setEditableGuard (guard?: CommandGuard): void {
    this.editableGuard = guard;
  }

  /**
   * "Append replay information and write the Command to history."
   * Lifecycle events record diagnostic traces independently; this code manages only the undo/redo stacks.
   * @param command Command to record
   */
  private pushToHistory (command: Command): void {
    if (!this.shouldRecord(command)) {
      return;
    }
    this.finalizeReplay(command);
    this.historyManager.push(command);
  }

  /**
   * Finalize replay data from the current state.
   * The history push and batch command trajectory refresh share the same contract: serializer results take precedence, with no serializer, replay at the parameter level is retained.
   * @param command Command to finalize
   */
  private finalizeReplay (command: Command): void {
    if (command.serializeReplay) {
      command.replay = command.serializeReplay();
    } else {
      command.replay ??= { args: {}, replayable: false };
    }
  }

  /**
   * Complete the synchronization of command history and data; asynchronous commands are only submitted after the completion command succeeds.
   * @param command The executed command.
   * @param runId The unique identifier for the lifecycle event that is used for afterExecute diagnostic replay of the same run.
   */
  private finalizeExecute (command: Command, runId?: number): void {
    if (this.isInBatch && runId !== undefined) {
      this.batch.push({ command, runId });

      return;
    }
    const completion = command.deferHistoryUntilCompletion === true ? command.completion : undefined;

    if (!completion) {
      this.pushToHistory(command);
      this.triggerAfterExecute(command, runId);

      return;
    }
    const generation = this.lifecycleGeneration;

    void completion.then(() => {
      if (generation !== this.lifecycleGeneration) {
        return;
      }
      this.pushToHistory(command);
      this.triggerAfterExecute(command, runId);
    }).catch(() => {
      // observeCompletion already handles reporting; failed transactions neither enter history nor trigger data commits.
    });
  }

  /**
   * Check if the executed command generated any historical changes that need to be rolled back.
   * @param command The executed command
   * @returns Should we write it into history?
   */
  private shouldRecord (command: Command): boolean {
    if (command.isHistorical === false) {
      return false;
    }
    if (command instanceof CompositeCommand) {
      return command.children.some(child => this.shouldRecord(child));
    }

    return true;
  }

  /**
   * Register a Command factory; the registry constrains parameter and return types for built-in IDs.
   * The type of the custom ID parameter is derived from the annotation on the factory function's parameter.
   * @param commandId Command Type ID
   * @param factory Command Factory
   */
  registerCommand<const K extends CommandId, A = unknown> (
    commandId: K,
    factory: CommandFactory<
      K extends keyof CommandRegistry ? CommandRegistry[K]['args'] : A,
      K extends keyof CommandRegistry ? CommandRegistry[K]['result'] : Command
    >,
  ): void
  /**
   * Write the Command factory into the registry.
   *
   * @param commandId Command Type ID
   * @param factory Command Factory
   */
  registerCommand (commandId: string, factory: CommandFactory): void {
    this.factories.set(commandId, factory);
  }

  /**
   * The factory for the Logout Command.
   * @param commandId Command Type ID
   */
  unregisterCommand (commandId: string): void {
    this.factories.delete(commandId);
  }

  private observeWrites (command: Command, settlement: Promise<unknown>): void {
    if (command instanceof CompositeCommand && !isWriteOnly(command)) {
      // Navigation/interaction may wait on itself. Split only mixed batches; pure writes must await the parent mutation settling.
      for (const child of command.children) {
        if (child.completion) { this.observeWrites(child, getCommandSettlement(child.completion)); }
      }
    } else if ((command.completionKind ?? 'write') === 'write') {
      this.observePending(settlement, this.pendingWrites);
    }
  }

  private observePending (task: Promise<unknown>, pending = this.pending): void {
    pending.add(task);
    const removeTask = (): void => { pending.delete(task); };

    void task.then(removeTask, removeTask);
  }

  /** Wait for data to be written by operations generated by executing, revoking, and redoing, without waiting for user interaction sessions or scene transitions. */
  async waitForPendingWrites (): Promise<void> {
    while (this.pendingWrites.size) {
      await Promise.allSettled(this.pendingWrites);
    }
  }

  /** Wait for the command of this service to be settled, including new tasks registered during the waiting period. */
  async waitForIdle (): Promise<void> {
    while (this.pending.size) {
      await Promise.allSettled(this.pending);
    }
  }

  /**
   * Create and execute the Command, write the history to the current session.
   * @param commandId Command Type ID
   * @param args Command factory parameters
   * @returns The executed command
   */
  execute<K extends CommandId> (
    commandId: K,
    args: K extends keyof CommandRegistry ? CommandRegistry[K]['args'] : unknown,
  ): K extends keyof CommandRegistry ? CommandRegistry[K]['result'] : Command
  /**
   * Execute the Command factory implementation that has been parsed.
   * @param commandId Command Type ID
   * @param args Command factory parameters
   */
  execute (commandId: string, args: unknown): Command {
    try {
      const factory = this.factories.get(commandId);

      if (!factory) {
        throw new Error(`[CommandService] Command "${commandId}" not registered.`);
      }
      // Guard the code inside the `try` block: guard the error in the `catch` block, after filtering with `isReportableCommandError`.
      // IgnoredInteractionError (Business-level rejection) will not be sent to the error channel; all other guard exceptions will continue to send events/monitorings.
      this.runGuards(commandId, args);
      const command = factory(args);

      command.replay = serializeReplayArgs(args);
      const runId = this.runCommandPhase('execute', command, () => {
        command.execute();
      });

      this.finalizeExecute(command, runId);

      return command;
    } catch (error) {
      this.reportCommandError(error, 'command-execute', commandId);
      throw error;
    }
  }

  /**
   * Execute a set of synchronous document commands as a revocable transaction.
   * @param steps Two to four registered commands executed in order; each step's parameters depend on its command ID
   */
  executePlan (steps: readonly AtomicCommandStep[]): AtomicCommandPlanResult {
    if (steps.length < 2 || steps.length > 4 || this.isInBatch || this.isInInteraction
      || steps.some(step => !ATOMIC_PLAN_COMMANDS.has(step.commandId) || !this.factories.has(step.commandId))) {
      throw new Error('[CommandService] commandPlan requires 2 to 4 registered synchronous commands outside an interaction.');
    }
    const plan = new AtomicCommandPlan(steps, step => {
      this.runGuards(step.commandId, step.args);
      const child = this.factories.get(step.commandId)!(step.args);

      if (child.completion || child.ready || child.deferHistoryUntilCompletion === true) {
        throw new Error(`[CommandService] ${step.commandId} cannot run asynchronously in commandPlan.`);
      }
      child.replay = serializeReplayArgs(step.args);

      return child;
    });

    try {
      const runId = this.runCommandPhase('execute', plan, () => {
        plan.execute();
      });

      this.finalizeExecute(plan, runId);

      return plan;
    } catch (error) {
      this.reportCommandError(error, 'command-execute', plan.commandId);
      throw error;
    }
  }

  /**
   * Return the ID of the synchronous command that is registered and supports `executePlan()`.
   * @returns The current instance is available for the command ID of atomic transactions.
   */
  getAtomicPlanCommands (): AtomicPlanCommandId[] {
    return [...ATOMIC_PLAN_COMMANDS].filter(commandId => this.factories.has(commandId));
  }

  /**
   * Start command interaction and execute the first Command.
   * @param commandId Command Type ID
   * @param args Command factory parameters
   * @returns Current interaction command
   */
  beginInteraction<K extends CommandId> (
    commandId: K,
    args: K extends keyof CommandRegistry ? CommandRegistry[K]['args'] : unknown,
  ): K extends keyof CommandRegistry ? CommandRegistry[K]['result'] : Command
  /**
   * Implement the signature for the interaction Command.
   * @param commandId Command Type ID
   * @param args Command factory parameters
   */
  beginInteraction (commandId: string, args: unknown): Command {
    if (this._isInInteraction) {
      // End the last open interaction state forcefully.
      this.endInteraction();
    }
    try {
      const factory = this.factories.get(commandId);

      if (!factory) {
        throw new Error(`[CommandService] Command "${commandId}" not registered.`);
      }
      this.runGuards(commandId, args);
      const command = factory(args);

      command.replay = serializeReplayArgs(args);
      const runId = this.runCommandPhase('execute', command, () => {
        command.execute();
      });

      this.interactionCommand = command;
      this.interactionRunId = runId;
      this._isInInteraction = true;

      return command;
    } catch (error) {
      this.reportCommandError(error, 'command-execute', commandId);
      throw error;
    }
  }

  /**
   * Merge or replace the current interaction Command.
   * @param commandId Command Type ID
   * @param args Command factory parameters
   * @returns The current interaction is the Command; undefined is returned when the update is not possible.
   */
  updateInteraction<K extends CommandId> (
    commandId: K,
    args: K extends keyof CommandRegistry ? CommandRegistry[K]['args'] : unknown,
  ): (K extends keyof CommandRegistry ? CommandRegistry[K]['result'] : Command) | undefined
  /**
   * Update the implementation signature of the current interaction Command.
   * @param commandId Command Type ID
   * @param args Command factory parameters
   */
  updateInteraction (commandId: string, args: unknown): Command | undefined {
    if (!this._isInInteraction || !this.interactionCommand) {
      return undefined;
    }
    const factory = this.factories.get(commandId);

    if (!factory) {
      return undefined;
    }
    let errorPhase: ErrorPhase = 'command-execute';
    let errorCommandId = commandId;

    try {
      this.runGuards(commandId, args);
      const previousCommand = this.interactionCommand;
      /** Construct the candidate command and attach the pure data replay parameter. */
      const createCommand = (): Command => {
        const command = factory(args);

        command.replay = serializeReplayArgs(args);

        return command;
      };

      if (previousCommand.merge) {
        const mergeCandidate = createCommand();

        if (previousCommand.merge(mergeCandidate)) {
          try {
            this.runCommandPhase('execute', mergeCandidate, () => {
              mergeCandidate.execute();
            });
            previousCommand.completion = mergeCandidate.completion;
            // The combined interaction commands use the latest input as replay data.
            previousCommand.replay = mergeCandidate.replay;

            return previousCommand;
          } catch (error) {
            // The merged value is the final value of the old command; the candidate is rolled back upon failure, and the entire interaction is canceled to avoid recording of an inaccurate target value.
            try {
              this.runCommandPhase('undo', mergeCandidate, () => {
                mergeCandidate.undo();
              });
            } catch (rollbackError) {
              this.reportCommandError(rollbackError, 'command-undo', mergeCandidate.commandId);
            }
            try {
              this.runCommandPhase('undo', previousCommand, () => {
                previousCommand.undo();
              });
            } catch (rollbackError) {
              this.reportCommandError(rollbackError, 'command-undo', previousCommand.commandId);
            } finally {
              this.interactionCommand = undefined;
              this.interactionRunId = undefined;
              this._isInInteraction = false;
            }
            throw error;
          }
        }
      }

      // If merging is unsupported, restore the initial interaction state before constructing the final candidate so its snapshot uses the pre-interaction state.
      errorPhase = 'command-undo';
      errorCommandId = previousCommand.commandId;
      try {
        this.runCommandPhase('undo', previousCommand, () => {
          previousCommand.undo();
        });
      } catch (error) {
        try {
          this.runCommandPhase('redo', previousCommand, () => {
            previousCommand.redo();
          });
        } catch (restoreError) {
          this.interactionCommand = undefined;
          this.interactionRunId = undefined;
          this._isInInteraction = false;
          this.reportCommandError(restoreError, 'command-redo', previousCommand.commandId);
        }
        throw error;
      }

      let replacementCommand: Command | undefined;

      try {
        errorPhase = 'command-execute';
        errorCommandId = commandId;
        const candidate = createCommand();

        replacementCommand = candidate;
        const replacementRunId = this.runCommandPhase('execute', candidate, () => {
          candidate.execute();
        });

        this.interactionRunId = replacementRunId;
      } catch (error) {
        let rollbackFailed = false;

        if (replacementCommand) {
          try {
            const failedCommand = replacementCommand;

            this.runCommandPhase('undo', failedCommand, () => {
              failedCommand.undo();
            });
          } catch (rollbackError) {
            rollbackFailed = true;
            this.reportCommandError(rollbackError, 'command-undo', replacementCommand.commandId);
          }
        }
        try {
          this.runCommandPhase('redo', previousCommand, () => {
            previousCommand.redo();
          });
        } catch (restoreError) {
          rollbackFailed = true;
          this.reportCommandError(restoreError, 'command-redo', previousCommand.commandId);
        }
        if (rollbackFailed) {
          this.interactionCommand = undefined;
          this.interactionRunId = undefined;
          this._isInInteraction = false;
        }
        throw error;
      }
      this.interactionCommand = replacementCommand;

      return replacementCommand;
    } catch (error) {
      this.reportCommandError(error, errorPhase, errorCommandId);
      throw error;
    }
  }

  /**
   * Undo and cancel the current interaction.
   * @returns Cancelled Command; Non-Interactive Return undefined
   */
  cancelInteraction (): Command | undefined {
    if (!this._isInInteraction || !this.interactionCommand) {
      this._isInInteraction = false;
      this.interactionRunId = undefined;

      return undefined;
    }
    const command = this.interactionCommand;

    try {
      this.runCommandPhase('undo', command, () => {
        command.undo();
      });

      return command;
    } catch (error) {
      this.reportCommandError(error, 'command-undo', command.commandId);
      throw error;
    } finally {
      this.interactionCommand = undefined;
      this.interactionRunId = undefined;
      this._isInInteraction = false;
    }
  }

  /**
   * End interaction and record the final Command.
   * @returns Recorded Command; undefined outside an interaction
   */
  endInteraction (): Command | undefined {
    if (!this._isInInteraction || !this.interactionCommand) {
      this._isInInteraction = false;
      this.interactionRunId = undefined;

      return undefined;
    }
    const command = this.interactionCommand;

    try {
      this.finalizeExecute(command, this.interactionRunId);
      this.interactionCommand = undefined;
      this.interactionRunId = undefined;
      this._isInInteraction = false;

      return command;
    } catch (error) {
      this.reportCommandError(error, 'command-execute', command.commandId);
      this.interactionCommand = undefined;
      this.interactionRunId = undefined;
      this._isInInteraction = false;
      throw error;
    }
  }

  /**
   * Recover the history of executed commands and publish the `execute` lifecycle event.
   * When calling within a batch, it can be combined with other commands in the same batch for a single cancellation.
   * @param command Completed write operations, need to be supplemented with command examples.
   */
  record (command: Command): void {
    try {
      this.observeCompletion(command, 'command-execute');
      // The caller has already executed the Command; the mutation session is empty, and only the lifecycle and asynchronous settlement projections are retained.
      const runId = this.emitLifecycle('execute', command, this.mutationRecorder.capture(() => undefined));

      this.finalizeExecute(command, runId);
    } catch (error) {
      this.reportCommandError(error, 'command-execute', command.commandId);
      throw error;
    }
  }

  /**
   * Start batch recording of Command.
   * Nested batches are only submitted to History through the outermost `endBatch()` call; executed commands will immediately modify runtime data.
   */
  beginBatch (): void {
    this.batchDepth++;
  }

  /** Merge the successful sub-command into the history. Do not commit the transaction command before the settlement, and do not participate in the rollback of the failed item. */
  endBatch (commandId?: string): Command | undefined {
    if (this.batchDepth === 0) { return; }
    this.batchDepth--;
    if (this.batchDepth > 0 || !this.batch.length) { return; }
    const batch = this.batch;

    this.batch = [];
    if (batch.length === 1) {
      const { command, runId } = batch[0];

      this.finalizeExecute(command, runId);

      return this.shouldRecord(command) ? command : undefined;
    }
    const historical = batch.filter(({ command }) => this.shouldRecord(command));
    const group = (entries: readonly CommandBatchEntry[]): Command | undefined => entries.length > 1
      ? new CompositeCommand({ children: entries.map(entry => entry.command), commandId })
      : entries[0]?.command;
    const representative = group(historical);
    const commit = (successful: readonly CommandBatchEntry[]): void => {
      const recorded = successful === batch ? historical : successful.filter(({ command }) => this.shouldRecord(command));
      const result = successful === batch ? representative : group(recorded);
      const last = successful.at(-1);

      if (!last) { return; }
      if (result) { this.pushToHistory(result); }
      // When executing, all write and undo operations are synchronized with the actual commands pushed to the stack.
      const batchSource = recorded.length === successful.length ? undefined : mergeSyncSources(successful.map(entry => entry.command));

      this.triggerAfterExecute(result ?? last.command, recorded.length > 1 ? undefined : (recorded[0] ?? last).runId, batchSource);
      if (recorded.length > 1) {
        for (const { command, runId } of recorded) {
          this.finalizeReplay(command);
          this.triggerAfterExecuteTrace(command, runId);
        }
      }
    };
    const transactions = batch.filter(({ command }) => command.deferHistoryUntilCompletion === true && command.completion !== undefined);

    if (transactions.length) {
      const generation = this.lifecycleGeneration;
      const task = Promise.allSettled(transactions.map(({ command }) => command.completion!)).then(results => {
        if (generation !== this.lifecycleGeneration) { return; }
        const failed = new Set(transactions.filter((_, index) => results[index].status === 'rejected'));

        commit(failed.size ? batch.filter(entry => !failed.has(entry)) : batch);
      }).catch((error: unknown) => this.reportCommandError(error, 'command-execute', commandId ?? 'composite'));

      this.observePending(task);
      if (transactions.every(({ command }) => isWriteOnly(command))) { this.observePending(task, this.pendingWrites); }
    } else {
      commit(batch);
    }

    return representative;
  }

  /** Cancel batch recording without rolling back changes already applied. */
  cancelBatch (): void {
    this.batchDepth = 0;
    this.batch = [];
  }

  /**
   * End unfinished interactions and batch records.
   * This method is used to clean up runtime state before instance release, without reverting any executed data changes.
   */
  flush (): void {
    if (this._isInInteraction) {
      this.endInteraction();
    }
    while (this.batchDepth > 0) {
      this.endBatch();
    }
  }

  /** Is the system in an interactive state. */
  get isInInteraction (): boolean {
    return this._isInInteraction;
  }

  /** Whether a batch is active. */
  get isInBatch (): boolean {
    return this.batchDepth > 0;
  }

  /**
   * Retrieve the ID of the registered Command type.
   * @returns Command Type ID Copy
   */
  getRegisteredCommands (): string[] {
    return [...this.factories.keys()];
  }
}
