import type { VFXItem, Composition} from '../../../shared';
import { Box2, spec, Player, Matrix4, Vector2, Vector3, ShapeComponent, setBoxFromPoints } from '../../../shared';
import { SizeAdaptDirection } from '../../../core';
import { clearPlayerSceneResources } from '../player-resource-runtime';

/** Map the safety zone orientation to the prefix of the scene element name. */
const SafeConstraint = {
  topAdsorption: 'T',
  leftAdsorption: 'L',
  rightAdsorption: 'R',
  bottomAdsorption: 'B',
  centerAdsorption: 'C',
  bottomCenterAdsorption: 'BC',
};

/**
 * @internal
 * Adjust the scene layout and element properties to match the target dimensions.
 */
export class SizeAdapt {
  /**
   * Responsive video player
   */
  private player: Player | undefined;
  /**
   * Container for the size player.
   */
  private container: HTMLCanvasElement;
  /**
   * Set the view size.
   */
  size: spec.vec2 = [0, 0];

  /**
   * Initialize the dimensions for the playback player and the canvas container.
   */
  constructor () {
    this.container = document.createElement('canvas');
    this.player = new Player({
      canvas: this.container,
      manualRender: true,
    });
  }

  /**
   * Adapt the scene based on view size, security zone, or direction, and return the scene.
   * @param scene JSON scenarios (where the JSON is modified in place)
   * @param tick Adaptive reference time
   * @param originSize Original content dimensions
   * @param viewSize Set the target view dimensions.
   * @param safeArea Safe area [top, bottom, left, right], defaulting to 0
   * @param direction Adapt to direction, default to originSize aspect ratio.
   * @returns Adapted scene
   */
  async adjustment (scene: spec.JSONScene, tick: number, originSize: spec.vec2, viewSize: spec.vec2, safeArea?: spec.vec4, direction?: SizeAdaptDirection) {

    // 1. Prepare the player without a UI and the target viewport.
    this.player ??= new Player({
      canvas: this.container,
      manualRender: true,
    });

    safeArea ??= [0, 0, 0, 0];
    direction ??= originSize[0] < originSize[1] ? SizeAdaptDirection.Y : SizeAdaptDirection.X;

    this.size = [...viewSize];
    this.container.width = this.size[0];
    this.container.height = this.size[1];
    clearPlayerSceneResources(this.player);
    this.player.resize();

    // 2. Load an isolated runtime snapshot and freeze at the point of executing the adapter.
    const loadScene = JSON.parse(JSON.stringify(scene)) as unknown as spec.JSONScene;

    await this.player.loadScene(loadScene, {
      reusable: true,
      autoplay: false,
    });

    this.player.gotoAndStop(tick);
    const composition = this.player.getCompositions()[0];

    // 3. Copy the distribution and security zone constraints back to the source JSON.
    if (composition != null) {
      const [viewWidth, viewHeight] = viewSize;
      const originRatio = originSize[0] / originSize[1];
      const viewRatio = viewWidth / viewHeight;

      if (originRatio > viewRatio) {
        this.keepDistribute(scene, composition, viewRatio / originRatio, viewSize);
      }

      const [safeTop, safeBottom, safeLeft, safeRight] = safeArea;
      const width = viewWidth - safeLeft - safeRight;
      const height = viewHeight - safeTop - safeBottom;

      const translation: spec.vec2 = [(safeLeft - safeRight) / 2, (safeTop - safeBottom) / 2];
      const originViewBox = new Box2().setFromCenterAndSize(new Vector2(viewWidth, viewHeight).divide(2), new Vector2(viewWidth, viewHeight));
      const resultViewBox = new Box2().setFromCenterAndSize(new Vector2(viewWidth, viewHeight).divide(2).add(new Vector2(...translation)), new Vector2(width, height));

      // Adaptive rule for vertical adsorption
      this.keepAdsorption('topAdsorption', scene, composition, translation, originViewBox, resultViewBox, direction);
      this.keepAdsorption('bottomAdsorption', scene, composition, translation, originViewBox, resultViewBox, direction);
      // Adaptive rule for lateral adsorption
      this.keepAdsorption('leftAdsorption', scene, composition, translation, originViewBox, resultViewBox, direction);
      this.keepAdsorption('rightAdsorption', scene, composition, translation, originViewBox, resultViewBox, direction);

      // Centroid Adaptive Rule
      this.keepAdsorption('centerAdsorption', scene, composition, translation, originViewBox, resultViewBox, direction);
      this.keepDoubleAdsorption('bottomCenterAdsorption', scene, composition, translation, originViewBox, resultViewBox, direction);
    }

    return scene;
  }

