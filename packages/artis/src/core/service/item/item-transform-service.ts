import { applyGeometry, isGeometryItem, geometryFitScale, scalePenPath, hasGeometryKey, GEOMETRY_KEYS, isPenItem, isTextItem, isGroupItem } from '../../item';
import { deepClone, isEqual } from '../../../utils/common-utils';
import { getPixelBoxBySchema } from '../../predict';
import {
  Box2,
  Euler,
  Matrix4,
  Vector2,
  Vector3,
  EulerOrder,
  Quaternion,
  TextComponent,
  getItemViewBox,
} from '../../../shared';
import type { spec } from '../../../shared';
import type { ItemTransformPatch, ItemTextResizeSnapshot, ItemTransformServiceOptions } from './types';

/**
 * @internal
 * Transform pixels to the Player and provide Item bounding box queries.
 */
export class ItemTransformService {
  private readonly options: ItemTransformServiceOptions;

  /**
   * Create a transformation collaborator.
   * @param options Run-time dependencies
   */
  constructor (options: ItemTransformServiceOptions) {
    this.options = options;
  }

  /**
   * Translate the elements by increments in pixels.
   * @param id Item ID
   * @param deltaPixel Pixel shift increment
   */
  moveItem (id: string, deltaPixel: [number, number]): void {
    const playerItem = this.options.findPlayerItemById(id);

    if (!playerItem) {
      return;
    }
    // Use the pure camera matrix for inverse projection: remove the `contain-fit` compensation and do not multiply by the user `zoom`.
    const baselineDelta = new Vector2(...deltaPixel).divide(this.options.interactionService.viewportParam.contentRatio);
    const worldDelta = this.options.interactionService.getWorldSizeByViewSize(baselineDelta, true, playerItem.getInstanceId());
    const parentMatrix = new Matrix4().copyFrom(playerItem.transform.getParentMatrix() ?? new Matrix4());

    parentMatrix.setPosition(new Vector3());
    const localDelta = worldDelta.applyMatrix(parentMatrix.invert());

    playerItem.translate(...localDelta.toArray());
    playerItem.transform.updateLocalMatrix();
    this.options.animationRefresher.refreshByItem(this.options.renderer.player, playerItem);
    this.options.syncItemTransform(id);
  }

