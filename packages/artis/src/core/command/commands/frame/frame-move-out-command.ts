import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { BaseStore } from '../../../store';
import type { LayoutInfo } from '../../../../shared';
import { ArtisItemType } from '../../../item';
import { deepClone } from '../../../../utils/common-utils';

/** Public parameters of `frame.moveOut`. */
export type FrameMoveOutCommandInput = {
  /** List of target element IDs. */
  itemIds: string[];
  /** Source board ID. Omitted when not provided; inferred from the current parent element. */
  frameId?: string;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type FrameMoveOutCommandArgs = FrameMoveOutCommandInput & {
  itemService: ItemService;
  store: BaseStore;
}

type FrameChildSnapshot = {
  /** Previous element position */
  positions: Map<string, [number, number]>;
  /** The element has an old `parentId` (undefined represents the root node). */
  parentIds: Map<string, string | undefined>;
  /** The affected `Frame`'s old children. */
  frameChildren: Map<string, string[]>;
  /** The affected `Frame` has old `layoutInfos`. */
  frameLayoutInfos: Map<string, Record<string, LayoutInfo> | undefined>;
}

/**
 * Remove elements from the Frame and support undo/redo commands.
 */
export class FrameMoveOutCommand implements Command {
  readonly id: string;
  readonly commandId = 'frame.moveOut';

  private itemIds: string[];
  private frameId: string | undefined;
  private itemService: ItemService;
  private store: BaseStore;
  private oldSnapshot: FrameChildSnapshot | undefined;

  /**
   * Initializes the "Move Out of Frame" command, saving the target element along with an optional source Frame.
   * @param args Element IDs, optional source Frame ID, and dependent service/store
   * @internal
   */
  constructor (args: FrameMoveOutCommandArgs) {
    this.id = `frame.moveOut_${Date.now()}`;
    this.itemIds = [...args.itemIds];
    this.frameId = args.frameId;
    this.itemService = args.itemService;
    this.store = args.store;
  }

  /** The code will take a snapshot on the first execution and move the specified element out of the Frame into the main scene. */
  execute (): void {
    this.oldSnapshot ??= this.captureSnapshot();
    this.itemService.moveItemsOutOfFrame(this.itemIds);
  }

  /** Restore the element to its original Frame, recover the `parentId`, position, and children of the Frame. */
  undo (): void {
    if (!this.oldSnapshot) {
      return;
    }
    this.restoreSnapshot(this.oldSnapshot);
  }

  /** Remove elements from the Frame. */
  redo (): void {
    this.itemService.moveItemsOutOfFrame(this.itemIds);
  }

  /**
   * Capture a snapshot of item positions, parentId, and source Frame children.
   * @returns A snapshot object containing `positions`, `parentIds`, and `frameChildren`.
   */
  private captureSnapshot (): FrameChildSnapshot {
    const positions = new Map<string, [number, number]>();
    const parentIds = new Map<string, string | undefined>();
    const frameChildren = new Map<string, string[]>();
    const frameLayoutInfos = new Map<string, Record<string, LayoutInfo> | undefined>();

    for (const itemId of this.itemIds) {
      const item = this.store.items.find(i => i.id === itemId);

      if (item) {
        positions.set(itemId, [...item.property.position] as [number, number]);
        parentIds.set(itemId, item.parentId);
        const sourceFrameId = this.frameId ?? item.parentId;

        if (sourceFrameId != null && sourceFrameId !== '') {
          this.recordFrameState(sourceFrameId, frameChildren, frameLayoutInfos);
        }
      }
    }

    return { positions, parentIds, frameChildren, frameLayoutInfos };
  }

  /**
   * Record a copy of the specified Frame's children and layoutInfos; skip if already recorded.
   * @param frameId Frame Identifier
   * @param childrenTarget Target for collecting children
   * @param layoutTarget The `layoutInfos` collection is used to store the target.
   */
  private recordFrameState (
    frameId: string,
    childrenTarget: Map<string, string[]>,
    layoutTarget: Map<string, Record<string, LayoutInfo> | undefined>,
  ): void {
    if (childrenTarget.has(frameId)) {
      return;
    }
    const frameItem = this.store.items.find(i => i.id === frameId);

    if (frameItem?.type === ArtisItemType.FRAME) {
      const property = frameItem.property as {
        children: string[];
        layoutInfos?: Record<string, LayoutInfo>;
      };

      childrenTarget.set(frameId, [...property.children]);
      layoutTarget.set(frameId, deepClone(property.layoutInfos));
    }
  }

  /**
   * Move items back to their original Frame using the snapshot; restore parentId, positions, and Frame children/layoutInfos.
   * @param snapshot Remove the snapshot taken before.
   */
  private restoreSnapshot (snapshot: FrameChildSnapshot): void {
    // Group by original parentId and move items back one Frame at a time.
    const idsByFrame = new Map<string, string[]>();

    for (const [itemId, oldParentId] of snapshot.parentIds) {
      const parent = oldParentId != null && oldParentId !== ''
        ? this.store.items.find(item => item.id === oldParentId)
        : undefined;

      if (oldParentId != null && oldParentId !== '' && parent?.type === ArtisItemType.FRAME) {
        const list = idsByFrame.get(oldParentId) ?? [];

        list.push(itemId);
        idsByFrame.set(oldParentId, list);
      }
    }
    for (const [frameId, ids] of idsByFrame) {
      this.itemService.moveItemsToFrame(ids, frameId);
    }

    // Restore `parentId` (fallback, overriding `moveItemsToFrame` result)
    for (const [itemId, oldParentId] of snapshot.parentIds) {
      const item = this.store.items.find(i => i.id === itemId);

      if (item) {
        item.parentId = oldParentId;
      }
    }

    // Restore `Frame.children`.
    for (const [frameId, oldChildren] of snapshot.frameChildren) {
      const frameItem = this.store.items.find(i => i.id === frameId);

      if (frameItem) {
        ; (frameItem.property as { children: string[] }).children = [...oldChildren];
      }
    }
    for (const [frameId, oldLayoutInfos] of snapshot.frameLayoutInfos) {
      const frameItem = this.store.items.find(i => i.id === frameId);

      if (frameItem) {
        ; (frameItem.property as { layoutInfos?: Record<string, LayoutInfo> }).layoutInfos = deepClone(oldLayoutInfos);
      }
    }

    // Restore position
    for (const [itemId, oldPos] of snapshot.positions) {
      this.itemService.updateItemTransform(itemId, { position: oldPos });
    }
  }
}
