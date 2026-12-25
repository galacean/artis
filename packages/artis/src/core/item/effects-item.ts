import type { EffectsItemSchema, EffectsItemProperty } from '../types';
import type { EffectsItemOptions } from './types';
import { ArtisItemType } from './types';
import { BaseItem } from './base-item';
import { deepClone } from '../../utils/common-utils';
import type { spec} from '../../shared';
import { generateGUID } from '../../shared';

/** Represents an animated element driven by Effects scene resources. */
export class EffectsItem extends BaseItem {
  /**
   * Element type (independent type, not part of spec.ItemType)
   */
  readonly type = ArtisItemType.EFFECTS;

  /**
   * Pre-combine element IDs
   */
  subCompositionItemId: string;

  /** Run-time cache animation pre-combined scenario. */
  effectsScene?: spec.JSONScene;

  /**
   * Element properties
   */
  property: EffectsItemProperty;

  /**
   * Initialize the animation elements with pixel geometry, resource addresses, child elements, and fixed adaptive dimensions.
   * @param options Initial values for animation element options and optional properties.
   */
  constructor (options: EffectsItemOptions) {
    super({ ...options, isCoreEditable: false });
    this.subCompositionItemId = '';

    this.property = {
      position: options.property?.position ?? [0, 0],
      rotation: options.property?.rotation ?? [0, 0, 0],
      width: options.property?.width ?? 0,
      height: options.property?.height ?? 0,
      scale: options.property?.scale ?? [1, 1],
      loadingTips: options.property?.loadingTips,
      errorText: options.property?.errorText,
      effects: options.property?.effects ?? '',
      backgroundColor: options.property?.backgroundColor ?? [1, 1, 1, 1],
      children: options.property?.children ?? [],
      autoFit: options.property?.autoFit ?? false,
    };
  }

  /**
   * Animation resource URL
   */
  get effects (): string {
    return this.property.effects;
  }

  /**
   * Set the resource address for animation effects.
   * @param value Animation resource URL
   */
  set effects (value: string) {
    this.property.effects = value;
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

  /**
   * width
   */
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

  /**
   * height
   */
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

  /** Returns whether the element is automatically adapted to the resource's main size. */
  get autoFit (): boolean {
    return this.property.autoFit ?? false;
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
   * Convert to EffectsItemSchema
   * @param withParent Does the element have a parent node ID?
   * @returns The EffectsItemSchema object.
   */
  toSchema (withParent?: boolean): EffectsItemSchema {
    return {
      ...this.getBaseSchema(withParent),
      type: ArtisItemType.EFFECTS,
      property: deepClone(this.property),
    };
  }

  /**
   * Clone an ArtisItem
   * @returns Create a new `EffectsItem` instance.
   */
  clone (): EffectsItem {
    return new EffectsItem({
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
 * Type guard: Check if it is an EffectsItem
 * @param obj Check object
 * @returns Whether this is an EffectsItem instance
 */
export function isEffectsItem (obj: unknown): obj is EffectsItem {
  return obj instanceof EffectsItem;
}
