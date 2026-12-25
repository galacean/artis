import { it, vi, expect, describe } from 'vitest';
import { clearPlayerSceneResources } from '../../../../src/features/scene-runtime/player-resource-runtime';
import type { Player } from '../../../../src/shared';

describe('clearPlayerSceneResources', () => {
  it('disposes live textures before destroying current compositions', () => {
    const dispose = vi.fn();
    const destroyCurrentCompositions = vi.fn();
    const player = {
      disposed: false,
      destroyCurrentCompositions,
      getCompositions: () => [{
        textures: [
          { isDestroyed: false, dispose },
          { isDestroyed: true, dispose: vi.fn() },
        ],
      }],
    } as unknown as Player;

    clearPlayerSceneResources(player);

    expect(dispose).toHaveBeenCalledOnce();
    expect(destroyCurrentCompositions).toHaveBeenCalledOnce();
  });
});