  /**
   * Keep the vertical layout distance between elements above, center, and below when the aspect ratio changes.
   * @param scene JSON scenarios (where the JSON is modified in place)
   * @param composition "Play the player"
   * @param ratio View aspect ratio to original dimensions ratio
   * @param viewSize View dimensions
   */
  keepDistribute (scene: spec.JSONScene, composition: Composition, ratio: number, viewSize: spec.vec2) {
    /**
     * Convert pixel displacement to world displacement at the current depth.
     * @param item The element to be moved.
     * @param x Horizontal pixel shift.
     * @param y Vertical pixel offset.
     */
    const translateByPixel = (item: VFXItem, x: number, y: number) => {
      const { z } = item.transform.getWorldPosition();
      const { x: rx, y: ry } = composition.camera.getInverseVPRatio(z);

      item.transform.translate(2 * x * rx / viewSize[0], -2 * y * ry / viewSize[1], 0);
    };

    /**
     * Project world coordinates to image pixel coordinates.
     * @param point World coordinate point.
     */
    const projectPoint = (point: Vector3): Vector2 => {
      const vpMatrix = new Matrix4().copyFrom(composition.camera.getViewProjectionMatrix());

      const viewPoint = new Vector2()
        .copyFrom(point.applyProjectionMatrix(vpMatrix).toVector2())
        .add(new Vector2(1, -1))
        .multiply(new Vector2(viewSize[0] / 2, -viewSize[1] / 2));

      return viewPoint;
    };

    // Rebuild the original vertical distance before applying the new aspect ratio.
    (['topAdsorption', 'centerAdsorption', 'bottomAdsorption'] as const).forEach(type => {
      const targetItems = composition.items.filter(item => item.name.split('-')[0]?.toLocaleUpperCase() === SafeConstraint[type] && (item.parentId == null || item.parentId === ''));

      targetItems.forEach(item => {
        const childrenItems = composition.items.filter(i => i.parentId === item.getInstanceId());
        const checkBoxItem = childrenItems.find(item => item.name === 'check-area');
        const startCheckBox = checkBoxItem
          ? this.getViewBoxByHeadlessPlayerItem(checkBoxItem, [], projectPoint)
          : this.getViewBoxByHeadlessPlayerItem(item, childrenItems, projectPoint);

        const startPosition = item.transform.position.clone();
        const itemCenter = startCheckBox.getCenter();
        const viewCenter = new Vector2(...viewSize.map(n => n / 2));

        const currentDistance = itemCenter.y - viewCenter.y;
        const resultDistance = currentDistance / ratio;
        const shift = resultDistance - currentDistance;

        translateByPixel(item, 0, shift);
        item.transform.updateLocalMatrix();

        const resultPosition = item.transform.position.clone();
        const translationShift = resultPosition.subtract(startPosition).toArray();

        this.transformSceneItem(scene, item.getInstanceId(), 'position', translationShift);
      });
    });
  }

