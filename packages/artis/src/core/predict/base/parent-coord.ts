import { Box2, Vector2 } from '../../../shared';

/**
 * Translate the child element's world bounding box to the local space, with the center of the parent's bounding box as the origin.
 * @param childBox The bounding box of the child element world.
 * @returns Returns a copy of the child bounding box if the parent bounding box is null.
 */
export function worldToLocalBox (childBox: Box2, parentBox: Box2): Box2 {
  if (parentBox.isEmpty()) {
    return childBox.clone();
  }
  const parentCenter = parentBox.getCenter(new Vector2());
  const localMin = new Vector2().subtractVectors(childBox.min, parentCenter);
  const localMax = new Vector2().subtractVectors(childBox.max, parentCenter);

  return new Box2(localMin, localMax);
}

/**
 * Translate the child element's bounding box to world space, with the center of the parent's bounding box as the origin.
 * @returns Returns a copy of the child's bounding box when the parent's bounding box is empty.
 */
export function localToWorldBox (childBox: Box2, parentBox: Box2): Box2 {
  if (parentBox.isEmpty()) {
    return childBox.clone();
  }
  const parentCenter = parentBox.getCenter(new Vector2());
  const worldMin = new Vector2().addVectors(childBox.min, parentCenter);
  const worldMax = new Vector2().addVectors(childBox.max, parentCenter);

  return new Box2(worldMin, worldMax);
}
