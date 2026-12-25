import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { BaseStore } from '../../../store';

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type RotateSnapshot = {
  position: [number, number];
  rotation: number;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type TransformRotateCommandArgs = {
  itemIds: string[];
  newSnapshots: Map<string, RotateSnapshot>;
  itemService: ItemService;
  store: BaseStore;
}

/**
 * @internal
 * Rotate one or more elements and support interactive undoable commands.
 */
export class TransformRotateCommand implements Command {
  readonly id: string;
  readonly commandId = 'transform.rotate';

  private _itemIds: string[];
  private newSnapshots: Map<string, RotateSnapshot>;
  private _oldSnapshots = new Map<string, RotateSnapshot>();
  private itemService: ItemService;
  private store: BaseStore;

  /**
   * Initialize the rotation command and record the target element's snapshot of the new and old rotations.
   * @param args Command parameters: itemIds, new snapshot mapping, itemService, and store
   */
  constructor (args: TransformRotateCommandArgs) {
    this.id = `transform.rotate_${Date.now()}`;
    this._itemIds = args.itemIds;
    this.newSnapshots = args.newSnapshots;
    this.itemService = args.itemService;
    this.store = args.store;
  }

  /** Return the list of affected element IDs. */
  get itemIds (): string[] {
    return this._itemIds;
  }

  /** Return the original snapshot of each element before rotation. */
  get oldSnapshots (): Map<string, RotateSnapshot> {
    return this._oldSnapshots;
  }

  /** Apply a new snapshot, capturing the initial position and rotation of each element on the first execution. */
  execute (): void {
    for (const itemId of this._itemIds) {
      const item = this.store.items.find(i => i.id === itemId);

      if (!item) {
        continue;
      }
      if (!this._oldSnapshots.has(itemId)) {
        this._oldSnapshots.set(itemId, {
          position: [...item.property.position] as [number, number],
          rotation: item.property.rotation?.[2] ?? 0,
        });
      }
      const snapshot = this.newSnapshots.get(itemId);

      if (snapshot) {
        this.itemService.updateItemTransform(itemId, snapshot);
      }
    }
  }

  /** Undo the rotation and restore each element to its original snapshot. */
  undo (): void {
    for (const [itemId, oldSnapshot] of this._oldSnapshots) {
      this.itemService.updateItemTransform(itemId, oldSnapshot);
    }
  }

  /** Rotate again and reapply the new rotation snapshot. */
  redo (): void {
    for (const [itemId, snapshot] of this.newSnapshots) {
      this.itemService.updateItemTransform(itemId, snapshot);
    }
  }

  /**
   * Merge consecutive batches of elements with the same batch value, preserving the old snapshot and updating the new snapshot to the target value.
   * @param other "Run subsequent commands"
   * @returns Is the merge successful?
   */
  merge (other: Command): boolean {
    if (!(other instanceof TransformRotateCommand)) {
      return false;
    }
    if (other._itemIds.length !== this._itemIds.length || !other._itemIds.every(id => this._itemIds.includes(id))) {
      return false;
    }
    this.newSnapshots = other.newSnapshots;

    return true;
  }
}
