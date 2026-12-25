/**
 * @internal
 * The intermediate data step in the serialization pipeline, not as a business export entry.
 */
export {
  ARTIS_ITEM_METADATA_KEY,
  ARTIS_ITEM_METADATA_VERSION,
  createArtisItemFromSchema,
  createArtisItemVFXData,
  readArtisItemSchema,
  syncArtisItemToVFXItemData,
  writeArtisItemMetadata,
} from './adapters/item-serializer';
/** Building, modifying, validating resources, and references using JSON protocols; not relying on Artis editing models. */
export * from './protocol';
/**
 * @internal
 * A resource pool synchronizationer for the internal use in the scenario.
 */
export { syncItemResources } from './adapters/resource-writer';
export type {
  ArtisItemMetadataV1,
  ArtisItemRuntimeProjection,
  CreateArtisItemFromSchemaOptions,
  SceneResourceComponent,
} from './types';
