import { spec, generateGUID, PlayerVersion } from '../../../shared';
import { SCENE_JSON_VERSION } from './types';
import type { SceneCompositionComponentData } from './types';

/**
 * Create a blank internal composition scene for Frame placeholders to reference.
 * @param size scene size [width, height]
 * @param name Scene name
 * @param compositionId Rebuild when keeping the refId consistent for placeholders.
 * @returns Synthesize the scene inside the frame.
 */
export function createFrameCompositionScene (size: spec.vec2, name: string, compositionId = generateGUID()): spec.JSONScene {
  const scene = createExportableScene(compositionId, name + '_inner', [...size], defaultCamera());

  scene.compositions[0].endBehavior = spec.EndBehavior.forward;

  return scene;
}

/**
 * Create an empty canvas scene.
 * @param viewSize Set the canvas size.
 * @param name Main synthesis name
 */
export function getBasicScene (viewSize = [750, 750], name = 'AI 设计师画布'): spec.JSONScene {
  const camera = { ...defaultCamera(), aspect: viewSize[0] / viewSize[1] };
  const scene = createExportableScene(generateGUID(), name, [viewSize[0], viewSize[1]], camera);

  scene.compositions[0].endBehavior = spec.EndBehavior.forward;

  return scene;
}

/** Return the standard canvas camera. */
function defaultCamera (): spec.CameraOptions {
  return { fov: 60, far: 40, near: 0.1, clipMode: 1, position: [0, 0, 8], rotation: [0, 0, 0] };
}

/**
 * Create a scene with a main synthesis and time axis.
 * @param compositionId Create a synthetic ID.
 * @param name Synthesize name
 * @param previewSize Preview dimensions
 * @param camera Configure the camera.
 */
export function createExportableScene (
  compositionId: string,
  name: string,
  previewSize: spec.vec2,
  camera: spec.CameraOptions,
): spec.JSONScene {
  const timeline: spec.TimelineAssetData = {
    id: generateGUID(),
    dataType: spec.DataType.TimelineAsset,
    tracks: [],
  };
  const composition: SceneCompositionComponentData = {
    id: generateGUID(),
    item: { id: compositionId },
    dataType: spec.DataType.CompositionComponent,
    timelineAsset: { id: timeline.id },
    sceneBindings: [],
  };

  return {
    version: SCENE_JSON_VERSION,
    type: 'ge',
    playerVersion: { web: PlayerVersion, native: '0.0.0' },
    compositionId,
    compositions: [{
      id: compositionId,
      name,
      duration: 999,
      startTime: 0,
      endBehavior: spec.EndBehavior.restart,
      previewSize,
      camera,
      components: [{ id: composition.id }],
      children: [],
    }],
    items: [],
    components: [composition],
    textures: [],
    images: [],
    videos: [],
    plugins: [],
    bins: [],
    materials: [],
    shaders: [],
    geometries: [],
    animations: [],
    miscs: [timeline],
  };
}
