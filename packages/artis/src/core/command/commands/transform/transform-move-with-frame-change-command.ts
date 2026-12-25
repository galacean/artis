import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { BaseStore } from '../../../store';
import type { FrameItemProperty } from '../../../types';

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type FrameChangeSnapshot = {
  /** Previous element position */
  positions: Map<string, [number, number]>;
  /** The element has an old `parentId` (undefined represents the root node). */
  parentIds: Map<string, string | undefined>;
  /** The affected `Frame`'s old children. */
  frameChildren: Map<string, string[]>;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type TransformMoveWithFrameChangeCommandArgs = {
  itemIds: string[];
  /** Set the position of the new element. */
  newPositions: Map<string, [number, number]>;
  /** new parentId, undefined represents moving to the root node. */
  newParentIds: Map<string, string | undefined>;
  /** New children for the affected Frame. */
  newFrameChildren: Map<string, string[]>;
  itemService: ItemService;
  store: BaseStore;
}

/**
 * @internal
 * Undoable command moving items and updating their Frame membership together.
 */
export class TransformMoveWithFrameChangeCommand implements Command {
  readonly id: string;
  readonly commandId = 'transform.moveWithFrameChange';

  private _itemIds: string[];
  private newPositions: Map<string, [number, number]>;
  private newParentIds: Map<string, string | undefined>;
  private newFrameChildren: Map<string, string[]>;
  private _oldSnapshot: FrameChangeSnapshot | undefined;
  private itemService: ItemService;
  private store: BaseStore;

  /**
   * Initialize a move+Frame-change command, recording target items, old/new positions, parent-child relations, and Frame.children.
   * @param args The command parameters are (itemIds, new position, new parentId, new Frame.children, itemService, store).
   */
  constructor (args: TransformMoveWithFrameChangeCommandArgs) {
    this.id = `transform.moveWithFrameChange_${Date.now()}`;
    this._itemIds = args.itemIds;
    this.newPositions = args.newPositions;
    this.newParentIds = args.newParentIds;
    this.newFrameChildren = args.newFrameChildren;
    this.itemService = args.itemService;
    this.store = args.store;
  }

  /** Return the list of affected element IDs. */
  get itemIds (): string[] {
    return this._itemIds;
  }

  /** Return the old snapshot captured on the first execution (position/parentId/Frame.children). */
  get oldSnapshot (): FrameChangeSnapshot | undefined {
    return this._oldSnapshot;
  }

  /** Capture the old snapshot on the first execution with the new position and parent relationship change. */
  execute (): void {
    this._oldSnapshot ??= this.captureOldSnapshot();
    this.applyChanges(this.newPositions, this.newParentIds, this.newFrameChildren);
  }

  /** Revert changes, restore location / parentId / Frame.children to the old snapshot (skip if no old snapshot available). */
  undo (): void {
    if (!this._oldSnapshot) {
      return;
    }
    this.applyChanges(
      this._oldSnapshot.positions,
      this._oldSnapshot.parentIds,
      this._oldSnapshot.frameChildren,
    );
  }

  /** Reapply the new position, parentId, and Frame.children. */
  redo (): void {
    this.applyChanges(this.newPositions, this.newParentIds, this.newFrameChildren);
  }

  /**
   * Take snapshots of parent, position, and Frame child elements.
   * @param positions Target position
   * @param parentIds The target should be `parentId` (undefined represents the root node).
   * @param frameChildren The target is Frame.children.
   */
  private applyChanges (
    positions: Map<string, [number, number]>,
    parentIds: Map<string, string | undefined>,
    frameChildren: Map<string, string[]>,
  ): void {
    // 1. Group by target parent and complete reparenting. Ensure that the coordinates for the positions of the subsequent elements are stable.
    const moveInGroups = new Map<string, string[]>();
    const moveOutGroups = new Map<string, string[]>();
    const samePositionOnly: string[] = [];

    for (const [itemId, targetParentId] of parentIds) {
      const item = this.store.items.find(i => i.id === itemId);

      if (!item) {
        continue;
      }
      const currentParentId = item.parentId;

      if (targetParentId === currentParentId) {
        samePositionOnly.push(itemId);
      } else if (targetParentId != null && targetParentId !== '') {
        const list = moveInGroups.get(targetParentId) ?? [];

        list.push(itemId);
        moveInGroups.set(targetParentId, list);
      } else {
        // Group by source Frame, so that children are cleaned up when they are moved out.
        const sourceFrameId = currentParentId ?? '__root__';
        const list = moveOutGroups.get(sourceFrameId) ?? [];

        list.push(itemId);
        moveOutGroups.set(sourceFrameId, list);
      }
    }

    for (const [frameId, ids] of moveInGroups) {
      this.itemService.moveItemsToFrame(ids, frameId);
    }
    for (const [, ids] of moveOutGroups) {
      this.itemService.moveItemsOutOfFrame(ids);
    }

    // 2. After the parent becomes stable, apply the target position uniformly, compensating for the world transformation changes from the parent.
    for (const [itemId, newPos] of positions) {
      this.itemService.updateItemTransform(itemId, { position: newPos });
    }

    // 3. Precisely submit the target children in order, replacing the intermediate list generated by reparenting.
    for (const [frameId, children] of frameChildren) {
      const frameItem = this.store.items.find(i => i.id === frameId);

      if (frameItem) {
        ; (frameItem.property as { children: string[] }).children = [...children];
      }
    }

    // Elements that have not changed their parent have been handled in the unified position stage, so the Reparent service does not need to be called again.
    void samePositionOnly;
  }

  /**
   * Merge consecutive batch elements with commands to preserve the initial snapshot and update the value to the target value.
   * @param other "Run subsequent commands"
   * @returns Is the merge successful?
   */
  merge (other: Command): boolean {
    if (!(other instanceof TransformMoveWithFrameChangeCommand)) {
      return false;
    }
    if (other._itemIds.length !== this._itemIds.length || !other._itemIds.every(id => this._itemIds.includes(id))) {
      return false;
    }
    this.newPositions = other.newPositions;
    this.newParentIds = other.newParentIds;
    this.newFrameChildren = other.newFrameChildren;

    return true;
  }

  /**
   * Capture the element's position/parentId and all related Frame's children from the store, as an undo reference.
   * @returns snapshot of the old state (position, parentId, Frame.children)
   */
  private captureOldSnapshot (): FrameChangeSnapshot {
    const positions = new Map<string, [number, number]>();
    const parentIds = new Map<string, string | undefined>();
    const frameChildren = new Map<string, string[]>();

    for (const itemId of this._itemIds) {
      const item = this.store.items.find(i => i.id === itemId);

      if (item) {
        positions.set(itemId, [...item.property.position] as [number, number]);
        parentIds.set(itemId, item.parentId);
      }
    }

    // Collect the current children of all related Frames.
    const allFrameIds = new Set<string>();

    for (const parentId of this.newParentIds.values()) {
      if (parentId != null && parentId !== '') {
        allFrameIds.add(parentId);
      }
    }
    for (const parentId of parentIds.values()) {
      if (parentId != null && parentId !== '') {
        allFrameIds.add(parentId);
      }
    }
    for (const frameId of allFrameIds) {
      const frameItem = this.store.items.find(i => i.id === frameId);

      if (frameItem) {
        frameChildren.set(frameId, [...((frameItem.property as FrameItemProperty).children ?? [])]);
      }
    }

    return { positions, parentIds, frameChildren };
  }
}
