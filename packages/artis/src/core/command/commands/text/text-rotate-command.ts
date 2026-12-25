import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { BaseStore } from '../../../store';

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type TextRotateCommandArgs = {
  itemId: string;
  newRotation: number;
  newPosition: [number, number];
  itemService: ItemService;
  store: BaseStore;
  /** The old rotation before interaction. If not provided, it is captured from the store on the first `execute` call. */
  oldRotation?: number;
  /** The old position before interaction. If not provided, it is captured from the store on the first `execute` call. */
  oldPosition?: [number, number];
}

/**
 * @internal
 * Rotate a single text element and support interactive undoable commands.
 */
export class TextRotateCommand implements Command {
  readonly id: string;
  readonly commandId = 'text.rotate';

  private itemId: string;
  private newRotation: number;
  private newPosition: [number, number];
  private oldRotation: number | undefined;
  private oldPosition: [number, number] | undefined;
  private itemService: ItemService;
  private store: BaseStore;

  /**
   * Construct a command to rotate text, caching the target element and its rotation/position.
   * @param args Command parameters: item id, new rotation/position, ItemService, Store, and optional old values
   */
  constructor (args: TextRotateCommandArgs) {
    this.id = `text.rotate_${Date.now()}`;
    this.itemId = args.itemId;
    this.newRotation = args.newRotation;
    this.newPosition = args.newPosition;
    this.itemService = args.itemService;
    this.store = args.store;
    this.oldRotation = args.oldRotation;
    this.oldPosition = args.oldPosition;
  }

  /**
   * Apply the new rotation and position. Skip if the element does not exist.
   */
  execute (): void {
    const item = this.store.items.find(i => i.id === this.itemId);

    if (!item) {
      return;
    }
    if (this.oldRotation === undefined) {
      this.oldRotation = item.property.rotation?.[2] ?? 0;
      this.oldPosition = [...item.property.position] as [number, number];
    }
    this.itemService.updateItemTransform(this.itemId, {
      rotation: this.newRotation,
      position: this.newPosition,
    });
  }

  /** Restore the rotation to the position before the rotation and position. */
  undo (): void {
    if (this.oldRotation !== undefined && this.oldPosition) {
      this.itemService.updateItemTransform(this.itemId, {
        rotation: this.oldRotation,
        position: this.oldPosition,
      });
    }
  }

  /** Reapply the rotated value */
  redo (): void {
    this.itemService.updateItemTransform(this.itemId, {
      rotation: this.newRotation,
      position: this.newPosition,
    });
  }

  /**
   * Merge with subsequent rotation commands for the same element: keep the old value, update the new value.
   * @param other The following command follows.
   * @returns true if merging commands for the same item succeeds; false otherwise
   */
  merge (other: Command): boolean {
    if (!(other instanceof TextRotateCommand)) {
      return false;
    }
    if (other.itemId !== this.itemId) {
      return false;
    }
    this.newRotation = other.newRotation;
    this.newPosition = other.newPosition;

    return true;
  }
}
