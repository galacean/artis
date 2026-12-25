import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { BaseStore } from '../../../store';

/** The `item.transform` property supports updating the transform fields. Fields not provided retain their original values. */
export type TransformData = Partial<{
  /** Set the canvas position. */
  position: [number, number];
  /** Rotate around the Z axis. */
  rotation: number;
  /** X and Y axis scaling values. */
  scale: [number, number];
  /** Element width. The element enters the auto-size mode when a dimension field is provided. */
  width: number;
  /** Element height. The element enters the auto-size mode when a dimension field is provided. */
  height: number;
}>

/** The public parameters of `item.transform`. */
export type ItemTransformCommandInput = {
  /** The ID of the target element. */
  itemId: string;
  /** Newly transformed data. */
  newTransform: TransformData;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ItemTransformCommandArgs = ItemTransformCommandInput & {
  itemService: ItemService;
  store: BaseStore;
}

/**
 * Implement a command that allows individual element transformations and supports interactive merging of commands.
 */
export class ItemTransformCommand implements Command {
  readonly id: string;
  readonly commandId = 'item.transform';

  private itemId: string;
  private newTransform: TransformData;
  private oldTransform: TransformData | undefined;
  private itemService: ItemService;
  private store: BaseStore;

  /**
   * Construct a transform change command.
   * @param args Include the target element ID, new transform data, ItemService, and Store.
   * @internal
   */
  constructor (args: ItemTransformCommandArgs) {
    this.id = `item.transform_${Date.now()}`;
    this.itemId = args.itemId;
    this.newTransform = args.newTransform;
    this.itemService = args.itemService;
    this.store = args.store;
  }

  /** Apply the new transform and snapshot the old transform. */
  execute (): void {
    // Save the current value as oldTransform.
    const item = this.store.items.find(i => i.id === this.itemId);

    if (!item) {
      return;
    }
    this.oldTransform ??= {
      position: [...item.property.position] as [number, number],
      rotation: item.property.rotation?.[2] ?? 0,
      scale: [...item.property.scale] as [number, number],
      width: item.property.width,
      height: item.property.height,
    };
    // The user explicitly sets the dimensions (e.g., `setVideoSize`). This action exits the auto mode and enters the fixed mode.
    // gizmo drags and moves transform.scale to scale (without width/height), and does not enter this branch; auto mode is preserved.
    if (this.newTransform.width !== undefined || this.newTransform.height !== undefined) {
      this.itemService.markFixedSizeIfAuto(this.itemId);
    }
    this.itemService.updateItemTransform(this.itemId, this.newTransform);
  }

  /** Undo: Restore to a previous transform state */
  undo (): void {
    if (this.oldTransform) {
      this.itemService.updateItemTransform(this.itemId, this.oldTransform);
    }
  }

  /** Reapply the new transform */
  redo (): void {
    this.itemService.updateItemTransform(this.itemId, this.newTransform);
  }

  /**
   * Inter-state merging: Combine consecutive transform changes into a single Command.
   * Set `newTransform` to the latest value, preserving `oldTransform`.
   * @param other The following Command instance.
   * @returns returns true on success, otherwise false
   */
  merge (other: Command): boolean {
    if (!(other instanceof ItemTransformCommand)) {
      return false;
    }
    if (other.itemId !== this.itemId) {
      return false;
    }
    // Absorb new transform values
    this.newTransform = { ...this.newTransform, ...other.newTransform };

    return true;
  }
}