  /**
   * Adaptive single-sided/center suction: Follows the bleeding area's displacement and scales while overlaying safety zone, ratio, and plate constraints.
   * @param type Type of adsorption
   * @param scene JSON scenarios (where the JSON is modified in place)
   * @param composition "Play the player"
   * @param translation Safety zone relocation
   * @param originViewBox Original view bounds
   * @param resultViewBox Target view bounds
   * @param adsorptionDirection Adaptive main direction
   */
  keepAdsorption (
    type: 'centerAdsorption' | 'topAdsorption' | 'bottomAdsorption' | 'leftAdsorption' | 'rightAdsorption',
    scene: spec.JSONScene,
    composition: Composition,
    translation: spec.vec2,
    originViewBox: Box2,
    resultViewBox: Box2,
    adsorptionDirection: SizeAdaptDirection,
  ) {
    const { x: originWidth, y: originHeight } = originViewBox.getSize();
    /**
     * Convert pixel displacement to world displacement at the current depth.
     * @param item The element to be moved.
     * @param x Horizontal pixel shift.
     * @param y Vertical pixel offset.
     */
    const translateByPixel = (item: VFXItem, x: number, y: number) => {
      const { z } = item.transform.getWorldPosition();
      const { x: rx, y: ry } = composition.camera.getInverseVPRatio(z);

      item.transform.translate(2 * x * rx / originWidth, -2 * y * ry / originHeight, 0);
    };

    /**
     * Project world coordinates to the original image pixel coordinates.
     * @param point World coordinate point.
     */
    const projectPoint = (point: Vector3): Vector2 => {
      const vpMatrix = new Matrix4().copyFrom(composition.camera.getViewProjectionMatrix());

      const viewPoint = new Vector2()
        .copyFrom(point.applyProjectionMatrix(vpMatrix).toVector2())
        .add(new Vector2(1, -1))
        .multiply(new Vector2(originWidth / 2, -originHeight / 2));

      return viewPoint;
    };

    const keyWord = SafeConstraint[type];
    const targetItems = composition.items.filter(item => item.name.split('-')[0]?.toLocaleUpperCase() === keyWord && (item.parentId == null || item.parentId === ''));

    targetItems.forEach(item => {
      const childrenItems = composition.items.filter(i => i.parentId === item.getInstanceId());
      const checkBoxItem = childrenItems.find(item => item.name === 'check-area');
      const startPosition = item.transform.position.clone();
      const direction = ['leftAdsorption', 'rightAdsorption'].includes(type) ? 'x' : 'y';
      const directionScale = ['leftAdsorption', 'topAdsorption'].includes(type) ? 1 : -1;
      const constraint = ['leftAdsorption', 'topAdsorption'].includes(type) ? 'min' : 'max';
      const ratioConstraint = ['leftAdsorption', 'topAdsorption'].includes(type) ? 'max' : 'min';
      const ratioConstraintEnabled = item.name.split('-').length === 3;
      const ratioConstraintValue = Number(item.name.split('-')[1]);
      const ratioShift = new Vector2();

      const scaleShift: spec.vec2 = [1, 1];

      // 1. Follow the bleeding area and scale to adapt to the cross-axis.
      const startCheckBox = checkBoxItem
        ? this.getViewBoxByHeadlessPlayerItem(checkBoxItem, [], projectPoint)
        : this.getViewBoxByHeadlessPlayerItem(item, childrenItems, projectPoint);

      translateByPixel(item, ...translation);
      const scaleDirection = adsorptionDirection === SizeAdaptDirection.Y ? SizeAdaptDirection.X : SizeAdaptDirection.Y;

      if (startCheckBox.getSize()[scaleDirection] > resultViewBox.getSize()[scaleDirection]) {
        scaleShift[0] = resultViewBox.getSize()[scaleDirection] / startCheckBox.getSize()[scaleDirection];
        scaleShift[1] = resultViewBox.getSize()[scaleDirection] / startCheckBox.getSize()[scaleDirection];

        item.scale(...scaleShift, 1);
      }
      item.transform.updateLocalMatrix();

      // 2. Limit the transformed elements to the safe zone boundaries.
      const afterBaseCheckBox = checkBoxItem
        ? this.getViewBoxByHeadlessPlayerItem(checkBoxItem, [], projectPoint)
        : this.getViewBoxByHeadlessPlayerItem(item, childrenItems, projectPoint);

      const constraintOffset = new Vector2();

      if (!resultViewBox.containsBox(afterBaseCheckBox)) {
        const { min: afterBaseCheckBoxMin, max: afterBaseCheckBoxMax } = afterBaseCheckBox;
        const { min: resultViewBoxMin, max: resultViewBoxMax } = resultViewBox;

        constraintOffset.x += afterBaseCheckBoxMin.x < resultViewBoxMin.x ? resultViewBoxMin.x - afterBaseCheckBoxMin.x : 0;
        constraintOffset.x += afterBaseCheckBoxMax.x > resultViewBoxMax.x ? resultViewBoxMax.x - afterBaseCheckBoxMax.x : 0;

        constraintOffset.y += afterBaseCheckBoxMin.y < resultViewBoxMin.y ? resultViewBoxMin.y - afterBaseCheckBoxMin.y : 0;
        constraintOffset.y += afterBaseCheckBoxMax.y > resultViewBoxMax.y ? resultViewBoxMax.y - afterBaseCheckBoxMax.y : 0;

        translateByPixel(item, ...constraintOffset.toArray());
        item.transform.updateLocalMatrix();
      }

      // 3. Apply optional elements with view port constraints.
      const afterContainCheckBox = checkBoxItem
        ? this.getViewBoxByHeadlessPlayerItem(checkBoxItem, [], projectPoint)
        : this.getViewBoxByHeadlessPlayerItem(item, childrenItems, projectPoint);

      if (!Number.isNaN(ratioConstraintValue) && ratioConstraintEnabled) {
        if (type !== 'centerAdsorption') {
          const scaleConstraintDistance = Math.abs(afterContainCheckBox[ratioConstraint][direction] - resultViewBox[constraint][direction]);
          const scaleDistance = resultViewBox.getSize()[direction] * ratioConstraintValue;

          if (scaleConstraintDistance > scaleDistance) {
            ratioShift[direction] = (scaleDistance - scaleConstraintDistance) * directionScale;

            translateByPixel(item, ...ratioShift.toArray());
            item.transform.updateLocalMatrix();
          }
        } else {
          const size = afterContainCheckBox.getSize()[adsorptionDirection];
          const viewSize = resultViewBox.getSize()[adsorptionDirection];

          if (size / viewSize > ratioConstraintValue) {
            const ratioResultSize = viewSize * ratioConstraintValue;
            const ratioScaleShift = ratioResultSize / size;

            item.scale(ratioScaleShift, ratioScaleShift, 1);
            scaleShift[0] *= ratioScaleShift;
            scaleShift[1] *= ratioScaleShift;
          }
        }
      }

      // 4. Elements that are covered by the topmost obscuring region will be obscured by a horizontal or vertical translation.
      const currentCheckBox = checkBoxItem
        ? this.getViewBoxByHeadlessPlayerItem(checkBoxItem, [], projectPoint)
        : this.getViewBoxByHeadlessPlayerItem(item, childrenItems, projectPoint);
      const topItems = composition.items.filter(item => item.name.split('-')[0]?.toLocaleUpperCase() === 'T' && (item.parentId == null || item.parentId === ''));
      const topBox = new Box2();

      topItems.forEach(topItem => {
        const topChildrenItems = composition.items.filter(i => i.parentId === topItem.getInstanceId());
        const topCheckBoxItem = topChildrenItems.find(item => item.name === 'check-area');

        const topCheckBox = topCheckBoxItem
          ? this.getViewBoxByHeadlessPlayerItem(topCheckBoxItem, [], projectPoint)
          : this.getViewBoxByHeadlessPlayerItem(topItem, topChildrenItems, projectPoint);

        topBox.union(topCheckBox);
      });

      if (!topBox.isEmpty() && topBox.max.y > currentCheckBox.min.y) {
        if (type === 'centerAdsorption') {
          const centerShift = topBox.max.y - currentCheckBox.min.y;

          translateByPixel(item, 0, centerShift);
          item.transform.updateLocalMatrix();
        } else if (['leftAdsorption', 'rightAdsorption'].includes(type)) {
          const sideBoxY = currentCheckBox.getSize().y;
          const noPlateY = resultViewBox.getSize().y - (topBox.max.y - resultViewBox.min.y);
          let sideShift = topBox.max.y - currentCheckBox.min.y;

          if (sideBoxY > noPlateY) {
            const sideScale = noPlateY / sideBoxY;

            scaleShift[0] *= sideScale;
            scaleShift[1] *= sideScale;

            item.scale(sideScale, sideScale, 1);
            item.transform.updateLocalMatrix();
            sideShift -= (sideBoxY - noPlateY) / 2;
          }
          translateByPixel(item, 0, sideShift);
          item.transform.updateLocalMatrix();
        }
      }

      // 5. Write the accumulated position and zoom increment to the JSON scene.
      const resultPosition = item.transform.position.clone();
      const translationShift = resultPosition.subtract(startPosition).toArray();

      this.transformSceneItem(scene, item.getInstanceId(), 'position', translationShift);
      this.transformSceneItem(scene, item.getInstanceId(), 'scale', scaleShift);
    });
  }

