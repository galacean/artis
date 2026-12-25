import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { BaseStore } from '../../../store';

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type TextMoveCommandArgs = {
  itemId: string;
  deltaPosition: [number, number];
  itemService: ItemService;
  store: BaseStore;
  /** The old position before interaction. If not provided, it is captured from the store on the first `execute` call. */
  oldPosition?: [number, number];
}

/**
 * @internal
 * Move a single text element and support interactive undoable commands.
 */
export class TextMoveCommand implements Command {
  readonly id: string;
  readonly commandId = 'text.move';

  private itemId: string;
  private deltaPosition: [number, number];
  private oldPosition: [number, number] | undefined;
  private itemService: ItemService;
  private store: BaseStore;

  /**
   * Construct a text move command, caching the target element and the displacement.
   * @param args The command parameters (including the ID, offset, ItemService, Store, and optionally the old position)
   */
  constructor (args: TextMoveCommandArgs) {
    this.id = `text.move_${Date.now()}`;
    this.itemId = args.itemId;
    this.deltaPosition = args.deltaPosition;
    this.itemService = args.itemService;
    this.store = args.store;
    this.oldPosition = args.oldPosition;
  }

  /**
   * Move the target element by the specified offset; skip recording if the element does not exist or if the old value is captured.
   */
  execute (): void {
    const item = this.store.items.find(i => i.id === this.itemId);

    if (!item) {
      return;
    }
    this.oldPosition ??= [...item.property.position] as [number, number];
    const newPos: [number, number] = [
      this.oldPosition[0] + this.deltaPosition[0],
      this.oldPosition[1] + this.deltaPosition[1],
    ];

    this.itemService.updateItemTransform(this.itemId, { position: newPos });
  }

  /** Restore the position to the position before the move. */
  undo (): void {
    if (this.oldPosition) {
      this.itemService.updateItemTransform(this.itemId, { position: this.oldPosition });
    }
  }

  /** Reapply the movement */
  redo (): void {
    if (this.oldPosition) {
      const newPos: [number, number] = [
        this.oldPosition[0] + this.deltaPosition[0],
        this.oldPosition[1] + this.deltaPosition[1],
      ];

      this.itemService.updateItemTransform(this.itemId, { position: newPos });
    }
  }

  /**
   * Merge the command to move to the same element with subsequent moves: accumulate delta
   * @param other The following command follows.
   * @returns true if merging commands for the same item succeeds; false otherwise
   */
  merge (other: Command): boolean {
    if (!(other instanceof TextMoveCommand)) {
      return false;
    }
    if (other.itemId !== this.itemId) {
      return false;
    }
    this.deltaPosition = [
      this.deltaPosition[0] + other.deltaPosition[0],
      this.deltaPosition[1] + other.deltaPosition[1],
    ];

    return true;
  }
}
