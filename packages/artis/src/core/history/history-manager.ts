import type { CommandErrorEventHandler } from '../command/command-service';
import type { CommandErrorReporter } from '../quality/error-monitor/types';
import type { Command } from '../command';
import type { ErrorPhase, AnyArtisErrorInfo } from '../quality/error-monitor';
import type { HistoryOperation } from './types';

type HistoryCommandPhase = 'undo' | 'redo'
type HistoryCommandExecutionInterceptor = (
  phase: HistoryCommandPhase,
  command: Command,
  execute: () => void,
) => void

/** History stack snapshot of independent feature sessions. */
type HistorySnapshot = {
  commands: Command[];
  currentIndex: number;
}

/** Manage undoable command history, sessions, and undo/redo. */
export class HistoryManager {
  private commands: Command[] = [];
  private currentIndex = -1;
  private maxLength: number;
  private enabled: boolean;
  /** Single callback managed by setOnChange. */
  private onChangeCallback: ((operation: HistoryOperation) => void) | undefined;
  /** History change callback collection. */
  private changeCallbacks = new Set<(operation: HistoryOperation) => void>();
  /** Session switching callback. */
  private onSessionChangeCallback: (() => void) | undefined;
  /** Pause the history snapshot stack. */
  private sessionStack: HistorySnapshot[] = [];
  /** The error reporting port for the command injected on demand. */
  private errorReporter?: CommandErrorReporter;
  /** export the error event for undo and redo actions. */
  private errorEventHandler?: CommandErrorEventHandler;
  /** Is reporting historical errors. */
  private reportingError = false;
  /** CommandService's undo/redo transaction wrapper injected. */
  private commandExecutionInterceptors = new Set<HistoryCommandExecutionInterceptor>();

  /**
   * Create a history manager.
   * @param maxLength Maximum length of the history stack
   * @param enabled Enable history recording
   */
  constructor (maxLength = 100, enabled = true) {
    if (!Number.isInteger(maxLength) || maxLength < 1) {
      throw new RangeError(`[HistoryManager] maxLength must be a positive integer, received ${maxLength}.`);
    }
    this.maxLength = maxLength;
    this.enabled = enabled;
  }

  /**
   * Set the port for reporting command errors.
   * @param reporter Error reporting on the port command.
   * @internal
   */
  setErrorMonitor (reporter?: CommandErrorReporter): void {
    this.errorReporter = reporter;
  }

  /**
   * Set the history error event handler.
   * @param handler Error event handler
   * @internal
   */
  setErrorEventHandler (handler?: CommandErrorEventHandler): void {
    this.errorEventHandler = handler;
  }

  /**
   * Report historical anomalies and prevent recursive reporting.
   * @param error Original exception
   * @param phase The historical operation stage when an exception occurred.
   * @param command Throw an exception from the Command
   */
  private reportHistoryError (error: unknown, phase: ErrorPhase, command: Command): void {
    if (this.reportingError || (error as { code?: string }).code === 'IGNORED_INTERACTION') {
      return;
    }
    this.reportingError = true;
    try {
      const ctx = { commandId: command.commandId };
      let capturedInfo: AnyArtisErrorInfo | undefined;

      try {
        capturedInfo = this.errorEventHandler?.(error, phase, ctx);
      } catch (eventError) {
        console.error('[HistoryManager] artis.error listener failed:', eventError);
      }
      try {
        this.errorReporter?.report(error, phase, ctx, capturedInfo);
      } catch (monitorError) {
        console.error('[HistoryManager] ErrorMonitor reporter failed:', monitorError);
      }
    } finally {
      this.reportingError = false;
    }
  }

  /**
   * Replace the callback for historical changes.
   * @param callback Historical change callback
   */
  setOnChange (callback: (operation: HistoryOperation) => void): void {
    this.onChangeCallback = callback;
  }

  /**
   * Add a callback for historical changes.
   * @param callback Historical change callback
   * @returns Unregister function
   */
  addOnChange (callback: (operation: HistoryOperation) => void): () => void {
    this.changeCallbacks.add(callback);

    return () => this.changeCallbacks.delete(callback);
  }

  /**
   * Remove the history change callback.
   * @param callback Callback to remove
   */
  removeOnChange (callback: (operation: HistoryOperation) => void): void {
    if (this.onChangeCallback === callback) {
      this.onChangeCallback = undefined;
    }
    this.changeCallbacks.delete(callback);
  }

  /**
   * Register synchronous undo and redo interceptors without preserving the history location and without sending change notifications.
   * @param interceptor Call `execute` before the callback is returned to continue execution. Both calls that are repeated and those that are returned will be ignored.
   * @returns Remove the interceptor function.
   */
  addCommandExecutionInterceptor (interceptor: HistoryCommandExecutionInterceptor): () => void {
    this.commandExecutionInterceptors.add(interceptor);

    return () => this.commandExecutionInterceptors.delete(interceptor);
  }

  /**
   * Notify subscribers of historical changes.
   * @param operation History operation
   */
  private notifyChange (operation: HistoryOperation): void {
    if (this.onChangeCallback) {
      this.notifyCallback(this.onChangeCallback, operation);
    }
    for (const cb of this.changeCallbacks) {
      if (cb !== this.onChangeCallback) {
        this.notifyCallback(cb, operation);
      }
    }
  }

  /**
   * Isolate individual subscriber exceptions so notification failures cannot change history-operation results.
   * @param callback Historical change subscribers
   * @param operation Current historical operation
   */
  private notifyCallback (callback: (operation: HistoryOperation) => void, operation: HistoryOperation): void {
    try {
      callback(operation);
    } catch (error) {
      console.error('[HistoryManager] onChange listener failed:', error);
    }
  }

