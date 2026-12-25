import { Vector2, getTransformedBoxCorners, transformedBoxContainsPoint } from '../../shared';
import type { Box2, Matrix3 } from '../../shared';

/**
 * @internal
 * The CSS positioning result for the HTML card overlay rendering.
 */
export type CardOverlayBoxStyle = {
  left: string;
  top: string;
  width: string;
  height: string;
  contentWidth: number;
  contentHeight: number;
  transform: string;
}

/**
 * Calculate CSS positioning style based on the view Box2, transformations, and target dimensions.
 * @param box The card is aligned with the view coordinates.
 * @param transform Card view transformations.
 * @param width The target rendering width must be greater than 0 to proceed with the matrix path.
 * @param height The target height must be greater than 0 to proceed with the matrix path.
 * @param offsetX Horizontal offset, used to translate the coordinate origin, default is 0.
 * @param offsetY Vertical offset, used to translate the coordinate origin, default is 0.
 * @returns An object containing `left`, `top`, `width`, `height`, and `transform` styles.
 * @internal
 */
export function getCardOverlayBoxStyle (
  box: Box2,
  transform: Matrix3 | undefined,
  width: number,
  height: number,
  offsetX = 0,
  offsetY = 0,
): CardOverlayBoxStyle {
  const points = transform ? getTransformedBoxCorners(transform) : [];

  if (width > 0 && height > 0 && points.length === 4) {
    const [leftTop, rightTop, , leftBottom] = points;
    const contentWidth = width;
    const contentHeight = height;
    const a = (rightTop.x - leftTop.x) / contentWidth;
    const b = (rightTop.y - leftTop.y) / contentWidth;
    const c = (leftBottom.x - leftTop.x) / contentHeight;
    const d = (leftBottom.y - leftTop.y) / contentHeight;
    const e = leftTop.x - offsetX;
    const f = leftTop.y - offsetY;

    return {
      left: '0px',
      top: '0px',
      width: `${formatPixelNumber(contentWidth)}px`,
      height: `${formatPixelNumber(contentHeight)}px`,
      contentWidth,
      contentHeight,
      transform: `matrix(${formatMatrixNumber(a)}, ${formatMatrixNumber(b)}, ${formatMatrixNumber(c)}, ${formatMatrixNumber(d)}, ${formatMatrixNumber(e)}, ${formatMatrixNumber(f)})`,
    };
  }

  const contentWidth = box.max.x - box.min.x;
  const contentHeight = box.max.y - box.min.y;

  return {
    left: `${box.min.x - offsetX}px`,
    top: `${box.min.y - offsetY}px`,
    width: `${contentWidth}px`,
    height: `${contentHeight}px`,
    contentWidth,
    contentHeight,
    transform: '',
  };
}

/**
 * Check if a point is within the card view range.
 * @param box The card is aligned with the view coordinates.
 * @param transform Card view transformations.
 * @param point Undetermined two-dimensional point.
 * @returns Returns true if the point is inside the box.
 */
export function isPointInCardOverlayBox (box: Box2, transform: Matrix3 | undefined, point: { x: number; y: number }): boolean {
  const viewPoint = new Vector2(point.x, point.y);

  return transform ? transformedBoxContainsPoint(transform, viewPoint) : box.containsPoint(viewPoint);
}

/**
 * Format matrix numbers for CSS, avoiding -0 and trimming trailing zeros after six-decimal formatting.
 * @param value Element values of the matrix.
 * @returns Format the string to represent a formatted number.
 */
function formatMatrixNumber (value: number): string {
  const normalized = Object.is(value, -0) ? 0 : value;

  return Number(normalized.toFixed(6)).toString();
}

/**
 * Round the pixel values to 6 decimal places and remove CSS that is not meaningful.
 * @param value The original pixel value.
 * @returns Text that can be placed in CSS pixel declarations.
 */
function formatPixelNumber (value: number): string {
  const normalized = Object.is(value, -0) ? 0 : value;

  return Number(normalized.toFixed(6)).toString();
}