  /**
   * Adaptive zooming and forcing elements within the target container (with aspect ratio constraint): Zoom and force elements within the target container, maintaining aspect ratio.
   * @param type Type of adsorption
   * @param scene JSON scenarios (where the JSON is modified in place)
   * @param composition "Play the player"
   * @param translation Safety zone relocation
   * @param originViewBox Original view bounds
   * @param resultViewBox Target view bounds
   * @param adsorptionDirection Adaptive main direction
   */
  keepDoubleAdsorption (
    type: 'bottomCenterAdsorption',
    scene: spec.JSONScene,
    composition: Composition,
    translation: spec.vec2,
    originViewBox: Box2,
    resultViewBox: Box2,
    adsorptionDirection: SizeAdaptDirection,
  ) {
    const { x: originWidth, y: originHeight } = originViewBox.getSize();
    /**
     * Convert pixel displacement to world displacement at the current depth.
     * @param item The element to be moved.
     * @param x Horizontal pixel shift.
     * @param y Vertical pixel offset.
     */
    const translateByPixel = (item: VFXItem, x: number, y: number) => {
      const { z } = item.transform.getWorldPosition();
      const { x: rx, y: ry } = composition.camera.getInverseVPRatio(z);

      item.transform.translate(2 * x * rx / originWidth, -2 * y * ry / originHeight, 0);
    };

    /**
     * Project world coordinates to the original image pixel coordinates.
     * @param point World coordinate point.
     */
    const projectPoint = (point: Vector3): Vector2 => {
      const vpMatrix = new Matrix4().copyFrom(composition.camera.getViewProjectionMatrix());

      const viewPoint = new Vector2()
        .copyFrom(point.applyProjectionMatrix(vpMatrix).toVector2())
        .add(new Vector2(1, -1))
        .multiply(new Vector2(originWidth / 2, -originHeight / 2));

      return viewPoint;
    };

    const keyWord = SafeConstraint[type];
    const targetItems = composition.items.filter(item => item.name.split('-')[0]?.toLocaleUpperCase() === keyWord && (item.parentId == null || item.parentId === ''));

    targetItems.forEach(item => {
      const childrenItems = composition.items.filter(i => i.parentId === item.getInstanceId());
      const checkBoxItem = childrenItems.find(item => item.name === 'check-area');
      const startPosition = item.transform.position.clone();

      const ratioConstraintEnabled = item.name.split('-').length === 3;
      const ratioConstraintValue = Number(item.name.split('-')[1]);

      const scaleShift: spec.vec2 = [1, 1];

      // 1. Follow the safety zone and adapt to cross axes.
      const startCheckBox = checkBoxItem
        ? this.getViewBoxByHeadlessPlayerItem(checkBoxItem, [], projectPoint)
        : this.getViewBoxByHeadlessPlayerItem(item, childrenItems, projectPoint);

      translateByPixel(item, ...translation);

      const scaleDirection = adsorptionDirection === SizeAdaptDirection.Y ? SizeAdaptDirection.X : SizeAdaptDirection.Y;

      if (startCheckBox.getSize()[scaleDirection] > resultViewBox.getSize()[scaleDirection]) {
        scaleShift[0] = resultViewBox.getSize()[scaleDirection] / startCheckBox.getSize()[scaleDirection];
        scaleShift[1] = resultViewBox.getSize()[scaleDirection] / startCheckBox.getSize()[scaleDirection];

        item.scale(...scaleShift, 1);
      }
      item.transform.updateLocalMatrix();

      // 2. Apply optional elements with view port constraints.
      const checkBox = checkBoxItem
        ? this.getViewBoxByHeadlessPlayerItem(checkBoxItem, [], projectPoint)
        : this.getViewBoxByHeadlessPlayerItem(item, childrenItems, projectPoint);

      if (!Number.isNaN(ratioConstraintValue) && ratioConstraintEnabled) {
        const size = checkBox.getSize()[scaleDirection];
        const viewSize = resultViewBox.getSize()[scaleDirection];

        if (size / viewSize > ratioConstraintValue) {
          const ratioResultSize = viewSize * ratioConstraintValue;
          const ratioScaleShift = ratioResultSize / size;

          item.scale(ratioScaleShift, ratioScaleShift, 1);
          scaleShift[0] *= ratioScaleShift;
          scaleShift[1] *= ratioScaleShift;
        }
      }

      // 3. Force the result boundary to be within the target viewport.
      const ratioCheckBox = checkBoxItem
        ? this.getViewBoxByHeadlessPlayerItem(checkBoxItem, [], projectPoint)
        : this.getViewBoxByHeadlessPlayerItem(item, childrenItems, projectPoint);

      const constraintOffset = new Vector2();

      if (!resultViewBox.containsBox(ratioCheckBox)) {
        const { min: checkBoxMin, max: checkBoxMax } = ratioCheckBox;
        const { min: viewBoxMin, max: viewBoxMax } = resultViewBox;

        constraintOffset.x += checkBoxMin.x < viewBoxMin.x ? viewBoxMin.x - checkBoxMin.x : 0;
        constraintOffset.x += checkBoxMax.x > viewBoxMax.x ? viewBoxMax.x - checkBoxMax.x : 0;

        constraintOffset.y += checkBoxMin.y < viewBoxMin.y ? viewBoxMin.y - checkBoxMin.y : 0;
        constraintOffset.y += checkBoxMax.y > viewBoxMax.y ? viewBoxMax.y - checkBoxMax.y : 0;

        translateByPixel(item, ...constraintOffset.toArray());
        item.transform.updateLocalMatrix();
      }

      // 4. Write the accumulated position and zoom increment to the JSON scene.
      const resultPosition = item.transform.position.clone();
      const translationShift = resultPosition.subtract(startPosition).toArray();

      this.transformSceneItem(scene, item.getInstanceId(), 'position', translationShift);
      this.transformSceneItem(scene, item.getInstanceId(), 'scale', scaleShift);
    });
  }

