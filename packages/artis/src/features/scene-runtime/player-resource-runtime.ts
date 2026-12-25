import type { Player } from '../../shared';

/**
 * @internal
 * Release the Player's current texture and sprite resource, retaining the Player instance for reuse in the next task.
 * @param player Clean up resources in the current scene for the Player.
 */
export function clearPlayerSceneResources (player: Player): void {
  for (const composition of player.getCompositions()) {
    for (const texture of composition.textures) {
      if (!texture.isDestroyed) {
        texture.dispose();
      }
    }
  }

  // @ts-expect-error Player.disposed exists at runtime but is absent from the public types.
  if (player.disposed !== true) {
    player.destroyCurrentCompositions();
  }
}
