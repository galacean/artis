import type { ViewportFitShiftParam } from '../../../types';
import type { Command } from '../../types';

/** The public parameters of `viewport.fitToItems`. */
export type ViewportFitToItemsCommandInput = {
  /** Array of target element IDs. Returns an empty array if not provided or an empty array. */
  itemIds?: string[];
  /** Viewport Fitting Offset Parameter */
  shiftParam?: ViewportFitShiftParam;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ViewportFitToItemsCommandArgs = ViewportFitToItemsCommandInput & {
  /**
   * Viewport adaptation callback: The caller (wiring) is responsible for fetching items by `itemIds` and executing `fitToBox`.
   * - itemIds not provided or empty → Focus on all elements;
   * - Otherwise, fit to the union of the bounding boxes of these elements.
   * The command takes only the input parameter, and the coordinate system conversion is performed outside the wiring (similar to ViewportFitToBox, the command does not rely on runtime services).
   * @param itemIds The ID of the target element; an empty array or undefined represents all elements.
   * @param shiftParam Viewport Adaptation Offset Configuration
   */
  applyFitToItems: (itemIds: string[] | undefined, shiftParam?: ViewportFitShiftParam) => void;
}

/**
 * The command to adapt the viewport to a specified element set without writing it to history.
 */
export class ViewportFitToItemsCommand implements Command {
  readonly id: string;
  readonly commandId = 'viewport.fitToItems';
  readonly syncSource = 'skip';
  /** Do not enter History: viewport adaptation for non-editing actions */
  readonly isHistorical = false;

  private itemIds: string[] | undefined;
  private shiftParam?: ViewportFitShiftParam;
  private applyFitToItems: ViewportFitToItemsCommandArgs['applyFitToItems'];

  /**
   * Initialize command for adaptive command based on element collection.
   * @param args The command parameters include the ID of the item elements (itemIds), the padding (shiftParam), and the callback for item fit (applyFitToItems).
   * @internal
   */
  constructor (args: ViewportFitToItemsCommandArgs) {
    this.id = `viewport.fitToItems_${Date.now()}`;
    this.itemIds = args.itemIds;
    this.shiftParam = args.shiftParam;
    this.applyFitToItems = args.applyFitToItems;
  }

  /** Take the bounding box of the specified element and union it with the viewport. */
  execute (): void {
    this.applyFitToItems(this.itemIds, this.shiftParam);
  }

  /** Empty operation: viewport manipulation does not require undo. */
  undo (): void { /* Viewport operations do not require revocation. */ }

  /** Empty operation: No viewport reflow is needed. */
  redo (): void { /* Viewport operations do not need to be redone. */ }
}
