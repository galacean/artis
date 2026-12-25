import { DistributeType } from './types';

/**
 * The offline prediction algorithm for `item.distribute` uses the same set of geometric rules as `item.distribute`.
 */
export type CenterInput = {
  /** Unique identifier. */
  id: string;
  /** Center point. */
  center: [number, number];
}

/**
 * Calculate the center position after the distribution of each element.
 * @param inputs Element ID + Current center [x, y] list
 * @param distributeType Distribution type (horizontal-spacing / vertical-spacing)
 * @returns Item ID → distributed center [x, y]; an empty mapping for an empty list
 */
export function computeDistributedPositions (
  inputs: CenterInput[],
  distributeType: DistributeType,
): Map<string, [number, number]> {
  const newPositions = new Map<string, [number, number]>();
  const count = inputs.length;

  if (count === 0) {
    return newPositions;
  }

  const isHorizontal = distributeType === DistributeType.HORIZONTAL_SPACING;
  const sorted = [...inputs].sort((left, right) =>
    isHorizontal ? left.center[0] - right.center[0] : left.center[1] - right.center[1],
  );

  const first = sorted[0].center;
  const last = sorted[count - 1].center;
  const denom = count > 1 ? count - 1 : 1;
  const stepX = (last[0] - first[0]) / denom;
  const stepY = (last[1] - first[1]) / denom;

  for (let index = 0; index < count; index++) {
    const { id, center } = sorted[index];
    const nextX = isHorizontal ? first[0] + stepX * index : center[0];
    const nextY = isHorizontal ? center[1] : first[1] + stepY * index;

    newPositions.set(id, [nextX, nextY]);
  }

  return newPositions;
}
