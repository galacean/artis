import { Box2, Vector2 } from '../../../shared';
import type { LayoutInfo } from '../../../shared';
import { GlobalLayoutMode, globalAutoLayout } from '../../../utils/layout-utils';
import type { LayoutElement } from '../../../utils/layout-utils';
import type { CommandMutationSink } from '../../command/types';
import type { PageAutoLayoutParam, ViewportFitShiftParam } from '../../types';
import type { ItemLayoutServiceHost } from './types';
/** Record mutation for coordinating page layout, board members, and layout changes. @internal */
export class ItemLayoutService {

  /** Inject the required models and runtime capabilities.
   * @param host Host port
   */
  constructor (private readonly host: ItemLayoutServiceHost) {}
  /**
   * Apply global auto layout to top-level page items using layout-utils.globalAutoLayout.
   *
   * @param param Arrange mode, target element ID, gap, focus switch, and focus padding after four sides.
   */
  autoLayoutPage (param: PageAutoLayoutParam = {}): void {
    const { mode = GlobalLayoutMode.ADAPTIVE, ids, parentId, focus = true, gap = 10, padding } = param;

    const isPartialLayout = ids != null && ids.length > 0;

    // 1. Determine the top-level element or the direct child of a specified container that participates in layout.
    const targetItems = this.host.store.items.filter(item => {
      if (parentId !== undefined) {
        if (item.parentId !== parentId) {
          return false;
        }
      } else if (item.parentId != null && item.parentId !== '') {
        return false;
      }

      return isPartialLayout ? (ids?.includes(item.id) ?? false) : true;
    });

    if (!targetItems.length) {
      return;
    }

    // 2. Build layout element data (bounding box in pixel coordinates)
    const layoutElements: LayoutElement[] = targetItems.map(item => ({
      id: item.id,
      box: this.host.getPixelBox(item.id),
    }));

    // 3. Execute the global adaptive layout algorithm.
    const layoutResult = globalAutoLayout(layoutElements, { mode, gap });

    // 4. The layout within the container should remain centered within the container's content, and the viewport center should be used for the full page layout.
    //    The `position` of the `Group` is derived from the containing box of its direct children, but using viewport anchors will cause the `Group` to be moved along with its children.
    const anchor = parentId !== undefined
      ? this.getContainerLayoutAnchor(layoutElements, layoutResult.boundingBox)
      : isPartialLayout
        ? this.getPartialLayoutAnchor(layoutElements, layoutResult.boundingBox)
        : this.getGlobalLayoutAnchor(layoutResult.boundingBox, padding);

    // 5. Apply the result of the arrangement (moveItem is incremental, need to convert delta).
    for (const moveInfo of layoutResult.items) {
      const artisItem = this.host.getArtisItem(moveInfo.id);

      if (!artisItem) {
        continue;
      }
      const targetPosition: [number, number] = [
        moveInfo.position[0] + anchor.x,
        moveInfo.position[1] + anchor.y,
      ];
      const currentPosition = artisItem.property.position;
      const delta: [number, number] = [
        targetPosition[0] - currentPosition[0],
        targetPosition[1] - currentPosition[1],
      ];

      this.host.moveItem(moveInfo.id, delta);
    }

    // 6. Focus on making the content display within the container after reflow.
    if (focus) {
      this.host.viewService.reset();
      this.host.viewService.fitToBox(layoutResult.boundingBox.translate(anchor), padding);
    }
  }

  /**
   * Calculate the offset of the anchor points for the selected elements, keeping the origin of the enclosing box unchanged.
   * @param layoutElements List of elements participating in the layout.
   * @param layoutBoundingBox Output bounding box from the arrangement algorithm.
   * @returns Offset for anchor position
   */
  getPartialLayoutAnchor (
    layoutElements: LayoutElement[],
    layoutBoundingBox: Box2,
  ): Vector2 {
    const originalBoundingBox = new Box2();

    for (const element of layoutElements) {
      originalBoundingBox.union(element.box);
    }

    return new Vector2(
      originalBoundingBox.min.x - layoutBoundingBox.min.x,
      originalBoundingBox.min.y - layoutBoundingBox.min.y,
    );
  }

  /**
   * Calculate the offset of the anchor point for the layout of direct child elements: keep the center point of the content participating in the layout unchanged.
   *
   * The runtime nodes of the Group will synchronize their position with the bounding box of their child elements. After reflow, the content dimensions are adjusted.
   * When the position changes, the left-top corner will move, causing the Group to be moved; the center anchor point can be adjusted.
   * Ensure arrangement changes only child-relative positions, leaving the container's canvas position unchanged.
   * @param layoutElements Elements participating in layout and their original containing blocks.
   * @param layoutBoundingBox Arrange the overall bounding box of the result.
   */
  getContainerLayoutAnchor (
    layoutElements: LayoutElement[],
    layoutBoundingBox: Box2,
  ): Vector2 {
    const originalBoundingBox = new Box2();

    for (const element of layoutElements) {
      originalBoundingBox.union(element.box);
    }
    const originalCenter = originalBoundingBox.getCenter();
    const layoutCenter = layoutBoundingBox.getCenter();

    return new Vector2(
      originalCenter.x - layoutCenter.x,
      originalCenter.y - layoutCenter.y,
    );
  }

