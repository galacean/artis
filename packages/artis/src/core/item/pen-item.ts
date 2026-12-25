import { generateGUID } from '../../shared';
import { deepClone } from '../../utils/common-utils';
import { DEFAULT_GEOMETRY_PROPERTY } from '../types/item-property';
import type { PenItemProperty } from '../types/item-property';
import type { PenItemSchema } from '../types/item-schema';
import { BaseItem } from './base-item';
import { ArtisItemType } from './types';
import type { PenItemOptions } from './types';

/** Serializable Pen vector element. */
export class PenItem extends BaseItem {
  readonly type = ArtisItemType.PEN;
  property: PenItemProperty;

  constructor (options: PenItemOptions) {
    super(options);
    this.property = deepClone({
      ...DEFAULT_GEOMETRY_PROPERTY,
      fill: [255, 255, 255, 1],
      path: { points: [], easingIns: [], easingOuts: [], shapes: [] },
      ...options.property,
    });
  }

  toSchema (withParent?: boolean): PenItemSchema {
    return { ...this.getBaseSchema(withParent), type: this.type, property: deepClone(this.property) };
  }

  clone (): PenItem {
    return new PenItem({ ...this.getBaseSchema(true), name: this.name, id: generateGUID(), property: this.property });
  }
}

export function isPenItem (value: unknown): value is PenItem {
  return value instanceof PenItem;
}
