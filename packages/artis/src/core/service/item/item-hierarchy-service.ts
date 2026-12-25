import { AssetType } from '../../asset';
import { isFrameItem, isGroupItem, isEffectsItem } from '../../item';
import type { ArtisItem } from '../../item';
import { findPlayerItemByInstanceId, moveItemToRoot, moveItemToFrame, getItemTransformUnderParent } from '../../renderer/player';
import type { ItemSchema } from '../../types';
import type { ItemHierarchyServiceOptions } from './types';

/**
 * @internal
 * Manage Group/Frame hierarchies, tree traversal, and deletion transactions.
 */
export class ItemHierarchyService {
  private readonly options: ItemHierarchyServiceOptions;

  /**
   * Create a hierarchy of collaborators.
   * @param options Run-time dependencies
   */
  constructor (options: ItemHierarchyServiceOptions) {
    this.options = options;
  }

  /**
   * Separate the direct child elements of the Group into the root node of the main scene.
   * @param groupId "Group element ID"
   * @param itemIds ID of the elements to be separated
   */
  detachGroupChildrenToRoot (groupId: string, itemIds: readonly string[]): boolean {
    const group = this.getItem(groupId);
    const groupPlayerItem = this.options.findPlayerItemById(groupId);
    const root = this.options.renderer.player.getCompositions()[0]?.sceneRoot;

    if (!isGroupItem(group) || !groupPlayerItem || root == null) {
      return false;
    }
    const detachedIds = new Set<string>();

    for (const itemId of itemIds) {
      const item = this.getItem(itemId);
      const playerItem = this.options.findPlayerItemById(itemId);

      if (item?.parentId !== groupId || !playerItem) {
        continue;
      }
      if (moveItemToRoot(playerItem, root)) {
        item.parentId = undefined;
        detachedIds.add(itemId);
      }
    }
    group.property.children = group.property.children.filter(id => !detachedIds.has(id));

    return true;
  }

  /**
   * Restore the direct children order of the Group to match the parent-child relationship of the Player.
   * @param groupId "Group element ID"
   * @param children Order of complete child elements
   * @param itemIdsToRestore Restore the parent-child relationship of elements when they are being restored.
   */
  restoreGroupChildren (
    groupId: string,
    children: readonly string[],
    itemIdsToRestore: readonly string[] = children,
  ): boolean {
    const group = this.getItem(groupId);
    const groupPlayerItem = this.options.findPlayerItemById(groupId);

    if (!isGroupItem(group) || !groupPlayerItem) {
      return false;
    }
    group.property.children = [...children];
    for (const itemId of itemIdsToRestore) {
      const item = this.getItem(itemId);
      const playerItem = this.options.findPlayerItemById(itemId);

      if (!item || !playerItem || item.parentId === groupId) {
        continue;
      }
      const transform = getItemTransformUnderParent(playerItem, groupPlayerItem);

      if (!transform) {
        continue;
      }
      moveItemToFrame(playerItem, groupPlayerItem, transform);
      item.parentId = groupId;
    }

    return true;
  }

  /**
   * Remove the model relationship between the element and the specified parent Group.
   * @param itemId The ID of the child element.
   * @param parentId The ID of the parent element.
   */
  removeItemParent (itemId: string, parentId: string): boolean {
    const item = this.getItem(itemId);

    if (item?.parentId !== parentId) {
      return false;
    }
    const parent = this.getItem(parentId);

    if (isGroupItem(parent)) {
      parent.property.children = parent.property.children.filter(childId => childId !== itemId);
    }
    item.parentId = undefined;

    return true;
  }

  /**
   * Collect elements and their descendants, including Group, Frame, and Effects.
   * @param itemIds Start element ID
   */
  collectItemsWithChildren (itemIds: string[]): string[] {
    const collected = new Set<string>();
    /**
     * Collect a single element and its descendants.
     * @param id Get the ID of the current element.
     */
    const collect = (id: string): void => {
      const item = this.getItem(id);

      if (!item || collected.has(id)) {
        return;
      }
      collected.add(id);
      const children = (item.property as { children?: string[] }).children;

      children?.forEach(collect);
    };

    itemIds.forEach(collect);

    return [...collected];
  }

