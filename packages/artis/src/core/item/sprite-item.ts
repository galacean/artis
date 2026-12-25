import { DEFAULT_SPRITE_COLOR_ADJUSTMENT, normalizeSpriteColorAdjustment } from '../types';
import type { SpriteItemSchema, SpriteItemProperty, SpriteFrameAnimation } from '../types';
import { generateGUID } from '../../shared';
import type { SpriteComponent, spec } from '../../shared';
import { ArtisItemType } from './types';
import type { SpriteItemOptions } from './types';
import { BaseItem } from './base-item';
import { deepClone } from '../../utils/common-utils';

/** A Sprite element driven by image resources. */
export class SpriteItem extends BaseItem {
  /**
   * Element type
   */
  readonly type = ArtisItemType.SPRITE;

  /**
   * Element properties
   */
  property: SpriteItemProperty;

  /**
   * Initialize the image element's pixel geometry, resource address, and size adaptability mode.
   * @param options Initial values for image element options and optional properties.
   */
  constructor (options: SpriteItemOptions) {
    super(options);

    this.property = {
      position: options.property?.position ?? [0, 0],
      rotation: options.property?.rotation ?? [0, 0, 0],
      width: options.property?.width ?? 0,
      height: options.property?.height ?? 0,
      scale: options.property?.scale ?? [1, 1],
      loadingTips: options.property?.loadingTips,
      errorText: options.property?.errorText,
      image: options.property?.image ?? '',
      frameAnimation: normalizeSpriteFrameAnimation(options.property?.frameAnimation),
      colorAdjustment: normalizeSpriteColorAdjustment(options.property?.colorAdjustment ?? DEFAULT_SPRITE_COLOR_ADJUSTMENT),
      sizeMode: options.property?.sizeMode ?? 'fixed',
    };
  }

  /** Get the element's dimension mode. */
  get sizeMode (): 'auto' | 'fixed' {
    return this.property.sizeMode ?? 'fixed';
  }

  /**
   * The image address.
   */
  get image (): string {
    return this.property.image;
  }

  /**
   * Set the image address.
   * @param value The image address.
   */
  set image (value: string) {
    this.property.image = value;
  }

  /**
   * Position
   */
  get position (): [number, number] {
    return this.property.position;
  }

  /**
   * Set the position.
   * @param value The position coordinates [x, y].
   */
  set position (value: [number, number]) {
    this.property.position = value;
  }

  /** width */
  get width (): number {
    return this.property.width;
  }

  /**
   * Set the width.
   * @param value width
   */
  set width (value: number) {
    this.property.width = value;
  }

  /** height */
  get height (): number {
    return this.property.height;
  }

  /**
   * Set the height.
   * @param value height
   */
  set height (value: number) {
    this.property.height = value;
  }

  /**
   * Rotate (2D rotation angle)
   */
  get rotation (): number {
    return this.property.rotation[2];
  }

  /**
   * Set the rotation angle (2D).
   * @param value Rotate the angle.
   */
  set rotation (value: number) {
    this.property.rotation[2] = value;
  }

  /**
   * Convert to SpriteItemSchema
   * @param withParent Does the element have a parent node ID?
   * @returns The SpriteItemSchema object.
   */
  toSchema (withParent?: boolean): SpriteItemSchema {
    return {
      ...this.getBaseSchema(withParent),
      type: ArtisItemType.SPRITE,
      property: deepClone(this.property),
    };
  }

  /**
   * Clone an ArtisItem
   * @returns Create a new SpriteItem instance.
   */
  clone (): SpriteItem {
    return new SpriteItem({
      id: generateGUID(),
      name: this.name,
      parentId: this.parentId,
      duration: this.duration,
      delay: this.delay,
      endBehavior: this.endBehavior,
      visible: this.visible,
      isLocked: this.isLocked,
      isCoreEditable: this.isCoreEditable,
      property: deepClone(this.property),
      extension: this.getAllExtension(),
    });
  }

}

/**
 * Type guard: Check if the item is a SpriteItem
 * @param obj Check object
 * @returns Whether this is a SpriteItem instance
 */
export function isSpriteItem (obj: unknown): obj is SpriteItem {
  return obj instanceof SpriteItem;
}

// Effects 2.11 SpriteComponent loads frame animation through fromData; runtime changes refresh only UV-related state.
type SpriteAnimationRuntime = {
  textureSheetAnimation?: spec.TextureSheetAnimation;
  geometry: { subMeshes: spec.SubMesh[] };
  updateGeometry: (geometry: SpriteAnimationRuntime['geometry']) => void;
};

/** @internal Validate the sprite grid and playback duration, returning parameters isolated from the caller. */
export function normalizeSpriteFrameAnimation (value: unknown): SpriteFrameAnimation | undefined {
  if (value == null) {
    return undefined;
  }
  if (typeof value !== 'object') {
    throw new TypeError('Invalid sprite frame animation.');
  }

  const { row, col, total, animate, loop, duration } = value as SpriteFrameAnimation;
  const capacity = row * col;

  if (!Number.isSafeInteger(row) || row < 1 || !Number.isSafeInteger(col) || col < 1 ||
    !Number.isSafeInteger(capacity) ||
    (total !== undefined && (!Number.isSafeInteger(total) || total < 1 || total > capacity)) ||
    typeof animate !== 'boolean' || (loop !== undefined && typeof loop !== 'boolean') ||
    (duration !== undefined && (!Number.isFinite(duration) || duration <= 0))) {
    throw new RangeError('Invalid sprite frame animation grid, frame count or duration.');
  }

  return { row, col, total: total ?? capacity, animate, loop: loop ?? true, duration: duration ?? 1 };
}

/** @internal After loading the scene, read the actual playback parameters from the SpriteComponent attached to the layer. */
export function readSpriteFrameAnimation (component?: SpriteComponent | null): SpriteFrameAnimation | undefined {
  const sheet = (component as unknown as SpriteAnimationRuntime | undefined)?.textureSheetAnimation;

  if (sheet && component) {
    const { row, col, total, animate, loop } = sheet;
    const duration = component.duration;

    // Legacy scenes use 0 for the grid's total frame count. Invalid legacy parameters must not prevent scene loading.
    try {
      return normalizeSpriteFrameAnimation({ row, col, total: total === 0 ? undefined : total, animate: animate ?? false, loop, duration });
    } catch {
      return undefined;
    }
  }

  return undefined;
}

/** @internal Update the SpriteComponent to animate frames and UVs, while preserving the bound textures and materials. */
export function applySpriteFrameAnimation (component: SpriteComponent, animation?: SpriteFrameAnimation): void {
  const runtime = component as unknown as SpriteAnimationRuntime;

  if (animation) {
    const { duration = 1, ...sheet } = animation;

    runtime.textureSheetAnimation = sheet;
    component.duration = duration;
  } else {
    runtime.textureSheetAnimation = undefined;
    component.duration = component.item.duration;
  }
  component.time = 0;
  component.material.getVector4('_TexOffset')?.setFromArray([0, 0, 1, 1]);
  const { geometry } = runtime;
  // Effects clear the target sub-grid before copying from the source. When the source is the same geometric body, the sub-grid must be restored.
  const subMeshes = geometry.subMeshes.slice();

  try {
    runtime.updateGeometry(geometry);
  } finally {
    geometry.subMeshes.splice(0, geometry.subMeshes.length, ...subMeshes);
  }
}
