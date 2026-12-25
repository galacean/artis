import type { AlignType, DistributeType, PageAutoLayoutParam, ViewportFitShiftParam } from '../../core';
import { Box2, Vector2 } from '../../shared';
import type { ArtisServicePorts } from '../types';
const DEFAULT_MIN_SHORT_AXIS_RATIO = 1;
const DEFAULT_VIEWPORT_FIT_SCALE = 1.1;

/** TransformOperations command and runtime behavior, assembled by the Operations facade. @internal */
export class TransformOperations {
  /** Bind the required host capabilities.
   * @param artis Domain-specific operations rely on.
   */
  constructor (private readonly artis: Pick<ArtisServicePorts, 'item' | 'preferences' | 'store' | 'view' | 'htmlCard' | 'command' | 'selection'>) {}

  /**
   * Get the bounding box of an element in the viewport coordinate system.
   * @param id Item ID
   */
  getViewBox (id: string) {
    return this.artis.item.getViewBox(id);
  }

  /**
   * Retrieve the bounding box of the specified or all interactive elements.
   * @param ids A list of target element IDs; default to reading all interactive elements.
   */
  getViewBoxes (ids?: string[]) {
    const ignoredNames = this.artis.preferences.page.ignoredInteractionNames;
    const targetIds = ids ?? this.artis.store.items.filter(artisItem => !ignoredNames.includes(artisItem.name)).map(item => item.id);

    return targetIds
      .map(id => this.artis.item.getViewBox(id))
      .filter(box => !box.isEmpty());
  }

  /**
   * Merge the bounding boxes of specified or all elements.
   * @param ids A list of target element IDs; the default is to include all interactive elements.
   */
  getUnionViewBox (ids?: string[]): Box2 {
    const result = new Box2();
    const boxes = this.getViewBoxes(ids);

    for (const box of boxes) {
      result.union(box);
    }

    return result;
  }

  /**
   * Get the bounding box of an element in the canvas pixel coordinate system.
   * @param id Item ID
   */
  getPixelBox (id: string) {
    return this.artis.item.getPixelBox(id);
  }

  /**
   * Retrieve the bounding box of specified or all interactive elements.
   * @param ids A list of target element IDs; default to reading all interactive elements.
   */
  getPixelBoxes (ids?: string[]) {
    const ignoredNames = this.artis.preferences.page.ignoredInteractionNames;
    const targetIds = ids ?? this.artis.store.items.filter(artisItem => !ignoredNames.includes(artisItem.name)).map(item => item.id);

    return targetIds.map(id => this.artis.item.getPixelBox(id)).filter((box): box is Box2 => box !== undefined);
  }

  /**
   * Merge the bounding boxes of specified or all elements.
   * @param ids A list of target element IDs; the default is to include all interactive elements.
   */
  getUnionPixelBox (ids?: string[]): Box2 {
    const result = new Box2();
    const boxes = this.getPixelBoxes(ids);

    for (const box of boxes) {
      result.union(box);
    }

    return result;
  }

