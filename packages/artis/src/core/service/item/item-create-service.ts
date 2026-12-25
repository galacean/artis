import { ArtisItemType } from '../../item';
import type { ArtisItem } from '../../item';
import { Box2, Vector2 } from '../../../shared';
import type { ItemInitPositionNode, ItemInitPositionResult } from '../../types';
import type { ItemInitPositionOptions, ItemCreateServiceOptions } from './types';

const DEFAULT_FREE_LAYOUT_WRAP_THRESHOLD = 12000;

/** Initial position calculation uses the minimum element snapshot, which can also represent elements that have not been created in this batch. */
type PlacementItem = Pick<ArtisItem, 'id' | 'type' | 'parentId'> & {
  property: Pick<ArtisItem['property'], 'position' | 'scale' | 'width' | 'height'>;
}

/**
 * @internal
 * Calculate the initial position for new elements to avoid collisions.
 */
export class ItemCreateService {
  private readonly options: ItemCreateServiceOptions;

  /**
   * Create an author for the element positioning.
   * @param options Data dependencies
   */
  constructor (options: ItemCreateServiceOptions) {
    this.options = options;
  }

  /**
   * Calculate initial positions in input order, avoiding existing items and already placed items in this batch without modifying Store.
   * @param nodes New Element ID and Size List
   * @param options Layout options
   * @returns The ID of the element corresponding to the input order and a list of pixel coordinates.
   */
  getInitPosition (nodes: ItemInitPositionNode<Vector2>[], options?: ItemInitPositionOptions): ItemInitPositionResult[] {
    const excludedIds = new Set(options?.excludeIds ?? []);
    const items: PlacementItem[] = this.options.store.items.filter(item => !excludedIds.has(item.id));
    const rowScale = options?.rowScale ?? new Vector2(1, 1);

    return nodes.map(({ id, nodeSize }) => {
      const position: [number, number] = !items.length
        ? [0, 0]
        : options?.layout === 'row'
          ? this.initPositionByRow(items, nodeSize, options.rowAnchor ?? new Vector2(), rowScale, options.shift ?? 20)
          : this.initPositionByFree(
            items,
            nodeSize,
            options?.wrapMode,
            options?.wrapThreshold ?? DEFAULT_FREE_LAYOUT_WRAP_THRESHOLD,
            options?.shift ?? 20,
          );

      // Add the result to the placeholder set for this calculation, ensuring that subsequent elements do not interfere; do not write to the actual Store.
      items.push({
        id,
        type: ArtisItemType.SPRITE,
        property: {
          position,
          width: nodeSize.x,
          height: nodeSize.y,
          scale: options?.layout === 'row' ? rowScale.toArray() : [1, 1],
        },
      });

      return { id, position };
    });
  }

  /**
   * Check if two bounding boxes are overlapping by their centers.
   * @param rect1 The first bounding box.
   * @param rect2 The second bounding box.
   */
  private haveIntersection (rect1: Box2, rect2: Box2): boolean {
    const rect1Center = rect1.getCenter();
    const rect2Center = rect2.getCenter();
    const rect1Size = rect1.getSize();
    const rect2Size = rect2.getSize();
    const r1Left = rect1Center.x - rect1Size.x / 2;
    const r1Right = rect1Center.x + rect1Size.x / 2;
    const r1Top = rect1Center.y - rect1Size.y / 2;
    const r1Bottom = rect1Center.y + rect1Size.y / 2;
    const r2Left = rect2Center.x - rect2Size.x / 2;
    const r2Right = rect2Center.x + rect2Size.x / 2;
    const r2Top = rect2Center.y - rect2Size.y / 2;
    const r2Bottom = rect2Center.y + rect2Size.y / 2;

    return !(r1Right <= r2Left || r1Left >= r2Right || r1Bottom <= r2Top || r1Top >= r2Bottom);
  }

