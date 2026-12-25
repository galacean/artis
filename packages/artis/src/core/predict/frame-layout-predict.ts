import { schemaToBoxMap } from './base';
import type { ItemSchema, FrameItemSchema } from '../types';
import type { FrameLayoutItem, FrameAutoLayoutOptions } from '../../shared';

/**
 * Assemble offline layout input from ItemSchema + board schema.
 * @param childrenSchemas List of board elements schema.
 * @param frame Draw board schema (using autoLayoutConfig as the layout configuration)
 * @returns { items: layout items with bounding boxes, options: padding/gap configuration }
 */
export function buildFrameLayoutInput (
  childrenSchemas: ItemSchema[],
  frame: FrameItemSchema,
): { items: FrameLayoutItem[]; options?: FrameAutoLayoutOptions } {
  const boxMap = schemaToBoxMap(childrenSchemas);
  const items: FrameLayoutItem[] = [];

  for (const schema of childrenSchemas) {
    if (schema.id == null || schema.id === '') {
      continue;
    }
    const box = boxMap.get(schema.id);

    if (box && !box.isEmpty()) {
      items.push({ id: schema.id, box });
    }
  }

  // Pass autoLayoutConfig (maxRowWidth/maxRowCount) through as layout options; gap defaults to 20 (runtime FrameService
  // The gap is sourced from the gizmo preference. For offline predictions, a conservative default is used. The caller can override the options to obtain the precise value.
  const config = frame.property.autoLayoutConfig;
  const options: FrameAutoLayoutOptions = {
    padding: 0,
    gap: 20,
    config,
  };

  return { items, options };
}