  /**
   * Calculate the suitable focusable pixel bounding box based on the element's pixel bounding box and the current visible area.
   * Pass the result to {@link viewportFit} together with the same viewShiftParam.
   * @param ids Elements participating in focus ID
   * @param viewShiftParam Viewport offset and bounding box scaling parameters
   * @param minShortAxisRatio Minimum threshold for the minimum trigger ratio of the short axis focusing, default 1.
   * @returns Return the original union bounding box when the threshold is reached; otherwise, return the focus pixel bounding box starting from the longest axis edge.
   */
  getFocusPixelBox (
    ids: string[],
    viewShiftParam?: ViewportFitShiftParam,
    minShortAxisRatio = DEFAULT_MIN_SHORT_AXIS_RATIO,
  ): Box2 {
    const contentBox = this.getUnionPixelBox(ids);

    if (contentBox.isEmpty()) {
      return contentBox;
    }

    const contentSize = contentBox.getSize();

    if (
      !Number.isFinite(contentSize.x) || contentSize.x <= 0 ||
      !Number.isFinite(contentSize.y) || contentSize.y <= 0
    ) {
      return contentBox;
    }

    const { left = 0, right = 0, top = 0, bottom = 0, scale } = viewShiftParam ?? {};
    const fitScale = scale !== undefined && Number.isFinite(scale) && scale > 0
      ? scale
      : DEFAULT_VIEWPORT_FIT_SCALE;
    const availableWidth = this.artis.view.size.x - left - right;
    const availableHeight = this.artis.view.size.y - top - bottom;

    if (
      !Number.isFinite(availableWidth) || availableWidth <= 0 ||
      !Number.isFinite(availableHeight) || availableHeight <= 0
    ) {
      return contentBox;
    }

    const effectiveMinShortAxisRatio = Number.isFinite(minShortAxisRatio) && minShortAxisRatio > 0
      ? minShortAxisRatio
      : DEFAULT_MIN_SHORT_AXIS_RATIO;
    const isHorizontal = contentSize.x >= contentSize.y;
    const longAxisZoom = isHorizontal
      ? availableWidth / (contentSize.x * fitScale)
      : availableHeight / (contentSize.y * fitScale);

    const needResize = longAxisZoom < effectiveMinShortAxisRatio;
    const targetZoom = isHorizontal
      ? (needResize ? availableHeight / (contentSize.y * fitScale) : longAxisZoom)
      : (needResize ? availableWidth / (contentSize.x * fitScale) : longAxisZoom);

    const focusBox = contentBox.clone().expandByVector(contentSize.clone().multiply(fitScale * targetZoom - 1).divide(2));
    const focusCenter = contentBox.getCenter();
    const focusSize = contentBox.getSize();

    if (needResize) {
      if (isHorizontal) {
        const scale = focusBox.getSize().x / contentSize.x;

        focusSize.x = availableWidth / scale;
        focusSize.y = contentSize.y;
        focusCenter.x = contentBox.min.x + focusSize.x / 2;
      } else {
        focusSize.x = contentSize.x;
        const scale = focusBox.getSize().y / contentSize.y;

        focusSize.y = availableHeight / scale;
        focusCenter.y = contentBox.min.y + focusSize.y / 2;
      }
    }

    return new Box2().setFromCenterAndSize(focusCenter, focusSize);
  }

  /**
   * Merge the viewport parameters used for subsequent focus on the updated HTML card.
   * @param cardFocusShiftParam To cover the offset, use the bounding box scaling field.
   */
  setCardFocusShiftParam (cardFocusShiftParam: ViewportFitShiftParam): void {
    this.artis.htmlCard.setFocusShiftParam(cardFocusShiftParam);
  }

  /**
   * Adjust the dimensions of the drawing board elements and update their position simultaneously within the same transformation command.
   * @param id Canvas element ID
   * @param size The new width and height pixel values.
   * @param translation Optional new center location
   */
  resizeFrameItem (id: string, size: [number, number], translation?: [number, number]): void {
    const [w, h] = size;

    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      console.warn('[Artis.operations] resizeFrameItem：尺寸须为正有限数，已忽略。', size);

      return;
    }
    const transform: { width: number; height: number; position?: [number, number] } = { width: w, height: h };

    if (translation) {
      transform.position = translation;
    }
    this.artis.command.execute('item.transform', { itemId: id, newTransform: transform });
  }

  /**
   * Switch the specified canvas to the auto-layout mode and execute the layout command.
   * @param frameId Target canvas ID
   */
  applyFrameAutoLayout (frameId: string): void {
    this.artis.command.execute('frame.layoutMode', { frameId, targetMode: 'auto' });
  }

  /**
   * Use optional layout parameters to automatically re-layout the entire page.
   * @param param Page layout parameters; use default values when unspecified.
   */
  autoLayoutPage (param?: PageAutoLayoutParam): void {
    this.artis.command.execute('page.autoLayout', { param: param ?? {} });
  }

  /**
   * Align multiple elements in the specified manner; default to using the current selection.
   * @param type Alignment method
   * @param ids List of available element IDs
   */
  makeItemAlign (type: AlignType, ids?: string[]): void {
    const itemIds = ids ?? this.artis.selection.getSelectedIds();

    this.artis.command.execute('item.align', { alignType: type, itemIds });
  }

  /**
   * Distribute multiple elements in a specified direction at equal intervals; use the current selection by default.
   * @param type Distribution method
   * @param ids List of available element IDs
   */
  makeItemDistribute (type: DistributeType, ids?: string[]): void {
    const itemIds = ids ?? this.artis.selection.getSelectedIds();

    this.artis.command.execute('item.distribute', { distributeType: type, itemIds });
  }

  /**
   * Return the vertices of the bounding box in order.
   * @param box The unfolding bounding box
   */
  getBoxCorners (box: Box2): Vector2[] {
    const { min, max } = box;

    const corners: Vector2[] = [];

    corners.push(new Vector2(max.x, min.y));
    corners.push(new Vector2(max.x, max.y));
    corners.push(new Vector2(min.x, max.y));
    corners.push(new Vector2(min.x, min.y));

    return corners;
  }
}
