/** Entry point for offline atomic geometric operations. */
export {
  unionBoxes,
  boxCenter,
  boxSize,
  transformBox,
} from './box-ops';

export {
  getPixelBoxBySchema,
  getPixelBoxBySchemas,
  schemaToBoxMap,
} from './schema-box';

export type { SchemaResolver } from './schema-box';

export { worldToLocalBox, localToWorldBox } from './parent-coord';
