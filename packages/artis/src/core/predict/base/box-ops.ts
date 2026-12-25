import { Box2, DEG2RAD, Vector2, rotateBox } from '../../../shared';

/**
 * Calculate the union of bounding boxes.
 * @param boxes Compute the bounding box of the union.
 * @returns Create a new instance of the union bounding box without polluting the input parameters.
 */
export function unionBoxes (boxes: Box2[]): Box2 {
  const unionBox = new Box2();

  for (const box of boxes) {
    unionBox.union(box);
  }

  return unionBox;
}

/**
 * Get the center [x, y] of the bounding box. Return [0, 0] for an empty box (consistent with Box2.getCenter for an empty box).
 * @param box Bounding box in pixel coordinate system
 * @returns The center coordinates of the bounding box are `[x, y]`.
 */
export function boxCenter (box: Box2): [number, number] {
  const center = box.getCenter(new Vector2());

  return [center.x, center.y];
}

/**
 * Get the dimensions of the bounding box [width, height]. Return [0, 0] for an empty box.
 * @param box Bounding box in pixel coordinate system
 * @returns Bounding-box dimensions `[width, height]`.
 */
export function boxSize (box: Box2): [number, number] {
  const size = box.getSize(new Vector2());

  return [size.x, size.y];
}

/**
 * Recalculate the bounding box by centering, rotating, and scaling.
 * @param box Base size box; use only width/height, ignoring current position/rotation
 * @param pos Set the new center position.
 * @param rot Rotate by an angle (degrees), default 0
 * @param scale [sx, sy] scales the coordinates, defaulting to [1, 1].
 * @returns New bounding box after transformation (instance)
 */
export function transformBox (
  box: Box2,
  pos: [number, number],
  rot?: number,
  scale?: [number, number],
): Box2 {
  const [w, h] = boxSize(box);
  const sx = scale?.[0] ?? 1;
  const sy = scale?.[1] ?? 1;
  const angle = (rot ?? 0) * DEG2RAD;

  return rotateBox(
    new Box2().setFromCenterAndSize(new Vector2(...pos), new Vector2(w * sx, h * sy)),
    angle,
  );
}
