import type { spec, FrameManager } from '../../shared';
import type { TextureComponentData } from './protocol/resources';

/** The component fields required for resource write are retained; other component configurations and timeline bindings are preserved. */
export type SceneResourceComponent = TextureComponentData & {
  dataType?: string;
  options?: { video?: spec.DataPath };
}

/** The Artis element is persisted to the GE item.content.options versioned metadata. */
export type ArtisItemMetadataV1 = {
  version: 1;
  /** JSON strings can prevent GE runtime from misinterpreting the schema's internal domain `{ id }` as a DataPath. */
  schema: string;
}

/** When reconstructing an `ArtisItem` from a persistent schema with runtime-supplied identity and resource information, */
export type CreateArtisItemFromSchemaOptions = {
  /** The current Store uses the element ID; the default uses `schema.id`. */
  id?: string;
  /** Player instance ID; defaults to the ID of the final element. */
  vfxItemId?: string;
  /** The current element being run is the parent element; `null` explicitly indicates the top-level element. */
  parentId?: string | null;
  /** The current element ID during runtime; default to schema.property.children. */
  children?: string[];
  /** The ID of the child composition item that the composition item points to. */
  subCompositionItemId?: string;
  /** Effects sub-scene cache. */
  effectsScene?: spec.JSONScene;
  /** The data source for optional layout binding after the frame is restored. */
  frameManager?: FrameManager;
}

/** SceneArtis uses a runtime snapshot when transforming from Player to an existing JSON item. */
export type ArtisItemRuntimeProjection = {
  geometry?: spec.ShapeComponentData;
  /** Map to the business parent node with the definition ID; undefined represents the top level. */
  parentId: string | undefined;
  /** The local transform used by the GE JSON is not the pixel transform used in the Store. */
  transform: {
    position: { x: number; y: number; z: number };
    eulerHint: { x: number; y: number; z: number };
    size: { x: number; y: number };
    scale: { x: number; y: number; z: number };
  };
}