  /** Get the Schema of the target element and its descendants, with children appearing before the container, and reject cycles in the hierarchy.
   * @param itemIds List of IDs for the source element to be copied
   */
  getItemSchemasWithDescendants (itemIds: readonly string[]): ItemSchema[] {
    const visited = new Set<string>();
    const visiting = new Set<string>();
    const result: ItemSchema[] = [];
    /** Collects the single element and its descendants using depth-first traversal. @param id The ID of the current element. */
    const visit = (id: string): void => {
      if (visited.has(id)) {
        return;
      }
      if (visiting.has(id)) {
        throw new Error(`[Artis] 检测到循环层级: ${id}`);
      }
      const item = this.getItem(id);

      if (!item) {
        throw new Error(`[Artis] 找不到元素: ${id}`);
      }
      visiting.add(id);
      const children = (item.property as { children?: string[] }).children ?? [];

      for (const childId of children) {
        visit(childId);
      }
      visiting.delete(id);
      visited.add(id);
      result.push(item.toSchema(true));
    };

    for (const id of itemIds) {
      visit(id);
    }

    return result;
  }

  /**
   * Clean up children, runtime resources, and identity mappings by element type.
   * @param id ID of the element to be deleted
   */
  removeItem (id: string): void {
    const item = this.getItem(id);

    if (!item) {
      return;
    }
    const snapshots = this.options.mutationPort.snapshot();

    this.options.cancelPendingRequests(id);
    if (item.pendingResource === true) {
      item.pendingResource = false;
    }
    this.options.loadingTips.close(id);

    if (isGroupItem(item)) {
      const childIds = [...item.property.children];
      const parentIsFrame = item.parentId != null && isFrameItem(this.getItem(item.parentId));
      const frameId = parentIsFrame ? item.parentId : undefined;

      if (frameId != null && frameId !== '') {
        this.options.moveItemsToFrame(childIds, frameId);
        this.options.applyFrameAutoLayout(frameId);
      } else {
        const root = this.options.renderer.player.getCompositions()[0]?.sceneRoot;

        for (const childId of childIds) {
          const child = this.getItem(childId);

          if (!child) {
            continue;
          }
          child.parentId = undefined;
          const childPlayerItem = this.options.findPlayerItemById(childId);

          if (root != null && childPlayerItem) {
            moveItemToRoot(childPlayerItem, root);
            this.options.syncItemTransform(childId);
          }
        }
      }
    } else if (isFrameItem(item)) {
      const childIds = [...item.property.children];

      if (childIds.length > 0) {
        this.options.moveItemsOutOfFrame(childIds);
      }
    } else if (isEffectsItem(item)) {
      for (const childId of this.collectItemsWithChildren([id]).filter(childId => childId !== id)) {
        this.removeItem(childId);
      }
    }

    if (item.parentId != null && item.parentId !== '') {
      const parent = this.getItem(item.parentId);

      if (isFrameItem(parent)) {
        parent.removeChild(id);
      } else {
        const children = (parent?.property as { children?: string[] } | undefined)?.children;
        const index = children?.indexOf(id) ?? -1;

        if (children && index !== -1) {
          children.splice(index, 1);
        }
      }
    }

    this.options.releaseCustomItem?.(item);
    const index = this.options.store.items.findIndex(candidate => candidate.id === id);

    if (index !== -1) {
      this.options.store.items.splice(index, 1);
    }
    if (isFrameItem(item)) {
      this.options.frameManager.deleteFrame(item.vfxItemId);
    }
    // The actual content of Effects/Frame is attached to a placeholder node during pre-composition. Galacean destroys the parent node when it is destroyed.
    // promotes child nodes to the parent; destroy the precomposition first or it remains at the canvas's top left with the default transform after deletion.
    const playerItem = this.options.findPlayerItemById(id);

    if ((isEffectsItem(item) || isFrameItem(item)) && item.subCompositionItemId) {
      const composition = this.options.renderer.player.getCompositions()[0];
      const subCompositionItem = findPlayerItemByInstanceId(composition?.items, item.subCompositionItemId);

      if (subCompositionItem && subCompositionItem !== playerItem) {
        subCompositionItem.dispose();
      }
      item.subCompositionItemId = '';
    }
    playerItem?.dispose();
    this.options.getSelection()?.removeSelectedItems([this.options.toVfxItemId(id)]);
    this.options.assetManager.unbindElement(id);
    this.options.assetManager.purgeUnused(AssetType.EFFECT);
    this.options.unregisterIdentity(id);
    this.options.renderer.gotoEdit(undefined, this.options.store.items);
    this.options.mutationPort.recordDiff(snapshots);
    this.options.mutationPort.recordDelete(id);
  }

  /**
   * Query data elements.
   * @param id Item ID
   */
  private getItem (id: string): ArtisItem | undefined {
    return this.options.store.items.find(item => item.id === id);
  }
}