  /**
   * Calculate the bounding box of the headless player and its child items.
   * @param targetItem The target item.
   * @param childrenItem Direct child list
   * @param projectPoint Projection function from world coordinates to view coordinates.
   * @returns Bounding box (empty box when no content)
   */
  getViewBoxByHeadlessPlayerItem (targetItem: VFXItem, childrenItem: VFXItem[], projectPoint: (point: Vector3) => Vector2) {
    const box = new Box2();

    const { transform, composition } = targetItem;

    switch (targetItem.type) {
      case spec.ItemType.sprite:
      case spec.ItemType.plugin:
      case spec.ItemType.video:
      case spec.ItemType.richtext:
      case spec.ItemType.text:
      case spec.ItemType.shape: {
        transform.setValid(true);
        transform.updateLocalMatrix();
        const { size } = transform;

        const compositionMatrix = new Matrix4().copyFrom(composition?.sceneRoot.transform.getWorldMatrix() ?? new Matrix4()).invert();
        const itemWorldMatrix = compositionMatrix.multiply(transform.getWorldMatrix());

        // The dimensions of the native path and the pen path are based on geometry; `transform.size` maintains the unit value.
        const geometryBounds = targetItem.type === spec.ItemType.shape
          ? targetItem.getComponent(ShapeComponent)?.getBoundingBox() : undefined;

        if (geometryBounds === undefined || !geometryBounds.isEmpty()) {
          const min = geometryBounds?.min ?? new Vector3(-size.x / 2, -size.y / 2, 0);
          const max = geometryBounds?.max ?? new Vector3(size.x / 2, size.y / 2, 0);
          const corners = [
            new Vector3(max.x, max.y, 0), new Vector3(max.x, min.y, 0),
            new Vector3(min.x, min.y, 0), new Vector3(min.x, max.y, 0),
          ];

          setBoxFromPoints(box, corners.map(corner => projectPoint(corner.applyMatrix(itemWorldMatrix)).multiply(100).round().divide(100)));
        }

        const childBoxes = childrenItem?.map(item => {
          const childItems = composition?.items.filter(i => i.parentId === item.getInstanceId()) ?? [];
          const childBox = this.getViewBoxByHeadlessPlayerItem(item, childItems, projectPoint);

          return childBox;
        });

        if (childBoxes != null) {
          childBoxes.map(b => box.union(b));
        }

        break;
      }
      case spec.ItemType.null: {
        const childBoxes = childrenItem?.map(item => {
          const childItems = composition?.items.filter(i => i.parentId === item.getInstanceId()) ?? [];
          const childBox = this.getViewBoxByHeadlessPlayerItem(item, childItems, projectPoint);

          return childBox;
        });

        if (childBoxes != null) {
          childBoxes.map(b => box.union(b));
        }

        break;
      }
      default: {
        break;
      }
    }

    return box;
  }

