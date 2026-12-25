import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { BaseStore } from '../../../store';
import type { LayoutInfo } from '../../../../shared';
import { ArtisItemType } from '../../../item';
import { deepClone } from '../../../../utils/common-utils';

/** Public parameters of `frame.moveIn`. */
export type FrameMoveInCommandInput = {
  /** List of target element IDs. */
  itemIds: string[];
  /** Target canvas ID. */
  frameId: string;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type FrameMoveInCommandArgs = FrameMoveInCommandInput & {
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
  /** The old children of the affected Group. */
  groupChildren: Map<string, string[]>;
}

/**
 * Move elements into the Frame and support undo/redo commands.
 */
export class FrameMoveInCommand implements Command {
  readonly id: string;
  readonly commandId = 'frame.moveIn';

  private itemIds: string[];
  private frameId: string;
  private itemService: ItemService;
  private store: BaseStore;
  private oldSnapshot: FrameChildSnapshot | undefined;

  /**
   * Initialize the command to move into the Frame, preserving the target element and the target Frame.
   * @param args Element IDs, target Frame ID, and dependent service/store
   * @internal
   */
  constructor (args: FrameMoveInCommandArgs) {
    this.id = `frame.moveIn_${Date.now()}`;
    this.itemIds = [...args.itemIds];
    this.frameId = args.frameId;
    this.itemService = args.itemService;
    this.store = args.store;
  }

  /** The code will take a snapshot on the first execution and move the specified element into the target Frame. */
  execute (): void {
    this.oldSnapshot ??= this.captureSnapshot();
    this.itemService.moveItemsToFrame(this.itemIds, this.frameId);
  }

  /** Restore item parentId, positions, and affected Frame children from the snapshot. */
  undo (): void {
    if (!this.oldSnapshot) {
      return;
    }
    this.restoreSnapshot(this.oldSnapshot);
  }

  /** Reinsert elements into the target Frame. */
  redo (): void {
    this.itemService.moveItemsToFrame(this.itemIds, this.frameId);
  }

  /**
   * Capture a snapshot of item positions, parentId, and affected Frame children.
   * @returns Snapshot object containing position, parentId, and Frame children
   */
  private captureSnapshot (): FrameChildSnapshot {
    const positions = new Map<string, [number, number]>();
    const parentIds = new Map<string, string | undefined>();
    const frameChildren = new Map<string, string[]>();
    const frameLayoutInfos = new Map<string, Record<string, LayoutInfo> | undefined>();
    const groupChildren = new Map<string, string[]>();

    for (const itemId of this.itemIds) {
      const item = this.store.items.find(i => i.id === itemId);

      if (item) {
        positions.set(itemId, [...item.property.position] as [number, number]);
        parentIds.set(itemId, item.parentId);
        if (item.parentId != null && item.parentId !== '') {
          this.recordFrameState(item.parentId, frameChildren, frameLayoutInfos);
          this.recordGroupChildren(item.parentId, groupChildren);
        }
      }
    }
    this.recordFrameState(this.frameId, frameChildren, frameLayoutInfos);

    return { positions, parentIds, frameChildren, frameLayoutInfos, groupChildren };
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
   * Record the children of a specified Group, skipping if already recorded or the target is not a Group.
   * @param groupId Group Identifier
   * @param target Target for collecting children
   */
  private recordGroupChildren (groupId: string, target: Map<string, string[]>): void {
    if (target.has(groupId)) {
      return;
    }
    const group = this.store.items.find(item => item.id === groupId);

    if (group?.type === ArtisItemType.GROUP) {
      target.set(groupId, [...((group.property as { children: string[] }).children)]);
    }
  }

  /**
   * Restore elements with `parentId`, position, and affected `Frame`'s `children/layoutInfos` by snapshots.
   * @param snapshot The object to be restored.
   */
  private restoreSnapshot (snapshot: FrameChildSnapshot): void {
    // Move the elements out of the current Frame and back to the root node (Player layer).
    this.itemService.moveItemsOutOfFrame(this.itemIds);

    // When the parent node is also a Frame, the service restores the Player's relationship with its model parent.
    const idsByFrame = new Map<string, string[]>();

    for (const [itemId, oldParentId] of snapshot.parentIds) {
      const parent = oldParentId != null && oldParentId !== ''
        ? this.store.items.find(item => item.id === oldParentId)
        : undefined;

      if (oldParentId != null && oldParentId !== '' && parent?.type === ArtisItemType.FRAME) {
        const ids = idsByFrame.get(oldParentId) ?? [];

        ids.push(itemId);
        idsByFrame.set(oldParentId, ids);
      }
    }
    for (const [frameId, ids] of idsByFrame) {
      this.itemService.moveItemsToFrame(ids, frameId);
    }
    for (const [groupId, children] of snapshot.groupChildren) {
      const ids = [...snapshot.parentIds]
        .filter(([, parentId]) => parentId === groupId)
        .map(([itemId]) => itemId);

      this.itemService.restoreGroupChildren(groupId, children, ids);
    }

    // Restore parentId.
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
