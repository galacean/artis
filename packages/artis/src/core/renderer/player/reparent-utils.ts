import type { MoveItemTransformOptions } from '../../scene-io/protocol/types';
import { Euler, Matrix4, Vector2, Vector3, EulerOrder, Quaternion } from '../../../shared';
import type { VFXItem } from '../../../shared';

// The `Player` query and coordinate functions are provided by `@galacean/effects-plugin-editor-gizmo`. This module handles the transformations during the `Frame` reset when the parent is changed.

/**
 * Calculate the local transform needed to position an element relative to a new parent node, preserving the world absolute transform.
 *
 * Return position, size, scale, and rotation; angle units match Effects setRotation/eulerHint.
 *
 * @param item The element to be moved.
 * @param targetParentVFXItem The target VFXItem should be (compositionItem when entering the frame, composition.rootItem when exiting the frame).
 * @returns Target the parent node to have local transformations while preserving world transformations; return `undefined` if not calculable.
 */
export function getItemTransformUnderParent (
  item: VFXItem,
  targetParentVFXItem: VFXItem,
): MoveItemTransformOptions | undefined {
  item.transform.updateLocalMatrix();
  // Convert the element world matrix to the target parent node coordinate system and decompose it into local transformations.
  const itemWorldMatrix = Matrix4.fromArray(item.transform.getWorldMatrix().elements);
  const parentWorldMatrixInv = Matrix4.fromArray(targetParentVFXItem.transform.getWorldMatrix().elements).invert();
  const newLocalMatrix = parentWorldMatrixInv.clone().multiply(itemWorldMatrix);

  const position = new Vector3();
  const scale = new Vector3();
  const rotation = new Quaternion();

  newLocalMatrix.decompose(position, rotation, scale);

  // Effects conjugates quaternions when writing rotation; conjugate again after decomposition to avoid reversed angles when reparenting.
  rotation.conjugate();
  const euler = new Euler(0, 0, 0, EulerOrder.XYZ).setFromQuaternion(rotation);

  const itemTargetSize = new Vector2(item.transform.size.x, item.transform.size.y);

  return {
    position: { x: position.x, y: position.y, z: position.z },
    size: itemTargetSize,
    scale: { x: scale.x, y: scale.y, z: scale.z },
    rotation: { x: euler.x, y: euler.y, z: euler.z },
  };
}

/**
 * @internal
 * Move a single element into the canvas (Frame) and apply the local transform while preserving the world transform.
 * @param item The element to be moved.
 * @param frameCompositionItem Composite elements on the canvas.
 * @param targetTransformInfo Local transform calculated by getItemTransformUnderParent
 */
export function moveItemToFrame (
  item: VFXItem,
  frameCompositionItem: VFXItem,
  targetTransformInfo: MoveItemTransformOptions,
): void {
  item.parentId = frameCompositionItem.getInstanceId();
  item.setParent(frameCompositionItem);

  if (targetTransformInfo.scale) {
    item.transform.setScale(targetTransformInfo.scale.x, targetTransformInfo.scale.y, targetTransformInfo.scale.z);
  }

  if (targetTransformInfo.position) {
    item.transform.setPosition(targetTransformInfo.position.x, targetTransformInfo.position.y, targetTransformInfo.position.z);
  }

  if (targetTransformInfo.size) {
    item.transform.setSize(targetTransformInfo.size.x, targetTransformInfo.size.y);
  }

  if (targetTransformInfo.rotation) {
    item.transform.setRotation(targetTransformInfo.rotation.x, targetTransformInfo.rotation.y, targetTransformInfo.rotation.z);
  }

  item.transform.updateLocalMatrix();
}

/**
 * @internal
 * Remove a single element from the canvas (Frame).
 * Write transform only when moving to the root (empty parentId); moving to an intermediate parent changes only parent-child relations.
 * @param item The element to be moved.
 * @param parentId The target parent ID (undefined when moving to the root).
 * @param parentItem Target the parent element.
 * @param targetTransformInfo Local transform calculated by getItemTransformUnderParent
 */
export function moveItemOutOfFrame (
  item: VFXItem,
  parentId: string | undefined,
  parentItem: VFXItem,
  targetTransformInfo: MoveItemTransformOptions,
): void {
  item.parentId = parentId;
  item.setParent(parentItem);

  if (targetTransformInfo.scale && (parentId == null || parentId === '')) {
    item.transform.setScale(targetTransformInfo.scale.x, targetTransformInfo.scale.y, targetTransformInfo.scale.z);
  }

  if (targetTransformInfo.position && (parentId == null || parentId === '')) {
    item.transform.setPosition(targetTransformInfo.position.x, targetTransformInfo.position.y, targetTransformInfo.position.z);
  }

  if (targetTransformInfo.size && (parentId == null || parentId === '')) {
    item.transform.setSize(targetTransformInfo.size.x, targetTransformInfo.size.y);
  }

  if (targetTransformInfo.rotation && (parentId == null || parentId === '')) {
    item.transform.setRotation(targetTransformInfo.rotation.x, targetTransformInfo.rotation.y, targetTransformInfo.rotation.z);
  }

  item.transform.updateLocalMatrix();
}

/**
 * @internal
 * Push the elements to the root node while preserving world transformations.
 * @param item To improve the element.
 * @param rootItem Synthesize the root element (composition.sceneRoot).
 * @returns Returns false if the operation completes successfully, otherwise returns true.
 */
export function moveItemToRoot (item: VFXItem, rootItem: VFXItem): boolean {
  const targetTransformInfo = getItemTransformUnderParent(item, rootItem);

  if (!targetTransformInfo) {
    return false;
  }
  moveItemOutOfFrame(item, undefined, rootItem, targetTransformInfo);

  return true;
}
