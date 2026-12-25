import { mergeSyncSources } from '../../types';
import type { Command, CommandFailureInfo, CommandSyncSource } from '../../types';
import { combineCommandCompletions } from '../../failure';

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type CompositeCommandArgs = {
  /** The list of sub-commands (arranged in the order of their execution). */
  children: Command[];
  /** The optional composite command displays the ID (e.g., 'transform.frameMove'), with 'composite' as the default. */
  commandId?: string;
}

/**
 * @internal
 * Combine multiple child commands into one undoable history entry.
 */
export class CompositeCommand implements Command {
  readonly id: string;
  readonly commandId: string;
  readonly syncSource: CommandSyncSource;
  readonly isHistorical: boolean;
  completion: Promise<void> = Promise.resolve();

  private _children: Command[];

  /**
   * Initialize the composite command, copy the subcommand list, and generate command IDs.
   * @param args The list of sub-commands and the optional `commandId`.
   */
  constructor (args: CompositeCommandArgs) {
    this.commandId = args.commandId ?? 'composite';
    this.id = `${this.commandId}_${Date.now()}`;
    this._children = [...args.children];
    this.syncSource = mergeSyncSources(this._children);
    this.isHistorical = this._children.some(child => child.isHistorical !== false);
    this.refreshAsyncState();
  }

  /** Number of subcommands */
  get size (): number {
    return this._children.length;
  }

  /** Is there no subcommand? */
  get isEmpty (): boolean {
    return this._children.length === 0;
  }

  /** Read-only copy of the subcommand list */
  get children (): Command[] {
    return [...this._children];
  }

  /** Return the details of all resources collected by the most recent child command. */
  get failures (): readonly CommandFailureInfo[] {
    return this._children.flatMap(child => {
      if (child.failures !== undefined) {
        return [...child.failures];
      }

      return child.failure === undefined ? [] : [child.failure];
    });
  }

  /** Return the first resource failure details from a compound command for quick retrieval in single-failure scenarios. */
  get failure (): CommandFailureInfo | undefined {
    return this.failures[0];
  }

  /** Execute all subcommands in ascending order. */
  execute (): void {
    let executed = 0;

    try {
      for (const child of this._children) {
        child.execute();
        executed += 1;
      }
    } catch (error) {
      for (let index = executed - 1; index >= 0; index--) {
        try {
          this._children[index].undo();
        } catch {
          // Preserve the first exception; History has not been written, the caller can use the original exception to locate the failure of the child.
        }
      }
      throw error;
    }
    this.refreshAsyncState();
  }

  /** Reverse the order of all sub-commands to restore the correct dependency relationship. */
  undo (): void {
    // Reverse the order of operations: undo the operations that occurred later.
    for (let index = this._children.length - 1; index >= 0; index--) {
      this._children[index].undo();
    }
    this.refreshAsyncState();
  }

  /** Redo all subcommands in forward order. */
  redo (): void {
    for (const child of this._children) {
      child.redo();
    }
    this.refreshAsyncState();
  }

  /** Aggregate the pure data of all children; the entire component cannot be replayed if any child is not replayed. */
  serializeReplay (): { args: Record<string, unknown>; replayable: boolean } {
    const children = this._children.map(child => ({
      commandId: child.commandId,
      replay: child.serializeReplay?.() ?? child.replay ?? { args: {}, replayable: false },
    }));

    return {
      args: { children },
      replayable: children.every(child => child.replay.replayable),
    };
  }

  /** Aggregate child completion; mutation is collected from each real write entry by the shared transaction. */
  private refreshAsyncState (): void {
    const completions = this._children
      .map(child => child.completion)
      .filter((completion): completion is Promise<void> => completion !== undefined);

    this.completion = combineCommandCompletions(completions);
  }
}
