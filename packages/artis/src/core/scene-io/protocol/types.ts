import type { spec } from '../../../shared';

/** Read/write Effects JSONScene format version for Scene IO. */
export const SCENE_JSON_VERSION = '3.9' as spec.JSONSceneVersion;

/** Read the synthesized reference at the top-level during runtime. */
export type SceneItemData = spec.VFXItemData & { refId?: string; visible?: boolean };

/** The members are held by CompositionData.children. */
export type SceneCompositionComponentData = Pick<spec.CompositionComponentData,
  'id' | 'dataType' | 'item' | 'timelineAsset' | 'sceneBindings'>;

/** Directly reference the fragment object, placing it in the miscs along with the playables in the sequence. */
export type SceneTrackData = Omit<spec.TrackAssetData, 'clips'> & { clips: spec.DataPath[] };
export type SceneClipData = spec.EffectsObjectData & {
  start: number;
  duration: number;
  endBehavior?: spec.EndBehavior;
};

/** Elements, their associated components, tracks, and resources can be written to JSONScene. */
export type ItemJSONInfo = {
  /** Element with JSON data */
  item: SceneItemData;
  /** Element dependencies on component data */
  components: spec.ComponentData[];
  /** The element's timeline axis. */
  tracks: SceneTrackData[];
  /** Elements that depend on playable resources. */
  playableAssets: spec.EffectsObjectData[];
  /** Elements that depend on Sprites or other resources are included in miscs along with the elements. */
  assets?: spec.EffectsObjectData[];
}

/**
 * Element transformation options
 */
export type MoveItemTransformOptions = {
  /** Target position. */
  position?: spec.Vector3Data;
  /** Target dimensions. */
  size?: spec.Vector2Data;
  /** Target scaling. */
  scale?: spec.Vector3Data;
  /** Target Euler angles. */
  rotation?: spec.Vector3Data;
}

/** A single GE DataPath or resource pool constraint cannot be resolved. */
export type SceneDataPathIssue = {
  /** Stable positioning in JSONScene. */
  path: string;
  /** Retrieve the target ID. */
  targetId: string;
  /** The target object pool should exist. */
  expectedPool: string;
  /** Identify the cause. */
  reason: 'missing' | 'duplicate';
}
