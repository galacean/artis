import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { BaseStore } from '../../../store';

/** Public parameters of `transform.move` */
export type TransformMoveCommandInput = {
  /** List of target element IDs. */
  itemIds: string[];
  /** Position increment. */
  deltaPosition: [number, number];
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type TransformMoveCommandArgs = TransformMoveCommandInput & {
  itemService: ItemService;
  store: BaseStore;
}

/**
 * Move one or more elements and support undoable interactive merge commands.
 */
export class TransformMoveCommand implements Command {
  readonly id: string;
  readonly commandId = 'transform.move';
  isHistorical = true;

  private _itemIds: string[];
  private deltaPosition: [number, number];
  private _oldPositions = new Map<string, [number, number]>();
  private itemService: ItemService;
  private store: BaseStore;

  /**
   * Initialize the move command and record the target element and the displacement.
   * @param args The command parameters (itemIds, deltaPosition, itemService, store).
   * @internal
   */
  constructor (args: TransformMoveCommandArgs) {
    this.id = `transform.move_${Date.now()}`;
    if (
      args.deltaPosition.length !== 2 ||
      !args.deltaPosition.every(Number.isFinite)
    ) {
      throw new Error('[Artis] transform.move 参数 deltaPosition 必须是有限二维元组');
    }
    this._itemIds = [...new Set(args.itemIds)];
    this.deltaPosition = [...args.deltaPosition];
    this.itemService = args.itemService;
    this.store = args.store;
  }

  /** Return the list of affected element IDs. */
  get itemIds (): string[] {
    return [...this._itemIds];
  }

  /** Return the original position snapshot of each element before they move. */
  get oldPositions (): Map<string, [number, number]> {
    return this._oldPositions;
  }

  /** Move all target elements by delta, recording the original position of each element on the first execution. */
  execute (): void {
    if (this.deltaPosition[0] === 0 && this.deltaPosition[1] === 0) {
      this.isHistorical = false;

      return;
    }
    for (const itemId of this._itemIds) {
      const item = this.store.items.find(i => i.id === itemId);

      if (!item) {
        continue;
      }
      if (!this._oldPositions.has(itemId)) {
        this._oldPositions.set(itemId, [...item.property.position] as [number, number]);
      }
      const oldPos = this._oldPositions.get(itemId)!;
      const newPos: [number, number] = [
        oldPos[0] + this.deltaPosition[0],
        oldPos[1] + this.deltaPosition[1],
      ];

      this.itemService.updateItemTransform(itemId, { position: newPos });
    }
    this.isHistorical = this._oldPositions.size > 0;
  }

  /** Revert the movement, restoring each element to its original position. */
  undo (): void {
    for (const [itemId, oldPos] of this._oldPositions) {
      this.itemService.updateItemTransform(itemId, { position: oldPos });
    }
  }

  /** Redo the move by adding delta to the original position. */
  redo (): void {
    for (const [itemId, oldPos] of this._oldPositions) {
      const newPos: [number, number] = [
        oldPos[0] + this.deltaPosition[0],
        oldPos[1] + this.deltaPosition[1],
      ];

      this.itemService.updateItemTransform(itemId, { position: newPos });
    }
  }

  /**
   * Merge consecutive batch elements with moving commands, accumulate displacement.
   * @param other "Run subsequent commands"
   * @returns Is the merge successful?
   */
  merge (other: Command): boolean {
    if (!(other instanceof TransformMoveCommand)) {
      return false;
    }
    if (other._itemIds.length !== this._itemIds.length || !other._itemIds.every(id => this._itemIds.includes(id))) {
      return false;
    }
    this.deltaPosition = [
      this.deltaPosition[0] + other.deltaPosition[0],
      this.deltaPosition[1] + other.deltaPosition[1],
    ];

    return true;
  }

  /**
   * Serialize to support re-entrancy: output the accumulated merged pure data (itemIds + deltaPosition).
   * Recreate the page by directly calling `new TransformMoveCommand({...})` without referencing factories or services.
   * The command has already been merged, so the output delta represents the final cumulative value. Rewinding does not require restoring the interaction process frame by frame.
   */
  serializeReplay (): { args: Record<string, unknown>; replayable: boolean } {
    return {
      args: {
        itemIds: [...this._itemIds],
        deltaPosition: [this.deltaPosition[0], this.deltaPosition[1]] as [number, number],
      },
      replayable: true,
    };
  }
}
