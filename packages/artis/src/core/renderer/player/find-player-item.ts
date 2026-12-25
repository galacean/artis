import type { VFXItem } from '../../../shared';

/**
 * @internal
 * Recursively traverse the tree to return the first node whose instanceId matches the given instanceId.
 * @param items Create a list of root nodes from the `Player composition.items`.
 * @param id The ID of the target element instance.
 * @returns Return `undefined` if no node is hit; otherwise, return the node.
 */
export function findPlayerItemByInstanceId (
  items: VFXItem[] | undefined,
  id: string,
): VFXItem | undefined {
  if (!items) {
    return undefined;
  }
  for (const item of items) {
    if (item.getInstanceId() === id) {
      return item;
    }
    const child = findPlayerItemByInstanceId(item.children, id);

    if (child) {
      return child;
    }
  }

  return undefined;
}
