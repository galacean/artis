import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { BaseStore } from '../../../store';
import { isTextItem } from '../../../item';

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type TextScaleSnapshot = {
  position: [number, number];
  scale: [number, number];
  rotation?: number;
  width: number;
  height: number;
  fontSize: number;
  lineHeight: number;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type TextScaleCommandArgs = {
  itemId: string;
  newSnapshot: TextScaleSnapshot;
  itemService: ItemService;
  store: BaseStore;
  /** An old snapshot before interaction. If not provided, capture it on the first `execute` when no snapshot is available. */
  oldSnapshot?: TextScaleSnapshot;
}

/**
 * @internal
 * Scale a single text element and support interactive undoable commands.
 */
export class TextScaleCommand implements Command {
  readonly id: string;
  readonly commandId = 'text.scale';

  private itemId: string;
  private newSnapshot: TextScaleSnapshot;
  private oldSnapshot: TextScaleSnapshot | undefined;
  private itemService: ItemService;
  private store: BaseStore;

  /**
   * Initialize the text scaling command, recording the target element and its new and old snapshots.
   * @param args The command parameters (itemId, new snapshot, itemService, store, optional old snapshot).
   */
  constructor (args: TextScaleCommandArgs) {
    this.id = `text.scale_${Date.now()}`;
    this.itemId = args.itemId;
    this.newSnapshot = args.newSnapshot;
    this.itemService = args.itemService;
    this.store = args.store;
    this.oldSnapshot = args.oldSnapshot;
  }

  /**
   * Apply dimensions, layout, and position as one text-resize snapshot to avoid inconsistent partial restoration.
   * @param snapshot Apply the full-scale snapshot to the target text element.
   */
  private applySnapshot (snapshot: TextScaleSnapshot): void {
    this.itemService.updateTextItemBox(
      this.itemId,
      snapshot.position,
      snapshot.width,
      {
        scale: snapshot.scale,
        height: snapshot.height,
        fontSize: snapshot.fontSize,
        lineHeight: snapshot.lineHeight,
      },
    );
    if (snapshot.rotation !== undefined) {
      this.itemService.updateItemTransform(this.itemId, { rotation: snapshot.rotation });
    }
  }

  /**
   * Apply a new snapshot to the target text element. If no snapshot is provided for the first execution, capture it from the store.
   */
  execute (): void {
    const item = this.store.items.find(i => i.id === this.itemId);

    if (!isTextItem(item)) {
      return;
    }
    this.oldSnapshot ??= {
      position: [...item.property.position] as [number, number],
      scale: [...item.property.scale] as [number, number],
      rotation: item.property.rotation?.[2] ?? 0,
      width: item.property.width,
      height: item.property.height,
      fontSize: item.property.fontSize,
      lineHeight: item.property.lineHeight,
    };
    this.applySnapshot(this.newSnapshot);
  }

  /** Undo the zoom, restore to the previous snapshot (skip if no previous snapshot exists). */
  undo (): void {
    if (this.oldSnapshot) {
      this.applySnapshot(this.oldSnapshot);
    }
  }

  /** Redraw with the new snapshot. */
  redo (): void {
    this.applySnapshot(this.newSnapshot);
  }

  /**
   * Merge consecutive identical scale commands, preserving the initial snapshot and updating the new snapshot to the target value.
   * @param other "Run subsequent commands"
   * @returns Is the merge successful?
   */
  merge (other: Command): boolean {
    if (!(other instanceof TextScaleCommand)) {
      return false;
    }
    if (other.itemId !== this.itemId) {
      return false;
    }
    this.newSnapshot = other.newSnapshot;

    return true;
  }
}
