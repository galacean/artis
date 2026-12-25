import { CompositionComponent } from '../../../shared';
import type { Player, VFXItem } from '../../../shared';
import type { TransformLike, TrackInstanceLike, TransformPlayableLike, CompositionComponentLike } from './types';

/** Informs the Effects animation of the baseline of the element's transform changes after editing. */
export class RefreshAnimationBaseService {
  /**
   * Set the origin of the transformation for the element's animation on the refresh.
   * @param player "Effects Player"
   * @param item Edit the VFXItem to use the new transform.
   */
  refreshByItem (player: Player, item: VFXItem): void {
    try {
      const composition = player.getCompositions()?.[0];
      const compComp = composition?.getComponent(CompositionComponent) as unknown as CompositionComponentLike | undefined;
      const roots = compComp?._timelineInstance?.masterTrackInstances;

      if (!roots || !Array.isArray(roots)) {
        return;
      }
      for (const root of roots) {
        this.visit(root, item);
      }
    } catch (e) {
      console.warn('[RefreshAnimationBase] refresh skipped:', e);
    }
  }

  /**
   * Perform a depth-first traversal of the TrackInstance tree, attempting to refresh the baseline for each node's clipPlayables.
   * @param node The current instance node of the current traversal.
   * @param item The element that requires refreshing the animation baseline during runtime.
   */
  private visit (node: TrackInstanceLike, item: VFXItem): void {
    const playables = node.mixer?.clipPlayables;

    if (Array.isArray(playables)) {
      for (const p of playables) {
        this.rebaseIfMatched(p as TransformPlayableLike, item);
      }
    }
    const children = node.children;

    if (Array.isArray(children)) {
      for (const child of children) {
        this.visit(child, item);
      }
    }
  }

  /**
   * Set the originalTransform baseline to reset when a TransformPlayable is bound to an element that also triggers a transform animation.
   * @param playable Check the TransformPlayable component
   * @param item Completed runtime element transformation.
   */
  private rebaseIfMatched (playable: TransformPlayableLike, item: VFXItem): void {
    if (playable.boundObject !== item) {
      return;
    }
    if (!hasAnimation(playable)) {
      return;
    }
    const orig = playable.originalTransform;

    if (!orig) {
      // No start(): processFrame() will capture the current transform as baseline, which is already consistent, so rebase is not needed.
      return;
    }
    const transform = (item as { transform: TransformLike }).transform;

    try {
      orig.position?.copyFrom?.(transform.position);
      const rot = transform.getRotation?.();

      if (rot) {
        orig.rotation?.copyFrom?.(rot);
      }
      const s = transform.scale;

      if (s != null) {
        // Equivalent to TransformPlayable.start(): scale.z = scale.x (GE editor does not support z-axis scale control)
        orig.scale?.set?.(s.x, s.y, s.x);
      }
    } catch (e) {
      console.warn('[RefreshAnimationBase] rebase field skipped:', e);
    }
  }
}

/**
 * Only when TransformPlayable includes positionOverLifetime / sizeOverLifetime /
 * When `rotationOverLifetime` is not null, `sampleAnimation` will only cover the corresponding channel if `rotationOverLifetime` is non-null, and `rebase` is required.
 * Do not enter, do not cover transform, skip cost if not playable.
 * @param playable Check the TransformPlayable component
 */
function hasAnimation (playable: TransformPlayableLike): boolean {
  if (playable.positionOverLifetime && Object.keys(playable.positionOverLifetime).length > 0) {
    return true;
  }
  if (playable.sizeOverLifetime && Object.keys(playable.sizeOverLifetime).length > 0) {
    return true;
  }
  if (playable.rotationOverLifetime && Object.keys(playable.rotationOverLifetime).length > 0) {
    return true;
  }

  return false;
}
