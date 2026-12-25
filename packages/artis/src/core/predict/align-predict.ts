import type { Box2 } from '../../shared';
import { boxSize, boxCenter, unionBoxes } from './base';
import { AlignType } from './types';

/**
 * The offline prediction algorithm for `item.align` uses the same geometric rules as the `item.align` command.
 */

export type BoxInput = {
  /** Unique identifier. */
  id: string;
  /** Element bounding box. */
  box: Box2; }

/**
 * Calculate the center position for each element.
 * @param inputs Element ID + Pixel bounding box list
 * @param alignType Align type (left/right/horizontal-center/top/bottom/vertical-center)
 * @returns Return an empty map for elements with fewer than 2 IDs. (Consistent with the execute guard.)
 */
export function computeAlignedPositions (
  inputs: BoxInput[],
  alignType: AlignType,
): Map<string, [number, number]> {
  const newPositions = new Map<string, [number, number]>();

  if (inputs.length < 2) {
    return newPositions;
  }

  const boxes = inputs.map(i => i.box);
  const unionBox = unionBoxes(boxes);
  const [unionCenterX, unionCenterY] = boxCenter(unionBox);

  for (const { id, box } of inputs) {
    const [centerX, centerY] = boxCenter(box);
    const [width, height] = boxSize(box);
    const halfWidth = width / 2;
    const halfHeight = height / 2;

    let nextX = centerX;
    let nextY = centerY;

    switch (alignType) {
      case AlignType.LEFT:
        nextX = unionBox.min.x + halfWidth;

        break;
      case AlignType.HORIZONTAL_CENTER:
        nextX = unionCenterX;

        break;
      case AlignType.RIGHT:
        nextX = unionBox.max.x - halfWidth;

        break;
      case AlignType.TOP:
        nextY = unionBox.min.y + halfHeight;

        break;
      case AlignType.VERTICAL_CENTER:
        nextY = unionCenterY;

        break;
      case AlignType.BOTTOM:
        nextY = unionBox.max.y - halfHeight;

        break;
    }

    newPositions.set(id, [nextX, nextY]);
  }

  return newPositions;
}
