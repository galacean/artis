import { generateGUID } from '../../shared';
import { deepClone } from '../../utils/common-utils';
import { DEFAULT_GEOMETRY_PROPERTY } from '../types/item-property';
import type { ShapeItemProperty } from '../types/item-property';
import type { ShapeItemSchema } from '../types/item-schema';
import { BaseItem } from './base-item';
import { ArtisItemType } from './types';
import type { ShapeItemOptions } from './types';

/** Serializable Shape vector element. */
export class ShapeItem extends BaseItem {
  readonly type = ArtisItemType.SHAPE;
  property: ShapeItemProperty;

  constructor (options: ShapeItemOptions) {
    super(options);
    this.property = deepClone({
      ...DEFAULT_GEOMETRY_PROPERTY,
      shape: { type: 'rect' },
      ...options.property,
    });
  }

  toSchema (withParent?: boolean): ShapeItemSchema {
    return { ...this.getBaseSchema(withParent), type: this.type, property: deepClone(this.property) };
  }

  clone (): ShapeItem {
    return new ShapeItem({ ...this.getBaseSchema(true), name: this.name, id: generateGUID(), property: this.property });
  }
}

export function isShapeItem (value: unknown): value is ShapeItem {
  return value instanceof ShapeItem;
}