  /**
   * Set the session switching callback.
   * @param callback Callback for session switching.
   */
  setOnSessionChange (callback: () => void): void {
    this.onSessionChangeCallback = callback;
  }

  /**
   * Record the Command and discard the subsequent redo branch.
   * @param command The executed command
   */
  push (command: Command): void {
    if (!this.enabled) {
      return;
    }
    // discard records after the current index (the redo branch is covered)
    this.commands = this.commands.slice(0, this.currentIndex + 1);
    this.commands.push(command);
    // When the maximum length is exceeded, remove the earliest record.
    if (this.commands.length > this.maxLength) {
      this.commands.shift();
    } else {
      this.currentIndex++;
    }
    // The `push` notification is used to refresh `canUndo` and `canRedo`. Data synchronization is handled by the `afterExecute` pipeline.
    this.notifyChange({ type: 'push', command });
  }

  /**
   * Undo the most recent Command.
   * @returns Return `undefined` when the command is canceled, not cancellable, or intercepted.
   */
  undo (): Command | undefined {
    if (!this.canUndo()) {
      return undefined;
    }
    const command = this.commands[this.currentIndex];

    try {
      return this.executeCommand('undo', command, this.currentIndex - 1);
    } catch (error) {
      this.reportHistoryError(error, 'command-undo', command);
      throw error;
    }
  }

  /**
   * Create the next Command.
   * @returns The Command is undone; undefined is returned when the command is redone or when it is not redone or is intercepted.
   */
  redo (): Command | undefined {
    if (!this.canRedo()) {
      return undefined;
    }
    const nextIndex = this.currentIndex + 1;
    const command = this.commands[nextIndex];

    try {
      return this.executeCommand('redo', command, nextIndex);
    } catch (error) {
      this.reportHistoryError(error, 'command-redo', command);
      throw error;
    }
  }

  /**
   * Check if the action is revocable.
   * @returns is cancellable
   */
  canUndo (): boolean {
    return this.currentIndex >= 0;
  }

  /**
   * Check if redo is possible.
   * @returns Whether redo is available.
   */
  canRedo (): boolean {
    return this.currentIndex < this.commands.length - 1;
  }

  /**
   * Call the history execution interceptors in sequence, then execute the undo or redo operation.
   * @param phase Current historical execution phase.
   * @param command The command to cancel or reissue the current action.
   * @param nextIndex The history of the location where the command was executed.
   */
  private executeCommand (
    phase: HistoryCommandPhase,
    command: Command,
    nextIndex: number,
  ): Command | undefined {
    const interceptors = [...this.commandExecutionInterceptors];
    let executed = false;
    /**
     * Continue the interceptor chain starting from a specified position and execute the historical operation when the chain reaches its end.
     * @param index The next index to call the next interceptor.
     */
    const dispatch = (index: number): void => {
      const interceptor: HistoryCommandExecutionInterceptor | undefined = interceptors[index];

      if (interceptor === undefined) {
        command[phase]();
        executed = true;

        return;
      }
      let active = true;

      try {
        interceptor(phase, command, () => {
          if (!active) { return; }
          active = false;
          dispatch(index + 1);
        });
      } finally {
        active = false;
      }
    };

    try {
      dispatch(0);
    } finally {
      // Notify after interceptors finish collecting changes. Keep the cursor consistent with executed commands even if postprocessing throws.
      if (executed) {
        this.currentIndex = nextIndex;
        this.notifyChange({ type: phase, command });
      }
    }

    return executed ? command : undefined;
  }

  /**
   * Get the history Command.
   * @returns History Command Backup
   */
  getHistory (): Command[] {
    return [...this.commands];
  }

  /**
   * Get the current history pointer.
   * @returns The current index; an empty stack is -1.
   */
  getCurrentIndex (): number {
    return this.currentIndex;
  }

  /** Clear history and session snapshots. */
  clear (): void {
    this.commands = [];
    this.currentIndex = -1;
    this.sessionStack = [];
    this.notifyChange({ type: 'clear' });
  }

  /**
   * Release the subscription and error export from the history manager.
   * Prevent history subscriptions from retaining the Artis instance after dispose.
   */
  dispose (): void {
    this.commands = [];
    this.currentIndex = -1;
    this.changeCallbacks.clear();
    this.onChangeCallback = undefined;
    this.onSessionChangeCallback = undefined;
    this.commandExecutionInterceptors.clear();
    this.sessionStack = [];
    this.errorReporter = undefined;
    this.errorEventHandler = undefined;
    this.reportingError = false;
  }

  /** Suspend the current history and open a new independent session. */
  pushSession (): void {
    this.sessionStack.push({
      commands: this.commands,
      currentIndex: this.currentIndex,
    });
    this.commands = [];
    this.currentIndex = -1;
    this.notifySessionChange();
    // Switching sessions to change the activity stack and mutating canUndo/canRedo should notify the UI for a refresh.
    this.notifyChange({ type: 'session' });
  }

  /** discard the current session history and restore the history at the previous level. */
  popSession (): void {
    const snapshot = this.sessionStack.pop();

    if (!snapshot) {
      return;
    }
    this.commands = snapshot.commands;
    this.currentIndex = snapshot.currentIndex;
    this.notifySessionChange();
    // Switching to the main stack during session changes and notifying the UI to refresh when `canUndo` or `canRedo` mutate.
    this.notifyChange({ type: 'session' });
  }

  /** Is this a standalone historical session. */
  get inSession (): boolean {
    return this.sessionStack.length > 0;
  }

  /** Isolate session subscribers to ensure that the activity history stack has completed the switch. */
  private notifySessionChange (): void {
    try {
      this.onSessionChangeCallback?.();
    } catch (error) {
      console.error('[HistoryManager] onSessionChange listener failed:', error);
    }
  }
}
