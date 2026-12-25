import type { VFXItem } from '../../shared';
import { isEffectsItem } from './effects-item';
import type { ArtisItem } from './types';

/**
 * Synchronous editing of elements and animation pre-composition for runtime visibility.
 * @param item The element containing the visible state.
 * @param playerItem The corresponding Player element.
 * @internal
 */
export function syncItemVisibilityToPlayer (item: ArtisItem, playerItem: VFXItem | undefined): void {
  if (!playerItem) {
    return;
  }
  if (playerItem.isVisible !== item.visible) {
    playerItem.setVisible(item.visible);
  }
  if (isEffectsItem(item) && item.subCompositionItemId) {
    const compositionItem = playerItem.children.find(child => child.getInstanceId() === item.subCompositionItemId);

    if (compositionItem && compositionItem.isVisible !== item.visible) {
      compositionItem.setVisible(item.visible);
    }
  }
}
