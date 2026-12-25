import * as sceneIO from '../core/scene-io/protocol';
import type { spec } from '../shared';

export {
  createCompositionItemJSON, createExportableScene, createFrameCompositionScene, createNullItemJSON,
  createShapeItemJSON, createSpriteItemJSON, createTextItemJSON, createVideoGeneratorItemJSON,
  createVideoItemJSON, extractSubCompositionToScene, fixStandardJSON, getBasicScene,
  getCompositionDataByRefCompositionItemId, getCompositionIdByRefCompositionItemId, getTextureUrlById, setJSONItemName,
} from '../core/scene-io/protocol';

/** Merge the child scene into the main scene and create a reference to the synthesized elements. Return the modified main scene. */
export const addCompositionItemByComposition = withStandardScene(sceneIO.addCompositionItemByComposition);
/** Write elements, components, resources, and tracks into the scene. */
export const addItemInfoToScene = withStandardScene(sceneIO.addItemInfoToScene);
/** Remove the element's association with its parent node, preserving the element's world transformations. */
export const clearItemParentInfo = withStandardScene(sceneIO.clearItemParentInfo);
/** Delete the specified precomposition item and clean up unreferenced non-main compositions. */
export const deleteCompositionItemFromScene = withStandardScene(sceneIO.deleteCompositionItemFromScene);
/** Delete an element from the scene and return the original scene. Return undefined if the element is not found. */
export const deleteItemInfoFromScene = withStandardScene(sceneIO.deleteItemInfoFromScene);
/** Remove an element from the scene and return a snapshot that can be re-written. Returns undefined if the element is not found. */
export const removeItemInfoFromScene = withStandardScene(sceneIO.removeItemInfoFromScene);
/** Update the sub-assembly elements and their references to the new ID mapping based on the old ID. */
export const resetSubCompositionItemId = withStandardScene(sceneIO.resetSubCompositionItemId);
/** Set the parent node of the element and convert the world transformation to local transformation under the parent node. */
export const setItemJSONParentId = withStandardScene(sceneIO.setItemJSONParentId);

/**
 * Remove the specified composite and its elements from the timeline data.
 * @param scene - Scenario.
 * @param compositionId - Synthetic ID.
 */
export function deleteCompositionFromScene (scene: spec.JSONScene, compositionId: string): void {
  sceneIO.deleteCompositionFromScene(scene, standardCompositionId(scene, compositionId) ?? compositionId);
}

/**
 * Move elements into the target composition, optionally specifying the local transform after the move.
 * @param scene - Scenario.
 * @param itemId - Element ID.
 * @param compositionId - Target synthesis ID.
 * @param options - Local transformations.
 * @returns Returns true on success, false on failure; returns false on missing structure or binding conflict.
 */
export function moveItemBetweenCompositions (
  scene: spec.JSONScene, itemId: string, compositionId: string | null, options?: sceneIO.MoveItemTransformOptions,
): boolean {
  return sceneIO.moveItemBetweenCompositions(scene, itemId, standardCompositionId(scene, compositionId), options);
}

/** @param operation receive write operation on the current version scene */
function withStandardScene<Args extends unknown[], Result> (
  operation: (scene: spec.JSONScene, ...args: Args) => Result,
): (scene: spec.JSONScene, ...args: Args) => Result {
  return (scene, ...args) => {
    sceneIO.fixStandardJSON(scene);

    return operation(scene, ...args);
  };
}

/** Locate the normalized ID in the order of synthesis. @param scene Scene @param id Input normalized ID */
function standardCompositionId (scene: spec.JSONScene, id: string | null): string | null {
  const index = scene.compositions?.findIndex(composition => composition.id === id) ?? -1;

  sceneIO.fixStandardJSON(scene);

  return scene.compositions[index]?.id ?? id;
}

export { createMaskScene } from '../features/scene-runtime/scene-mask';
export {
  autoLayout, loadScriptAsync, logger, deepClone, deepEquals, downloadBlob,
  getColorByNormalizeColor, getContainerSize, getNormalizeColorByColor, getUniqueName,
  globalAutoLayout, GlobalLayoutMode, isObj,
} from '../utils';
export type {
  AutoLayoutOptions, AutoLayoutResult, GlobalAutoLayoutOptions, GlobalAutoLayoutResult,
  LayoutElement, LayoutItem, LayoutResultItem,
} from '../utils';
export type { ItemJSONInfo, MoveItemTransformOptions } from '../core/scene-io/protocol';