  /**
   * Apply partial transformations in the pixel-coordinate system.
   * @param id Item ID
   * @param transform Incremental transformation
   * @returns Fields that have actually changed.
   */
  updateItemTransform (id: string, transform: ItemTransformPatch): string[] {
    const artisItem = this.options.store.items.find(item => item.id === id);
    const playerItem = this.options.findPlayerItemById(id);

    if (!artisItem || !playerItem) {
      return [];
    }

    const unit = isGeometryItem(artisItem) ? this.options.interactionService.getWorldSizeByPixelSize(new Vector2(1, 1)).x : 1;

    // Cache the geometric adaptation ratio before the modification, to compare the new and old dimensions in subsequent projections.
    if (isGeometryItem(artisItem)) { geometryFitScale(artisItem, playerItem, unit); }
    const oldWidth = artisItem.property.width;
    const oldHeight = artisItem.property.height;
    const changedPropertyKeys: string[] = [];

    if (transform.position !== undefined && (
      transform.position[0] !== artisItem.property.position[0]
      || transform.position[1] !== artisItem.property.position[1]
    )) {
      changedPropertyKeys.push('position');
    }
    if (transform.rotation !== undefined && transform.rotation !== artisItem.property.rotation[2]) {
      changedPropertyKeys.push('rotation');
    }
    if (transform.scale !== undefined && (
      transform.scale[0] !== artisItem.property.scale[0]
      || transform.scale[1] !== artisItem.property.scale[1]
    )) {
      changedPropertyKeys.push('scale');
    }
    if (transform.width !== undefined && transform.width !== artisItem.property.width) {
      changedPropertyKeys.push('width');
    }
    if (transform.height !== undefined && transform.height !== artisItem.property.height) {
      changedPropertyKeys.push('height');
    }
    const geometryKeys = isGeometryItem(artisItem)
      ? GEOMETRY_KEYS.filter(key => hasGeometryKey(transform, key) && !isEqual(Reflect.get(artisItem.property, key), transform[key]))
      : [];

    if (changedPropertyKeys.length === 0 && geometryKeys.length === 0) { return []; }

    const pixelTranslation = new Vector2();
    const rotation = transform.rotation !== undefined ? transform.rotation - artisItem.property.rotation[2] : 0;
    const scale: spec.vec2 = transform.scale
      ? [
        transform.scale[0] / artisItem.property.scale[0],
        transform.scale[1] / artisItem.property.scale[1],
      ]
      : [1, 1];
    const resultWidth = transform.width ?? artisItem.property.width;
    const resultHeight = transform.height ?? artisItem.property.height;

    if (transform.position !== undefined) {
      pixelTranslation.x = transform.position[0] - artisItem.property.position[0];
      pixelTranslation.y = transform.position[1] - artisItem.property.position[1];
    }

    const worldSizeVector = this.options.interactionService.getWorldSizeByPixelSize(new Vector2(resultWidth, resultHeight));
    const baselineTranslation = pixelTranslation.divide(this.options.interactionService.viewportParam.contentRatio);
    const worldTranslation = this.options.interactionService.getWorldSizeByViewSize(baselineTranslation);
    const parentMatrix = new Matrix4().copyFrom(playerItem.transform.getParentMatrix() ?? new Matrix4());

    parentMatrix.setPosition(new Vector3());
    const localTranslation = worldTranslation.applyMatrix(parentMatrix.invert());
    const worldRotation = new Quaternion().setFromEuler(new Euler(0, 0, rotation, EulerOrder.XYZ));

    if (transform.width !== undefined || transform.height !== undefined) {
      if (!isGeometryItem(artisItem)) { playerItem.transform.setSize(worldSizeVector.x, worldSizeVector.y); }
    }
    playerItem.transform.translate(...localTranslation.toArray());
    playerItem.transform.rotateByQuat(worldRotation);
    playerItem.transform.scaleBy(...scale, 1);
    playerItem.transform.updateLocalMatrix();

    if (transform.position !== undefined) {
      artisItem.property.position = transform.position;
    }
    if (transform.rotation !== undefined) {
      artisItem.property.rotation = [artisItem.property.rotation[0], artisItem.property.rotation[1], transform.rotation];
    }
    if (transform.scale !== undefined) {
      artisItem.property.scale = transform.scale;
    }
    if (transform.width !== undefined) {
      artisItem.property.width = resultWidth;
    }
    if (transform.height !== undefined) {
      artisItem.property.height = resultHeight;
    }

    if (isGeometryItem(artisItem) && (geometryKeys.length > 0 || changedPropertyKeys.includes('width') || changedPropertyKeys.includes('height'))) {
      if (isPenItem(artisItem) && transform.path === undefined && (changedPropertyKeys.includes('width') || changedPropertyKeys.includes('height'))) {
        artisItem.property.path = scalePenPath(artisItem.property.path, oldWidth ? resultWidth / oldWidth : 1, oldHeight ? resultHeight / oldHeight : 1);
        changedPropertyKeys.push('path');
      }
      for (const key of geometryKeys) {
        if (transform[key] === undefined) {
          Reflect.deleteProperty(artisItem.property, key);
        } else {
          Object.assign(artisItem.property, { [key]: deepClone(transform[key]) });
        }
      }
      changedPropertyKeys.push(...geometryKeys);
      applyGeometry(artisItem, playerItem, unit, false, geometryKeys);
    }

    this.options.animationRefresher.refreshByItem(this.options.renderer.player, playerItem);
    this.options.renderer.gotoEdit();

    return changedPropertyKeys;
  }

