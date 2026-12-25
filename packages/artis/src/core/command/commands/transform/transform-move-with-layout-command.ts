import type { Command } from '../../types';
import type { BaseStore } from '../../../store';
import type { ItemService } from '../../../service';
import type { FrameItemProperty } from '../../../types';
import type { LayoutInfo } from '../../../../shared';

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type TransformMoveWithLayoutCommandArgs = {
  itemIds: string[];
  /** Get the ID of the current Frame. */
  frameId: string;
  /** Set the position of the new element. */
  newPositions: Map<string, [number, number]>;
  /** New Frame layoutInfos */
  newFrameLayoutInfos: Record<string, LayoutInfo>;
  itemService: ItemService;
  store: BaseStore;
}

/**
 * @internal
 * Synchronous command to move elements and update the Frame layout order.
 */
export class TransformMoveWithLayoutCommand implements Command {
  readonly id: string;
  readonly commandId = 'transform.moveWithLayout';

  private _itemIds: string[];
  private frameId: string;
  private newPositions: Map<string, [number, number]>;
  private newFrameLayoutInfos: Record<string, LayoutInfo>;
  private _oldPositions = new Map<string, [number, number]>();
  private oldFrameLayoutInfos: Record<string, LayoutInfo> | undefined;
  private itemService: ItemService;
  private store: BaseStore;

  /**
   * Initialize the move + layout change command, recording the target element, Frame, and new position / new layoutInfos.
   * @param args The command parameters are (itemIds, frameId, new position, new layoutInfos, itemService, store).
   */
  constructor (args: TransformMoveWithLayoutCommandArgs) {
    this.id = `transform.moveWithLayout_${Date.now()}`;
    this._itemIds = args.itemIds;
    this.frameId = args.frameId;
    this.newPositions = args.newPositions;
    this.newFrameLayoutInfos = args.newFrameLayoutInfos;
    this.itemService = args.itemService;
    this.store = args.store;
  }

  /** Return the list of affected element IDs. */
  get itemIds (): string[] {
    return this._itemIds;
  }

  /** Return the original position snapshot of each element before they move. */
  get oldPositions (): Map<string, [number, number]> {
    return this._oldPositions;
  }

  /** Update the Frame's layoutInfos with the new position and capture the old values on the first execution. */
  execute (): void {
    // Record the old position.
    for (const itemId of this._itemIds) {
      const item = this.store.items.find(i => i.id === itemId);

      if (!item) {
        continue;
      }
      if (!this._oldPositions.has(itemId)) {
        this._oldPositions.set(itemId, [...item.property.position] as [number, number]);
      }
      const newPos = this.newPositions.get(itemId);

      if (newPos) {
        this.itemService.updateItemTransform(itemId, { position: newPos });
      }
    }

    // Record the old `layoutInfos` and update.
    const frameItem = this.store.items.find(i => i.id === this.frameId);

    if (frameItem && !this.oldFrameLayoutInfos) {
      this.oldFrameLayoutInfos = { ...((frameItem.property as FrameItemProperty).layoutInfos ?? {}) };
    }
    if (frameItem) {
      ;(frameItem.property as FrameItemProperty).layoutInfos = { ...this.newFrameLayoutInfos };
    }
  }

  /** Revert the change, restore the element's position to its original layoutInfo and Frame's old layoutInfos. */
  undo (): void {
    for (const [itemId, oldPos] of this._oldPositions) {
      this.itemService.updateItemTransform(itemId, { position: oldPos });
    }
    const frameItem = this.store.items.find(i => i.id === this.frameId);

    if (frameItem && this.oldFrameLayoutInfos) {
      ;(frameItem.property as FrameItemProperty).layoutInfos = { ...this.oldFrameLayoutInfos };
    }
  }

  /** Reapply the new position and new layoutInfos. */
  redo (): void {
    for (const [itemId, newPos] of this.newPositions) {
      this.itemService.updateItemTransform(itemId, { position: newPos });
    }
    const frameItem = this.store.items.find(i => i.id === this.frameId);

    if (frameItem) {
      ;(frameItem.property as FrameItemProperty).layoutInfos = { ...this.newFrameLayoutInfos };
    }
  }

  /**
   * Merge consecutive batches of the same command, preserving the initial old value and updating the new value to the target value.
   * @param other "Run subsequent commands"
   * @returns Is the merge successful?
   */
  merge (other: Command): boolean {
    if (!(other instanceof TransformMoveWithLayoutCommand)) {
      return false;
    }
    if (other.frameId !== this.frameId) {
      return false;
    }
    if (other._itemIds.length !== this._itemIds.length || !other._itemIds.every(id => this._itemIds.includes(id))) {
      return false;
    }
    this.newPositions = other.newPositions;
    this.newFrameLayoutInfos = other.newFrameLayoutInfos;

    return true;
  }
}