  /**
   * Calculate the anchor offset for the full layout: center the viewport as the anchor point.
   * @param layoutBoundingBox Output bounding box from the arrangement algorithm.
   * @param shift Viewport's padding around the four sides
   * @returns Offset for anchor position
   */
  getGlobalLayoutAnchor (layoutBoundingBox: Box2, shift?: ViewportFitShiftParam): Vector2 {
    const {
      top = 0,
      bottom = 0,
      left = 0,
      right = 0,
    } = shift ?? {};

    const viewCenter = new Vector2(
      this.host.interactionService.viewportParam.width / 2 + (left - right) / 2,
      this.host.interactionService.viewportParam.height / 2 + (top - bottom) / 2,
    );
    const boundCenter = layoutBoundingBox.getCenter();

    return new Vector2(
      viewCenter.x - boundCenter.x,
      viewCenter.y - boundCenter.y,
    );
  }

  /**
   * Modify the layout mode of the drawing board.
   * @param id board ID
   * @param layoutMode The layout mode is either 'auto' or 'free'.
   */
  updateFrameLayoutMode (id: string, layoutMode: 'auto' | 'free'): void {
    const snapshots = this.host.snapshotItemMutations();

    this.host.frameService.updateFrameLayoutMode(id, layoutMode);
    this.host.recordItemMutationDiff(snapshots);
  }

  /**
   * Calculate complete layoutInfos after a single item's row/column change without modifying any data.
   *
   * @param frameId board ID
   * @param draggedItemId The ID of the element being dragged.
   * @param fromRow Starting row
   * @param fromColumn Start column
   * @param toRow Target line
   * @param toColumn "Target column"
   * @returns Return `undefined` if there is no `layoutInfos` for a `Frame` or if an element is dragged.
   */
  computeLayoutInfosAfterReorder (
    frameId: string,
    draggedItemId: string,
    fromRow: number,
    fromColumn: number,
    toRow: number,
    toColumn: number,
  ): Record<string, LayoutInfo> | undefined {
    return this.host.frameService.computeLayoutInfosAfterReorder(frameId, draggedItemId, fromRow, fromColumn, toRow, toColumn);
  }

  /**
   * Adjust the order of elements within the Frame and re-layout them automatically.
   * @param frameId board ID
   * @param draggedItemId The ID of the element being dragged.
   * @param fromRow Starting row
   * @param fromColumn Start column
   * @param toRow Target line
   * @param toColumn "Target column"
   */
  adjustFrameLayoutOrder (
    frameId: string,
    draggedItemId: string,
    fromRow: number,
    fromColumn: number,
    toRow: number,
    toColumn: number,
  ): void {
    const snapshots = this.host.snapshotItemMutations();

    this.host.frameService.adjustFrameLayoutOrder(frameId, draggedItemId, fromRow, fromColumn, toRow, toColumn);
    this.host.recordItemMutationDiff(snapshots);
  }

  /**
   * Modify the elements of the drawing board.
   * @param id board ID
   * @param children List of child element IDs
   */
  updateFrameChildren (id: string, children: string[]): void {
    const snapshots = this.host.snapshotItemMutations();

    this.host.frameService.updateFrameChildren(id, children);
    this.host.recordItemMutationDiff(snapshots);
  }

  // Frame child element
  /**
   * Move elements into the Frame.
   * @param itemIds List of element IDs to be moved.
   * @param frameId Target Frame ID
   * @param sink Explicit command mutation export
   */
  moveItemsToFrame (
    itemIds: string[],
    frameId: string,
    sink?: CommandMutationSink,
  ): void {
    const snapshots = this.host.snapshotItemMutations();

    this.host.frameService.moveItemsToFrame(itemIds, frameId);
    this.host.recordItemMutationDiff(snapshots, sink);
  }

  /**
   * Move the top-level element out of the Frame while preserving world transformations.
   * @param itemIds List of IDs to be removed.
   */
  moveItemsOutOfFrame (itemIds: string[]): void {
    const snapshots = this.host.snapshotItemMutations();

    this.host.frameService.moveItemsOutOfFrame(itemIds);
    this.host.recordItemMutationDiff(snapshots);
  }

  /**
   * Apply Auto Layout to child elements within the Frame (using Shelf algorithm, which reuses layout-utils.autoLayout).
   * @param frameId board ID
   */
  applyFrameAutoLayout (frameId: string): void {
    const snapshots = this.host.snapshotItemMutations();

    this.host.frameService.applyFrameAutoLayout(frameId);
    this.host.recordItemMutationDiff(snapshots);
  }

  /**
   * Resize an artboard item in Player + ArtisItem only, without changing JSON.
   *
   * @param id "Frame element ID"
   * @param size The target size is [width, height] (pixels).
   */
  updateFrameItemSize (id: string, size: [number, number]): void {
    const snapshots = this.host.snapshotItemMutations([id]);

    this.host.frameService.updateFrameItemSize(id, size);
    this.host.recordItemMutationDiff(snapshots);
  }

  /**
   * Refresh Frame children by reverse-synchronizing Player parent/child relations into Frame.property.children.
   * @param frameId board ID
   */
  refreshFrameChildren (frameId: string): void {
    const snapshots = this.host.snapshotItemMutations();

    this.host.frameService.refreshFrameChildren(frameId);
    this.host.recordItemMutationDiff(snapshots);
  }
}
