import type { Box2 } from '../../shared';
import type { ViewportFitShiftParam } from '../../core';

/** View Focus Parameters */
export type ViewportFitParam = ViewportFitToBoxParam | ViewportFitToItemsParam

/** View Focus Rect Parameter */
export type ViewportFitToBoxParam = {
  /** Type: Enclosing Box */
  type: 'box';
  /** Offset parameter */
  shift?: ViewportFitShiftParam;
  /** Bounding box of the target in the pixel coordinate system */
  target?: Box2;
}

/** View Focus Element Parameters */
export type ViewportFitToItemsParam = {
  /** Type: Element */
  type: 'items';
  /** Offset parameter */
  shift?: ViewportFitShiftParam;
  /** Target element */
  target?: string[];
}
