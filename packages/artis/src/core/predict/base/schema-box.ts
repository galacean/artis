import { Box2, DEG2RAD, Vector2, rotateBox } from '../../../shared';
import { ArtisItemType } from '../../item';
import type { ItemSchema } from '../../types';

/**
 * Get the associated Schema by element ID to be used by the Group wrapping box for recursive parsing.
 * @param id Item ID
 */
export type SchemaResolver = (id: string) => ItemSchema | undefined

/**
 * Calculate the pixel bounding box of a single element Schema.
 * @param schema Element Schema
 * @param resolveSchema Resolve item Schema by ID; required for Group calculations
 * @returns Return an empty bounding box if no valid dimensions are provided.
 */
export function getPixelBoxBySchema (schema: ItemSchema, resolveSchema?: SchemaResolver): Box2 {
  return resolvePixelBoxBySchema(schema, resolveSchema, new Set());
}

/**
 * Recursive parsing of the pixel bounding box of a single Schema, preventing Group reference loops.
 * @param schema Current element Schema
 * @param resolveSchema Get the associated Schema by ID.
 * @param resolvingIds The ID of the current element in the recursion chain.
 * @param resolvedId The current schema corresponds to the ID used for parsing.
 * @returns The bounding box of the current element and its descendants.
 */
function resolvePixelBoxBySchema (
  schema: ItemSchema,
  resolveSchema: SchemaResolver | undefined,
  resolvingIds: Set<string>,
  resolvedId = schema.id,
): Box2 {
  const box = new Box2();

  if (schema.type === ArtisItemType.GROUP) {
    if (!resolveSchema || (resolvedId != null && resolvedId !== '' && resolvingIds.has(resolvedId))) {
      return box;
    }

    if (resolvedId != null && resolvedId !== '') {
      resolvingIds.add(resolvedId);
    }
    for (const childId of schema.property.children) {
      if (resolvingIds.has(childId)) {
        continue;
      }
      const childSchema = resolveSchema(childId);

      if (!childSchema) {
        continue;
      }
      const childBox = resolvePixelBoxBySchema(childSchema, resolveSchema, resolvingIds, childId);

      if (!childBox.isEmpty()) {
        box.union(childBox);
      }
    }
    if (resolvedId != null && resolvedId !== '') {
      resolvingIds.delete(resolvedId);
    }

    return box;
  }

  const { position, rotation, scale } = schema.property;
  const { width, height } = resolveSchemaSize(schema);

  if (width === undefined || height === undefined) {
    return box;
  }

  // The `scale` element may be negative.
  const sx = schema.type === ArtisItemType.TEXT ? 1 : Math.abs(scale?.[0] ?? 1);
  const sy = schema.type === ArtisItemType.TEXT ? 1 : Math.abs(scale?.[1] ?? 1);
  const rot = Array.isArray(rotation) ? rotation[2] : rotation ?? 0;

  rotateBox(
    box.setFromCenterAndSize(new Vector2(...(position ?? [0, 0])), new Vector2(width * sx, height * sy)),
    rot * DEG2RAD,
  );

  return box;
}

/**
 * Batch calculate the pixel bounding box of elements, including Group children and union.
 * @param schemas Element Schema List
 * @returns Element ID to pixel bounding box mapping
 */
export function getPixelBoxBySchemas (schemas: ItemSchema[]): Map<string, Box2> {
  const boxes = new Map<string, Box2>();
  const schemaMap = new Map<string, ItemSchema>();

  for (const schema of schemas) {
    if (schema.id != null && schema.id !== '') {
      schemaMap.set(schema.id, schema);
    }
  }

  /**
   * Query the Schema from the current batch input by ID.
   * @param id Item ID
   */
  const resolveSchema: SchemaResolver = id => schemaMap.get(id);

  for (const [id, schema] of schemaMap) {
    boxes.set(id, getPixelBoxBySchema(schema, resolveSchema));
  }

  return boxes;
}

/**
 * Batch calculate bounding boxes for items using ItemSchema and return an ID → Box2 mapping.
 *
 * Reuse the `{@link getPixelBoxBySchemas}` function, including GROUP nodes with empty children that are unioned and ring-protected.
 * Convenience wrapper around base: predictor and command algorithms retrieve bounds here for consistent calculations.
 * @param schemas List of calculated elements Schema.
 * @returns Element ID to pixel bounding box mapping.
 */
export function schemaToBoxMap (schemas: ItemSchema[]): Map<string, Box2> {
  return getPixelBoxBySchemas(schemas);
}

/**
 * Parse the dimensions of the box based on the Schema type.
 * @param schema Element Schema
 * @returns The available width and height; the text height defaults to the line height.
 */
function resolveSchemaSize (schema: ItemSchema): { width?: number; height?: number } {
  const property = schema.property as { width?: number; height?: number; lineHeight?: number };

  if (schema.type === ArtisItemType.TEXT) {
    return {
      width: property.width,
      height: property.height ?? property.lineHeight,
    };
  }

  return {
    width: property.width,
    height: property.height,
  };
}
