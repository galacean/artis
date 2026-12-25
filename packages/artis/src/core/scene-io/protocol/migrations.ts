import { getStandardJSON, spec } from '../../../shared';
import { getSceneComposition } from './composition-bindings';
import { SCENE_JSON_VERSION } from './types';

/** Import the boundary-normalized Effects scenario, preserving the input object. @param source The input scenario. */
export function normalizeSceneJSON (source: spec.JSONScene): spec.JSONScene {
  const copy = structuredClone(source);

  if (typeof copy?.version !== 'string') {
    throw new Error('[Scene IO] Missing JSON scene version.');
  }
  const legacy = copy.version !== SCENE_JSON_VERSION;

  if (legacy) {
    repairCompositionItems(copy);
  }
  const scene = legacy ? getStandardJSON(copy) : copy;

  if (scene.version !== SCENE_JSON_VERSION) {
    throw new Error(`[Scene IO] Unsupported JSON scene version: ${source.version}.`);
  }
  const main = getSceneComposition(scene);

  if (!main || !Array.isArray(scene.items) || !Array.isArray(scene.components)) {
    throw new Error('[Scene IO] A scene requires a main composition, items and components.');
  }
  scene.compositionId = main.id;
  scene.miscs ??= [];
  scene.images ??= [];
  scene.plugins ??= [];

  // Convert the Uint8Array of a geometric buffer to a Base64 string that can be written to JSON.
  for (const geometry of (scene.geometries ?? []) as (spec.GeometryData & { binaryData?: Uint8Array })[]) {
    if (geometry.binaryData instanceof Uint8Array) {
      let binary = '';

      for (let offset = 0; offset < geometry.binaryData.length; offset += 8192) {
        binary += String.fromCharCode(...geometry.binaryData.subarray(offset, offset + 8192));
      }
      geometry.buffer = btoa(binary);
      delete geometry.binaryData;
    }
  }

  return scene;
}

/** Assign composition items references to the corresponding CompositionComponent. @param scene Scene to normalize */
function repairCompositionItems (scene: spec.JSONScene): void {
  if (!/^3\.[4-6](?:\.|$)/.test(scene.version)) {
    return;
  }
  for (const component of scene.components ?? []) {
    if (component.dataType !== spec.DataType.CompositionComponent) {
      continue;
    }
    const composition: (spec.CompositionData & { items?: spec.DataPath[] }) | undefined =
      scene.compositions?.find(({ id }) => id === component.item?.id);

    if (composition) {
      const legacy: spec.ComponentData & { items?: spec.DataPath[] } = component;
      const refs = composition.components ??= [];

      if (!refs.some(ref => ref.id === component.id)) {
        refs.push({ id: component.id });
      }
      legacy.items ??= composition.items ?? [];
      delete composition.items;
    }
  }
}

/** Normalize the scene data in place. @param scene The scene to be normalized. */
export function fixStandardJSON (scene: spec.JSONScene): void {
  if (scene.version !== SCENE_JSON_VERSION) {
    const normalized = normalizeSceneJSON(scene);

    for (const key of Object.keys(scene)) {
      if (!Object.hasOwn(normalized, key)) {
        Reflect.deleteProperty(scene, key);
      }
    }
    Object.assign(scene, normalized);
  }
}
