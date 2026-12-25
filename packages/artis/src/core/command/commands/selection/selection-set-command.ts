import type { Command } from '../../types';

/** "Public parameters of the `selection.set` method." */
export type SelectionSetCommandInput = {
  /** List of selected element IDs. */
  newSelectedIds: string[];
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type SelectionSetCommandArgs = SelectionSetCommandInput & {
  oldSelectedIds: string[];
  /**
   * Replace the current selection with a full ID collection.
   * @param ids Set of selected element IDs
   */
  applySelection: (ids: string[]) => void;
}

/**
 * Set or clear the command to undo the selection of an element.
 */
export class SelectionSetCommand implements Command {
  readonly id: string;
  readonly commandId = 'selection.set';
  readonly syncSource = 'skip';

  private newSelectedIds: string[];
  private oldSelectedIds: string[];
  private applySelection: (ids: string[]) => void;

  /**
   * Construct a command to set selection, caching the new and old selection IDs along with an application callback.
   * @param args Command parameters (including the new and old selected IDs list and the applySelection callback)
   * @internal
   */
  constructor (args: SelectionSetCommandArgs) {
    this.id = `selection.set_${Date.now()}`;
    this.newSelectedIds = args.newSelectedIds;
    this.oldSelectedIds = args.oldSelectedIds;
    this.applySelection = args.applySelection;
  }

  /** Set the new selected element. */
  execute (): void {
    this.applySelection(this.newSelectedIds);
  }

  /** Restore the previously selected state. */
  undo (): void {
    this.applySelection(this.oldSelectedIds);
  }

  /** Set the selected element. */
  redo (): void {
    this.applySelection(this.newSelectedIds);
  }

  /**
   * Merge with subsequent commands of the same type: keep the old version, update the new version.
   * @param other The following command follows.
   * @returns returns true on success, false on failure
   */
  merge (other: Command): boolean {
    if (!(other instanceof SelectionSetCommand)) {
      return false;
    }
    // preserve the original `oldSelectedIds` and update `newSelectedIds`.
    this.newSelectedIds = other.newSelectedIds;

    return true;
  }
}
