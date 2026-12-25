import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { RichTextItemProperty } from '../../../types';
import type { BaseStore } from '../../../store';
import { ArtisItemType } from '../../../item';

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ScaleSnapshot = {
  position: [number, number];
  scale: [number, number];
  rotation: number;
  width: number;
  height: number;
  richText?: Pick<RichTextItemProperty, 'fontSize' | 'lineHeight' | 'letterSpacing' | 'autoResize'>;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type TransformScaleCommandArgs = {
  itemIds: string[];
  newSnapshots: Map<string, ScaleSnapshot>;
  itemService: ItemService;
  store: BaseStore;
}

/**
 * @internal
 * Scale multiple elements and support interactive undoable command for merging.
 */
export class TransformScaleCommand implements Command {
  readonly id: string;
  readonly commandId = 'transform.scale';

  private _itemIds: string[];
  private newSnapshots: Map<string, ScaleSnapshot>;
  private _oldSnapshots = new Map<string, ScaleSnapshot>();
  private itemService: ItemService;
  private store: BaseStore;

  /**
   * Apply a zoom snapshot; the width and height of the text are layout dimensions that cannot be restored using a generic `transform.size`.
   * @param itemId Target element ID
   * @param snapshot Apply the applied transformation snapshot
   */
  private applySnapshot (itemId: string, snapshot: ScaleSnapshot): void {
    const item = this.store.items.find(candidate => candidate.id === itemId);

    if (item?.type === ArtisItemType.TEXT) {
      const { width: _width, height: _height, ...textTransform } = snapshot;

      this.itemService.updateItemTransform(itemId, textTransform);

      return;
    }
    if (item?.type === ArtisItemType.RICH_TEXT && snapshot.richText) {
      const { richText, width, height, ...placement } = snapshot;

      this.itemService.updateItemTransform(itemId, placement);
      void this.itemService.updateRichTextContent(itemId, { ...richText, width, height });

      return;
    }
    this.itemService.updateItemTransform(itemId, snapshot);
  }

  /**
   * Initialize the zoom command, recording the target element's new and old zoom snapshots.
   * @param args Command parameters: itemIds, new snapshot mapping, itemService, and store
   */
  constructor (args: TransformScaleCommandArgs) {
    this.id = `transform.scale_${Date.now()}`;
    this._itemIds = args.itemIds;
    this.newSnapshots = args.newSnapshots;
    this.itemService = args.itemService;
    this.store = args.store;
  }

  /** Return the list of affected element IDs. */
  get itemIds (): string[] {
    return this._itemIds;
  }

  /** Return the original snapshot of each element before scaling. */
  get oldSnapshots (): Map<string, ScaleSnapshot> {
    return this._oldSnapshots;
  }

  /** Apply a new zoom snapshot, capturing the initial position, scale, rotation, and size of each element on the first execution. */
  execute (): void {
    for (const itemId of this._itemIds) {
      const item = this.store.items.find(i => i.id === itemId);

      if (!item) {
        continue;
      }
      if (!this._oldSnapshots.has(itemId)) {
        this._oldSnapshots.set(itemId, {
          position: [...item.property.position] as [number, number],
          scale: [...item.property.scale] as [number, number],
          rotation: item.property.rotation?.[2] ?? 0,
          width: item.property.width,
          height: item.property.height,
          richText: item.type === ArtisItemType.RICH_TEXT ? {
            fontSize: item.property.fontSize,
            lineHeight: item.property.lineHeight,
            letterSpacing: item.property.letterSpacing,
            autoResize: item.property.autoResize,
          } : undefined,
        });
      }
      const snapshot = this.newSnapshots.get(itemId);

      if (snapshot) {
        this.applySnapshot(itemId, snapshot);
      }
    }
  }

  /** Undo the zoom, restore each element to its original snapshot. */
  undo (): void {
    for (const [itemId, oldSnapshot] of this._oldSnapshots) {
      this.applySnapshot(itemId, oldSnapshot);
    }
  }

  /** Redraw with the new zoom, reapply the new zoom snapshot. */
  redo (): void {
    for (const [itemId, snapshot] of this.newSnapshots) {
      this.applySnapshot(itemId, snapshot);
    }
  }

  /**
   * Merge consecutive batch elements with scaling commands to preserve the initial snapshot and update the new snapshot to the target value.
   * @param other "Run subsequent commands"
   * @returns Is the merge successful?
   */
  merge (other: Command): boolean {
    if (!(other instanceof TransformScaleCommand)) {
      return false;
    }
    if (other._itemIds.length !== this._itemIds.length || !other._itemIds.every(id => this._itemIds.includes(id))) {
      return false;
    }
    // Keep the oldSnapshots, update newSnapshots to the latest value.
    this.newSnapshots = other.newSnapshots;

    return true;
  }
}
