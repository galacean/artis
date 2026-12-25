import type { SceneItemData } from '../../core/scene-io/protocol/types';
import { getSceneComposition } from '../../core/scene-io/protocol/composition-bindings';
import { getBasicScene } from '../../core/scene-io/protocol/scene-builders';
import { addItemInfoToScene } from '../../core/scene-io/protocol/item-operations';
import { addCompositionItemByComposition } from '../../core/scene-io/protocol/composition-operations';
import { spec, DEG2RAD, Matrix4, Vector2, Vector3, Quaternion, generateGUID } from '../../shared';

/**
 * Convert composition previewSize in pixels to world dimensions on the z=0 plane using camera parameters.
 *
 * @param camera Synthesize camera configuration. Fallback to artis defaults (z=8, fov=60, clipMode=1) if missing fields.
 * @param previewSize Composition preview [width, height] in pixels; only the aspect ratio participates in conversion
 * @returns World dimensions [width, height]
 */
function calcWorldSizeByCamera (camera: spec.CameraOptions | undefined, previewSize: Vector2): [number, number] {
  const viewMatrix = new Matrix4().compose(new Vector3(...(camera?.position ?? [0, 0, 8])), new Quaternion(), new Vector3(1, 1, 1)).invert();
  const projectMatrix = new Matrix4().perspective(
    (camera?.fov ?? 60) * DEG2RAD, previewSize.x / previewSize.y, camera?.near ?? 0.1, camera?.far ?? 40,
    (camera?.clipMode ?? spec.CameraClipMode.portrait) === spec.CameraClipMode.portrait,
  );
  const vpMatrix = new Matrix4().multiplyMatrices(projectMatrix, viewMatrix);
  const inverseVPMatrix = vpMatrix.clone().invert();
  const z = vpMatrix.projectPoint(new Vector3()).z;
  const start = new Vector3(0, 0, z).applyProjectionMatrix(inverseVPMatrix);
  const end = new Vector3(2, 2, z).applyProjectionMatrix(inverseVPMatrix);
  const xRatio = Math.abs(end.x - start.x) / previewSize.x;
  const yRatio = Math.abs(end.y - start.y) / previewSize.y;
  const sceneSize = previewSize.clone().multiply(new Vector2(xRatio, yRatio)).abs();

  return sceneSize.toArray();
}

/**
 * Wrap the scene in a pre-compiled Frame with a full viewport mask.
 * @param scene Original scene
 * @returns Masking Scene
 */
export function createMaskScene (scene: spec.JSONScene): spec.JSONScene {
  const mainComposition = getSceneComposition(scene)!;
  const previewSize: spec.vec2 = mainComposition.previewSize ?? [750, 1624];
  const camera = (mainComposition.camera ?? {
    fov: 60,
    far: 40,
    near: 0.1,
    clipMode: 1,
    position: [0, 0, 8],
    rotation: [0, 0, 0],
  });

  const maskScene: spec.JSONScene = getBasicScene(previewSize, '遮罩合成');

  maskScene.compositions[0].previewSize = previewSize;
  maskScene.compositions[0].camera = camera;

  const [worldW, worldH] = calcWorldSizeByCamera(camera, new Vector2(...previewSize));
  const frameComponentId = generateGUID();
  const maskFrameId = generateGUID();
  const maskFrameItem: SceneItemData = {
    id: maskFrameId,
    name: '主合成蒙版',
    dataType: spec.DataType.VFXItemData,
    type: spec.ItemType.null,
    components: [{ id: frameComponentId }],
    delay: 0,
    duration: 999,
    endBehavior: spec.EndBehavior.restart,
    renderLevel: spec.RenderLevel.BPlus,
    visible: true,
    transform: {
      position: { x: 0, y: 0, z: 0 },
      eulerHint: { x: 0, y: 0, z: 0 },
      size: { x: worldW, y: worldH },
      scale: { x: 1, y: 1, z: 1 },
      anchor: { x: 0, y: 0 },
    },
    content: {
      options: {
        startColor: [1, 1, 1, 1],
        __isSceneMaskFrame: true,
      },
    },
  };
  const frameComponent: spec.ComponentData = {
    id: frameComponentId,
    item: { id: maskFrameId },
    dataType: spec.DataType.FrameComponent,
  };

  addItemInfoToScene(maskScene, {
    item: maskFrameItem,
    components: [frameComponent],
    tracks: [],
    playableAssets: [],
  });

  const compositionItemId = generateGUID();

  addCompositionItemByComposition(maskScene, scene, compositionItemId, maskFrameId);
  const compositionItem = maskScene.items.find(item => item.id === compositionItemId);
  const compositionContent = compositionItem?.content as { options?: { __isSceneMaskFrame?: boolean } } | undefined;

  if (compositionContent?.options) {
    compositionContent.options.__isSceneMaskFrame = true;
  }

  return maskScene;
}
