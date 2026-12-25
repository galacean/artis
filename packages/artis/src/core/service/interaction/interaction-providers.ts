import { Matrix4 } from '../../../shared';
import type { Renderer } from '../../renderer';
import { findPlayerItemByInstanceId } from '../../renderer/player';
import type { ViewService } from '../view';
import type { CameraProvider, ViewportProvider, ItemTransformProvider } from './types';

/**
 * @internal
 * Viewport data provider returning container dimensions and current zoom / translation.
 *
 * @param container Get the DOM container for the canvas (offsetWidth/Height to get the real layout dimensions).
 * @param viewService Viewport service (provides effectiveZoom and translation)
 * @returns Read the provider that provides the current container and viewport state.
 */
export function createViewportProvider (container: HTMLElement, viewService: ViewService): ViewportProvider {
  return {
    /** Read the container dimensions and the latest viewport parameters from the ViewService. */
    getViewport: () => ({
      width: container.offsetWidth,
      height: container.offsetHeight,
      scale: viewService.zoom,
      contentRatio: viewService.contentRatio,
      translation: viewService.translation,
      resizeTranslation: viewService.resizeTranslation,
    }),
  };
}

/**
 * @internal
 * Camera data provider: Get VP / Inverted VP / View matrix from the activated camera.
 * Return undefined when no active combination or camera is available.
 * @param renderer Provide the renderer for the current Player and the active combination.
 * @returns Read the current camera matrix from the provider.
 */
export function createCameraProvider (renderer: Renderer): CameraProvider {
  return {
    /** Get the projection, view, and viewport matrices of the active camera. */
    getCameraInfo: () => {
      const camera = renderer.player.getCompositions()?.[0]?.camera;

      if (camera == null) {
        return undefined;
      }

      return {
        viewProjectionMatrix: new Matrix4().copyFrom(camera.getViewProjectionMatrix()),
        inverseViewProjectionMatrix: new Matrix4().copyFrom(camera.getInverseViewProjectionMatrix()),
        viewMatrix: new Matrix4().copyFrom(camera.getViewMatrix()),
        viewportMatrix: new Matrix4().copyFrom(camera.getViewportMatrix()),
      };
    },
  };
}

/**
 * @internal
 * Item transform provider: find a node by instanceId in the composition tree and return its world matrix.
 * Return `undefined` if a node is missing or has no `transform`.
 * @param renderer Provide the renderer for the current Player and the game tree.
 * @returns Read the runtime element world matrix provider.
 */
export function createItemTransformProvider (renderer: Renderer): ItemTransformProvider {
  return {
    /**
     * Query the world transformation matrix of the current runtime element.
     * @param id The runtime instanceId of an element.
     */
    getWorldMatrix: (id: string) => {
      const composition = renderer.player.getCompositions()?.[0];

      if (composition == null) {
        return undefined;
      }
      const playerItem = findPlayerItemByInstanceId(composition.items, id);

      if (!playerItem?.transform) {
        return undefined;
      }

      return Matrix4.fromArray(playerItem.transform.getWorldMatrix().elements);
    },
  };
}