  /**
   * Write the incremental transformation back to the corresponding `transform` field in the scene.
   * @param scene JSON scenario
   * @param itemId The target item ID.
   * @param propertyName The attribute names are position/rotation/scale.
   * @param propertyValue Increment value
   */
  transformSceneItem (scene: spec.JSONScene, itemId: string, propertyName: string, propertyValue: number[]) {
    const item = scene.items.find(i => i.id === itemId);

    switch (propertyName) {
      case 'position': {
        const value = (propertyValue as unknown as spec.vec3);

        if (Array.isArray(propertyValue) && value.length === 3) {
          if (item?.transform) {
            item.transform.position.x += value[0];
            item.transform.position.y += value[1];
            item.transform.position.z += value[2];
          }
        }

        break;
      }
      case 'rotation': {
        if (Array.isArray(propertyValue) && propertyValue.length === 3) {
          const value = (propertyValue as unknown as spec.vec3);

          if (item?.transform) {
            item.transform.eulerHint.x += value[0];
            item.transform.eulerHint.y += value[1];
            item.transform.eulerHint.z += value[2];
          }
        }

        break;
      }
      case 'scale': {
        if (Array.isArray(propertyValue) && propertyValue.length === 2) {
          if (item?.transform) {
            item.transform.scale.x *= propertyValue[0];
            item.transform.scale.y *= propertyValue[1];
          }
        }

        break;
      }
    }
  }

  /**
   * Release dimensions for the playback resource.
   */
  dispose () {
    this.player?.dispose();
  }
}
