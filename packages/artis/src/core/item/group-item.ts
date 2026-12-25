import type { GroupItemSchema, GroupItemProperty } from '../types';
import { ArtisItemType } from './types';
import type { GroupItemOptions } from './types';
import { generateGUID } from '../../shared';
import { BaseItem } from './base-item';
import { deepClone } from '../../utils/common-utils';

/** A Group element that represents a relationship of child elements with no child nodes. */
export class GroupItem extends BaseItem {
  /**
   * Element type
   */
  readonly type = ArtisItemType.GROUP;

  /**
   * Element properties
   */
  property: GroupItemProperty;

  /**
   * Initialize the pixel geometry of group elements and copy the direct child element IDs to isolate external modifications.
   * @param options Group elements and their direct child elements.
   */
  constructor (options: GroupItemOptions) {
    super(options);

    this.property = {
      position: options.property?.position ?? [0, 0],
      rotation: options.property?.rotation ?? [0, 0, 0],
      width: options.property?.width ?? 0,
      height: options.property?.height ?? 0,
      children: [...options.children ?? []],
      scale: options.property?.scale ?? [1, 1],
      loadingTips: options.property?.loadingTips,
      errorText: options.property?.errorText,
    };
  }

  /** Position */
  get position (): [number, number] {
    return this.property.position;
  }

  /** Set the position.
   * @param value The position coordinates [x, y].
   */
  set position (value: [number, number]) {
    this.property.position = value;
  }

  /** "Scale" */
  get scale (): [number, number] {
    return this.property.scale;
  }

  /** Set the zoom level.
   * @param value The scaling ratio [x, y].
   */
  set scale (value: [number, number]) {
    this.property.scale = value;
  }

  /** Rotate (2D rotation angle) */
  get rotation (): number {
    return this.property.rotation[2];
  }

  /** Set the rotation angle (2D, write to rotation[2]).
   * @param value Rotate the angle.
   */
  set rotation (value: number) {
    this.property.rotation[2] = value;
  }

  /**
   * Convert to GroupItemSchema
   * @param withParent Does the element have a parent node ID?
   * @returns snapshots of GroupItemSchema
   */
  toSchema (withParent?: boolean): GroupItemSchema {
    return {
      ...this.getBaseSchema(withParent),
      type: this.type,
      property: deepClone(this.property),
    };
  }

  /**
   * Clone an ArtisItem
   * @returns New GroupItem instance with a fresh ID and deeply copied properties/extensions
   */
  clone (): GroupItem {
    return new GroupItem({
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
 * Type guard: Check if it is a GroupItem
 * @param obj The object to be checked.
 * @returns Is a GroupItem.
 */
export function isGroupItem (obj: unknown): obj is GroupItem {
  return obj instanceof GroupItem;
}
