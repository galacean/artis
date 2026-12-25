import type { Matrix4, Vector2, Vector3 } from '../../../shared';

/**
 * Update the interaction state viewport information.
 */
export type ViewInteractionParam = {
  /** Get the width of the DOM container. */
  width: number;
  /** Get the height of the DOM container. */
  height: number;
  /** User view zoom factor. */
  scale: number;
  /** Render the camera's contain-fit compensation ratio. */
  contentRatio: number;
  /** View translation amount. */
  translation: Vector2;
  /** Reset viewport translation. */
  resizeTranslation: Vector2;
  /** The ruler occupies the width. */
  rulerWidth?: number;
}

/**
 * Update camera information when the interaction state changes.
 */
export type CameraInteractionParam = {
  position: Vector3;
  rotation: Vector3;
  focusPosition: Vector3;
  focusRotation: Vector3;
  viewProjectionMatrix: Matrix4;
  inverseViewProjectionMatrix: Matrix4;
  baselineViewProjectionMatrix: Matrix4;
  inverseBaselineViewProjectionMatrix: Matrix4;
}

/**
 * Viewport data provider.
 */
export type ViewportProvider = {
  /** Read the viewport parameters. */
  getViewport (): ViewInteractionParam;
}

/**
 * Camera matrix data provider.
 */
export type CameraProvider = {
  /** Read the current camera matrix; return `undefined` if the camera is not ready. */
  getCameraInfo (): {
    viewProjectionMatrix: Matrix4;
    inverseViewProjectionMatrix: Matrix4;
    viewMatrix: Matrix4;
    viewportMatrix: Matrix4;
  } | undefined;
}

/**
 * Element World Transform Provider.
 */
export type ItemTransformProvider = {
  /** Read the world matrix of an element. @param id The ID of the element. */
  getWorldMatrix (id: string): Matrix4 | undefined;
}

/**
 * Collection of dependencies for InteractionService.
 */
export type InteractionConfig = {
  viewportProvider: ViewportProvider;
  cameraProvider: CameraProvider;
  itemTransformProvider: ItemTransformProvider;
}