  /**
   * Reference the right-bottom element for positioning and wrap at the threshold.
   * @param items Existing elements
   * @param nodeSize Set new element sizes.
   * @param wrapMode "Set the line break strategy."
   * @param wrapThreshold Automatic line breaking threshold
   * @param shift Element spacing
   */
  private initPositionByFree (
    items: PlacementItem[],
    nodeSize: Vector2,
    wrapMode: 'wrap' | 'nowrap' | undefined,
    wrapThreshold: number,
    shift: number,
  ): [number, number] {
    const topLeft = new Vector2(-Infinity, -Infinity);

    for (const item of items) {
      if (item.type === ArtisItemType.GROUP) {
        continue;
      }
      if (item.parentId != null && item.parentId !== '') {
        const parent = items.find(candidate => candidate.id === item.parentId);

        if (parent?.type === ArtisItemType.FRAME) {
          continue;
        }
      }
      const [x, y] = item.property.position;
      const [scaleX, scaleY] = item.property.scale;
      const width = item.property.width ?? 0;
      const height = item.property.height ?? 0;
      const top = Math.ceil(y - (height * scaleY) / 2);

      if (top > topLeft.y) {
        topLeft.x = Math.ceil(x + (width * scaleX) / 2);
        topLeft.y = top;
      } else if (top === topLeft.y) {
        topLeft.x = Math.ceil(Math.max(topLeft.x, x + (width * scaleX) / 2));
      }
    }

    if (wrapMode === 'wrap' || (topLeft.x > wrapThreshold && wrapMode !== 'nowrap')) {
      for (const item of items) {
        if (item.type === ArtisItemType.GROUP) {
          continue;
        }
        const [x, y] = item.property.position;
        const [scaleX, scaleY] = item.property.scale;
        const width = item.property.width ?? 0;
        const height = item.property.height ?? 0;

        topLeft.x = Math.min(x - (width * scaleX) / 2, topLeft.x);
        topLeft.y = Math.max(y + (height * scaleY) / 2, topLeft.y);
      }

      return [topLeft.x + nodeSize.x / 2, topLeft.y + nodeSize.y / 2 + shift];
    }

    let intersects = false;
    const newNodeCenter = topLeft.clone().add(nodeSize.clone().multiply(0.5));
    const newNodeRect = new Box2().setFromCenterAndSize(newNodeCenter, nodeSize);

    for (const item of items) {
      if (item.type === ArtisItemType.GROUP) {
        continue;
      }
      const [x, y] = item.property.position;
      const existingRect = new Box2().setFromCenterAndSize(
        new Vector2(x, y),
        new Vector2(item.property.width ?? 0, item.property.height ?? 0),
      );

      if (this.haveIntersection(newNodeRect, existingRect)) {
        intersects = true;
        topLeft.y = Math.max(Math.ceil(existingRect.getCenter().y + existingRect.getSize().y / 2), topLeft.y);
      }
    }

    return [
      topLeft.x + nodeSize.x / 2 + shift,
      topLeft.y + nodeSize.y / 2 + (intersects ? shift : 0),
    ];
  }

  /**
   * Search for an empty space to the right from the line anchor within a 10-second limit to prevent infinite deflection due to abnormal data.
   * @param items Existing elements
   * @param nodeSize Set new element sizes.
   * @param rowAnchor Set up a horizontal layout anchor.
   * @param rowScale Scale new elements
   * @param shift Element spacing
   */
  private initPositionByRow (
    items: PlacementItem[],
    nodeSize: Vector2,
    rowAnchor: Vector2,
    rowScale: Vector2,
    shift: number,
  ): [number, number] {
    const result = rowAnchor.clone();

    // Include spacing in collision detection so final offsets cannot move items into other bounds.
    result.x += shift;
    const startTime = Date.now();
    let intersects = true;

    while (intersects && Date.now() < startTime + 10000) {
      intersects = false;
      for (const item of items) {
        if (item.type === ArtisItemType.GROUP) {
          continue;
        }
        const [x, y] = item.property.position;
        const [scaleX, scaleY] = item.property.scale;
        const width = item.property.width ?? 0;
        const height = item.property.height ?? 0;
        const existingSize = (item.type === ArtisItemType.SPRITE || item.type === ArtisItemType.VIDEO)
          ? new Vector2(width * scaleX, height * scaleY)
          : new Vector2(width, height);
        const existingRect = new Box2().setFromCenterAndSize(new Vector2(x, y), existingSize);
        const newNodeRect = new Box2().setFromCenterAndSize(
          result,
          new Vector2(nodeSize.x * rowScale.x, nodeSize.y * rowScale.y),
        );

        if (this.haveIntersection(newNodeRect, existingRect)) {
          intersects = true;
          result.x = Math.max(
            existingRect.getCenter().x + existingRect.getSize().x / 2 + newNodeRect.getSize().x / 2 + shift,
            result.x,
          );
        }
      }
    }

    return result.toArray();
  }
}
