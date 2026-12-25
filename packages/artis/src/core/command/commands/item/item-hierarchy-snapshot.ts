import type { LayoutInfo } from '../../../../shared';
import { ArtisItemType } from '../../../item';
import type { ItemService } from '../../../service';
import { deepClone } from '../../../../utils/common-utils';

type ContainerHierarchySnapshot = {
  id: string;
  type: ArtisItemType.FRAME | ArtisItemType.GROUP;
  children: string[];
  layoutInfos?: Record<string, LayoutInfo>;
}

type ItemHierarchySnapshot = {
  parentIds: Map<string, string | undefined>;
  containers: Map<string, ContainerHierarchySnapshot>;
}

type HierarchyItemService = Pick<
  ItemService,
  'getArtisItem' | 'moveItemsToFrame' | 'restoreGroupChildren'
>

/**
 * @internal
 * Take a snapshot of the parent node and its container order/layout.
 * @param itemIds The ID of the element to be tracked.
 * @param itemService Element queries and restore parent entry point
 * @param parentOverrides The optional element's parent node should cover the value.
 * @returns Isolation snapshots for undo functionality
 */
export function captureItemHierarchy (
  itemIds: readonly string[],
  itemService: HierarchyItemService,
  parentOverrides: ReadonlyMap<string, string | undefined> = new Map(),
): ItemHierarchySnapshot {
  const parentIds = new Map<string, string | undefined>();
  const containers = new Map<string, ContainerHierarchySnapshot>();

  for (const itemId of itemIds) {
    const item = itemService.getArtisItem(itemId);

    if (!item) {
      continue;
    }
    const parentId = parentOverrides.has(itemId)
      ? parentOverrides.get(itemId)
      : item.parentId;

    parentIds.set(itemId, parentId);
    if (parentId == null || parentId === '' || containers.has(parentId)) {
      continue;
    }
    const parent = itemService.getArtisItem(parentId);

    if (parent?.type !== ArtisItemType.FRAME && parent?.type !== ArtisItemType.GROUP) {
      continue;
    }
    const property = parent.property as {
      children: string[];
      layoutInfos?: Record<string, LayoutInfo>;
    };

    containers.set(parentId, {
      id: parentId,
      type: parent.type,
      children: [...property.children],
      layoutInfos: parent.type === ArtisItemType.FRAME
        ? deepClone(property.layoutInfos)
        : undefined,
    });
  }

  return { parentIds, containers };
}

/**
 * @internal
 * Restore runtime parent-child relations through existing ItemService entry points and write back exact container order/layout.
 * @param snapshot take a snapshot of the layer before executing the code.
 * @param itemService Element queries and restore parent entry point
 * @param idRemap Mapping of the original element ID to the rebuilt true ID.
 */
export function restoreItemHierarchy (
  snapshot: ItemHierarchySnapshot,
  itemService: HierarchyItemService,
  idRemap: ReadonlyMap<string, string> = new Map(),
): void {
  /**
   * Map the original element IDs to the reconstructed IDs, preserving the original values when no mapping exists.
   * @param id The ID of the original elements recorded in the snapshot.
   */
  const remapId = (id: string): string => idRemap.get(id) ?? id;

  for (const container of snapshot.containers.values()) {
    const itemIds = [...snapshot.parentIds]
      .filter(([, parentId]) => parentId === container.id)
      .map(([itemId]) => remapId(itemId));
    const children = container.children.map(remapId);

    if (container.type === ArtisItemType.GROUP) {
      itemService.restoreGroupChildren(container.id, children, itemIds);
      continue;
    }

    itemService.moveItemsToFrame(itemIds, container.id);
    const frame = itemService.getArtisItem(container.id);

    if (frame?.type !== ArtisItemType.FRAME) {
      continue;
    }
    const property = frame.property as {
      children: string[];
      layoutInfos?: Record<string, LayoutInfo>;
    };

    property.children = children;
    property.layoutInfos = container.layoutInfos
      ? Object.fromEntries(Object.entries(container.layoutInfos).map(([id, info]) => [remapId(id), deepClone(info)]))
      : undefined;
  }
}
