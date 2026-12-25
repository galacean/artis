import type { spec, Vector2 } from '../../../shared';
import type { ViewportRange } from '../../types';

/** Source of the viewport state change. */
export type ViewportSource = 'view' | 'gizmo'

/** Take a snapshot of the current viewport state. */
export type ViewportState = {
  /** Scale value. */
  zoom: number;
  /** Shift. */
  translation: spec.vec2;
  /** Content ratio. */
  contentRatio: number;
  /** Data source. */
  source?: ViewportSource;
}

/** Update the viewport compensation ratio. */
export type ViewportRatios = {
  /** Width ratio. */
  widthRatio?: number;
  /** Proportional height. */
  heightRatio?: number;
  /** Pixel ratio. */
  pixelRatio?: number;
}

/** Event mapping in the ViewService. */
export type ViewServiceEventMap = {
  /** Event parameters list. */
  'change': [state: ViewportState];
  /** Event parameters list. */
  'resize': [size: spec.vec2];
}

/** Initialize the ViewService options. */
export type ViewServiceOptions = {
  /** Minimum zoom level. */
  minZoom?: number;
  /** Maximum zoom level. */
  maxZoom?: number;
  /** Initial scale value. */
  initialZoom?: number;
  /** Mount the DOM container for the view. */
  container?: HTMLElement;
  /** Initial displacement. */
  initialTranslation?: Vector2;
  /** Viewport range. */
  viewportRange?: ViewportRange;
}
