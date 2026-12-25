import type { Command } from '../../types';
import type { BaseStore } from '../../../store';
import type { ItemService } from '../../../service';
import type { ArtisItem } from '../../../item';

/** Adjustment strategy for the hierarchy of elements within the same list. */
export enum ReorderType {
  BRING_TO_FRONT = 'bringToFront',
  SEND_TO_BACK = 'sendToBack',
  MOVE_UP = 'moveUp',
  MOVE_DOWN = 'moveDown',
}

/** Public parameters for `item.reorder`. */
export type ItemReorderCommandInput = {
  /** The ID of the target element. */
  itemId: string;
  /** Adjustment method for levels. */
  reorderType: ReorderType;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ItemReorderCommandArgs = ItemReorderCommandInput & {
  store: BaseStore;
  itemService: ItemService;
}

/**
 * Undoable command changing item layer order.
 */
export class ItemReorderCommand implements Command {
  readonly id: string;
  readonly commandId = 'item.reorder';

  private itemId: string;
  private reorderType: ReorderType;
  private store: BaseStore;
  private itemService: ItemService;
  private oldOrder?: ArtisItem[];
  private oldChildren?: Map<string, string[]>;

  /**
   * Adjust the layer order.
   * @param args Include the target element ID, adjustment type, Store, and ItemService.
   * @internal
   */
  constructor (args: ItemReorderCommandArgs) {
    this.id = `item.reorder_${Date.now()}`;
    this.itemId = args.itemId;
    this.reorderType = args.reorderType;
    this.store = args.store;
    this.itemService = args.itemService;
  }

  /** Change the position of elements (and their descendants) in the list and synchronize the rendering order based on the adjustment type. */
  execute (): void {
    const items = this.store.items;
    const index = items.findIndex(i => i.id === this.itemId);

    if (index < 0) {
      return;
    }

    if (!this.oldOrder) {
      this.oldOrder = [...items];
      this.oldChildren = this.captureChildren();
    }
    const movingIds = this.collectSubtreeIds(this.itemId, new Set<string>());
    const movingItems = items.filter(item => movingIds.has(item.id));

    if (movingItems.length === 0) {
      return;
    }
    const remainingItems = items.filter(item => !movingIds.has(item.id));
    let nextOrder: ArtisItem[] | undefined;
    const parentId = this.getLogicalParentId(this.itemId);

    switch (this.reorderType) {
      case ReorderType.BRING_TO_FRONT: {
        const lastSibling = this.findSiblingBoundary(items, movingIds, parentId, 'last');

        if (lastSibling) {
          const insertIndex = remainingItems.indexOf(lastSibling) + 1;

          nextOrder = [
            ...remainingItems.slice(0, insertIndex),
            ...movingItems,
            ...remainingItems.slice(insertIndex),
          ];
        }

        break;
      }
      case ReorderType.SEND_TO_BACK: {
        const firstSibling = this.findSiblingBoundary(items, movingIds, parentId, 'first');

        if (firstSibling) {
          const insertIndex = remainingItems.indexOf(firstSibling);

          nextOrder = [
            ...remainingItems.slice(0, insertIndex),
            ...movingItems,
            ...remainingItems.slice(insertIndex),
          ];
        }

        break;
      }
      case ReorderType.MOVE_UP: {
        const nextItem = this.findReferenceItem(items, index, movingIds, parentId, 1);

        if (nextItem) {
          const insertIndex = remainingItems.indexOf(nextItem) + 1;

          nextOrder = [
            ...remainingItems.slice(0, insertIndex),
            ...movingItems,
            ...remainingItems.slice(insertIndex),
          ];
        }

        break;
      }
      case ReorderType.MOVE_DOWN: {
        const previousItem = this.findReferenceItem(items, index, movingIds, parentId, -1);

        if (previousItem) {
          const insertIndex = remainingItems.indexOf(previousItem);

          nextOrder = [
            ...remainingItems.slice(0, insertIndex),
            ...movingItems,
            ...remainingItems.slice(insertIndex),
          ];
        }

        break;
      }
    }

    if (nextOrder) {
      items.splice(0, items.length, ...nextOrder);
    }
    // Synchronize the command to the Player layer rendering order, even if the target is already at the boundary, to maintain the original command's refresh behavior.
    this.itemService.syncRenderOrder();
  }

  /** Undo: Restore the element and its descendants to their original complete order and synchronize the rendering order. */
  undo (): void {
    if (!this.oldOrder) {
      return;
    }
    const items = this.store.items;

    items.splice(0, items.length, ...this.oldOrder);
    for (const [id, children] of this.oldChildren ?? []) {
      const item = items.find(candidate => candidate.id === id);
      const property = item?.property as { children?: string[] } | undefined;

      if (property?.children) {
        property.children = [...children];
      }
    }
    this.itemService.syncRenderOrder();
  }

  /** redo: re-run the hierarchy change */
  redo (): void {
    this.execute();
  }

  /**
   * Recursively collect target elements and their persistent child elements to prevent container and descendants from being split and reflowed.
   * @param itemId ID of the item currently being traversed
   * @param collected Collection of element IDs collected, used for recursive deduplication.
   */
  private collectSubtreeIds (itemId: string, collected: Set<string>): Set<string> {
    if (collected.has(itemId)) {
      return collected;
    }
    const item = this.store.items.find(candidate => candidate.id === itemId);

    if (!item) {
      return collected;
    }
    collected.add(itemId);
    const children = (item.property as { children?: string[] }).children ?? [];

    for (const childId of children) {
      this.collectSubtreeIds(childId, collected);
    }

    return collected;
  }

  /** Save the direct children order of the container for restoration during cancellation. */
  private captureChildren (): Map<string, string[]> {
    const snapshot = new Map<string, string[]>();

    for (const item of this.store.items) {
      const children = (item.property as { children?: string[] }).children;

      if (children) {
        snapshot.set(item.id, [...children]);
      }
    }

    return snapshot;
  }

  /**
   * Find the nearest non-ancestor element to the target subtree for single-step navigation reference.
   * The target container may be located in the Store beneath its child elements, so checking adjacent array items is insufficient.
   * @param items Sort the Store elements in the order of the current hierarchy.
   * @param targetIndex Start index for the search, where the position itself is not considered a match.
   * @param movingIds follow the target subtree and skip elements with the given ID
   * @param parentId Get the ID of the ancestor with the same level as the target element, where the root element is undefined.
   * @param direction Find direction, -1 moves forward, 1 moves backward.
   */
  private findReferenceItem (
    items: ArtisItem[],
    targetIndex: number,
    movingIds: Set<string>,
    parentId: string | undefined,
    direction: -1 | 1,
  ): ArtisItem | undefined {
    for (let index = targetIndex + direction; index >= 0 && index < items.length; index += direction) {
      if (!movingIds.has(items[index].id) && this.getLogicalParentId(items[index].id) === parentId) {
        return items[index];
      }
    }

    return undefined;
  }

  /**
   * Find the closest sibling before or after the current element for use in boundary movement.
   * @param items Sort the Store elements in the order of the current hierarchy.
   * @param movingIds follow the target subtree and skip elements with the given ID
   * @param parentId Get the ID of the ancestor with the same level as the target element, where the root element is undefined.
   * @param boundary Find the leading or trailing ancestor element.
   */
  private findSiblingBoundary (
    items: ArtisItem[],
    movingIds: Set<string>,
    parentId: string | undefined,
    boundary: 'first' | 'last',
  ): ArtisItem | undefined {
    const start = boundary === 'last' ? items.length - 1 : 0;
    const step = boundary === 'last' ? -1 : 1;

    for (let index = start; index >= 0 && index < items.length; index += step) {
      if (!movingIds.has(items[index].id) && this.getLogicalParentId(items[index].id) === parentId) {
        return items[index];
      }
    }

    return undefined;
  }

  /** Read the logical parent of an element; fallback to the children relationship when the parentId is missing. @param itemId The ID of the element to query for its logical parent. */
  private getLogicalParentId (itemId: string): string | undefined {
    const item = this.store.items.find(candidate => candidate.id === itemId);

    if (item != null && item.parentId != null && item.parentId !== '') {
      return item.parentId;
    }

    return this.store.items.find(candidate => {
      const children = (candidate.property as { children?: string[] }).children;

      return children?.includes(itemId) ?? false;
    })?.id;
  }
}
