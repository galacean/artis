/** Scene protocol entry point; process JSON data only, without Store, Renderer, or ArtisItem dependencies. */
export { createFrameCompositionScene, getBasicScene, createExportableScene } from './scene-builders';
export {
  createSpriteItemJSON,
  createVideoGeneratorItemJSON,
  createNullItemJSON,
  createShapeItemJSON,
  createTextItemJSON,
  createVideoItemJSON,
  createCompositionItemJSON,
} from './item-builders';
export {
  addItemInfoToScene,
  setItemJSONParentId,
  clearItemParentInfo,
  deleteItemInfoFromScene,
  removeItemInfoFromScene,
  setJSONItemName,
} from './item-operations';
export {
  addCompositionItemByComposition,
  deleteCompositionItemFromScene,
  deleteCompositionFromScene,
  resetSubCompositionItemId,
  moveItemBetweenCompositions,
  extractSubCompositionToScene,
  getCompositionIdByRefCompositionItemId,
  getCompositionDataByRefCompositionItemId,
} from './composition-operations';
export { getTextureUrlById } from './resources';
export { fixStandardJSON, normalizeSceneJSON } from './migrations';
/** @internal */
export { registerSceneItemDataPaths } from './composition-bindings';
export { assertSceneDataPaths, validateSceneDataPaths } from './references';
export { SCENE_JSON_VERSION } from './types';
export type { ItemJSONInfo, MoveItemTransformOptions, SceneDataPathIssue } from './types';
