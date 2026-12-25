import { CompositionComponent, getPlayerItemById, VFXItem } from '../../../shared';
import type { Composition } from '../../../shared';

/** The editor layer's identity and hierarchy within the current composition. */
export interface LayerItem {
  vfxItemId: string;
  parentId?: string;
}

/**
 * Assign independent drawing priorities by editor hierarchy. Hide nodes while preserving their positions, and re-enable them without relying on component registration order.
 * @param composition Business synthesis
 * @param layers Arrange elements in the order they appear in the editor.
 */
export function syncSceneRenderOrder (composition: Composition, layers: readonly LayerItem[]): void {
  // The SceneArtis background occupies 0. The scene tree is divided into segments for the group and the board, with the board subtree occupying the next segment.
  let order = 1;

  function visit (item: VFXItem, boundByTimeline = false): void {
    item.renderOrder = order++;
    const component = item.getComponent(CompositionComponent);
    const timeline = component?.timelineAsset;

    if (timeline && timeline.tracks.length > 0) {
      // Preserve existing animation draw order. The main track already includes layer bindings; do not traverse their child trees again.
      for (const track of timeline.tracks) {
        const bound = component.getBinding(track);

        if (bound instanceof VFXItem) {
          visit(bound, true);
        }
      }
    } else if (!boundByTimeline) {
      for (const child of item.children) {
        visit(child);
      }
    }
  }

  for (const layer of layers) {
    if (layer.parentId != null && layer.parentId !== '') {
      continue;
    }
    const item = getPlayerItemById(composition, layer.vfxItemId);

    if (item) {
      visit(item);
    }
  }
}