  /**
   * Real-time adjustment of the layout width and center point for fixed-width text.
   * @param id Text element ID
   * @param position Target center point
   * @param width Set the target width.
   * @param resizeSnapshot Optional snapshot restore
   */
  updateTextItemBox (
    id: string,
    position: [number, number],
    width: number,
    resizeSnapshot?: ItemTextResizeSnapshot,
  ): void {
    const artisItem = this.options.store.items.find(item => item.id === id);
    const playerItem = this.options.findPlayerItemById(id);

    if (!isTextItem(artisItem) || !playerItem) {
      return;
    }
    const textComponent = playerItem.getComponent(TextComponent);

    if (textComponent == null) {
      return;
    }

    const pixelDelta = new Vector2(
      position[0] - artisItem.property.position[0],
      position[1] - artisItem.property.position[1],
    );
    const baselineDelta = pixelDelta.divide(this.options.interactionService.viewportParam.contentRatio);
    const worldDelta = this.options.interactionService.getWorldSizeByViewSize(baselineDelta, true, playerItem.getInstanceId());
    const parentMatrix = new Matrix4().copyFrom(playerItem.transform.getParentMatrix() ?? new Matrix4());

    parentMatrix.setPosition(new Vector3());
    const localDelta = worldDelta.applyMatrix(parentMatrix.invert());
    const scaleRatio: [number, number] = resizeSnapshot
      ? [
        resizeSnapshot.scale[0] / artisItem.property.scale[0],
        resizeSnapshot.scale[1] / artisItem.property.scale[1],
      ]
      : [1, 1];

    if (resizeSnapshot) {
      textComponent.setFontSize(resizeSnapshot.fontSize);
      textComponent.setLineHeight(resizeSnapshot.lineHeight);
    }
    textComponent.setTextWidth(width);
    if (resizeSnapshot) {
      textComponent.setTextHeight(resizeSnapshot.height);
      playerItem.transform.scaleBy(scaleRatio[0], scaleRatio[1], 1);
    }
    playerItem.translate(...localDelta.toArray());
    playerItem.transform.updateLocalMatrix();
    this.options.animationRefresher.refreshByItem(this.options.renderer.player, playerItem);

    artisItem.property.position = [...position];
    artisItem.property.width = width;
    if (resizeSnapshot) {
      artisItem.property.scale = [...resizeSnapshot.scale];
      artisItem.property.height = resizeSnapshot.height;
      artisItem.property.fontSize = resizeSnapshot.fontSize;
      artisItem.property.lineHeight = resizeSnapshot.lineHeight;
    }
    this.options.renderer.gotoEdit();
  }

  /**
   * Get the persistent bounding box of an element.
   * @param id Item ID
   */
  getPixelBox (id: string): Box2 {
    const schema = this.options.getItemSchema(id);

    return schema ? getPixelBoxBySchema(schema, this.options.getItemSchema) : new Box2();
  }

  /**
   * Get the bounding box of the Frame's child elements, and return the union of descendants.
   * @param id Item ID
   * @param visited Accessed element collection
   */
  getFrameChildPixelBox (id: string, visited = new Set<string>()): Box2 {
    const item = this.options.store.items.find(candidate => candidate.id === id);

    if (!item || visited.has(id)) {
      return new Box2();
    }
    visited.add(id);
    if (!isGroupItem(item)) {
      return this.getPixelBox(id);
    }
    const box = new Box2();

    for (const childId of item.property.children ?? []) {
      const childBox = this.getFrameChildPixelBox(childId, visited);

      if (!childBox.isEmpty()) {
        box.union(childBox);
      }
    }

    return box;
  }

  /**
   * Get the bounding box of an element in the viewport coordinate system.
   * @param id Item ID
   */
  getViewBox (id: string): Box2 {
    const playerItem = this.options.findPlayerItemById(id);

    return playerItem ? getItemViewBox(playerItem, this.options.viewService.size) : new Box2();
  }
}
