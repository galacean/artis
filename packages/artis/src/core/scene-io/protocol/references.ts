import { spec } from '../../../shared';
import type { SceneDataPathIssue, SceneItemData } from './types';

/** The `Effects` object is used to find resources from the effect scene pool. */
export const SCENE_OBJECT_POOLS = [
  'compositions', 'items', 'components', 'miscs', 'textures', 'images', 'videos', 'audios',
  'materials', 'shaders', 'geometries', 'animations', 'bins',
] as const;

type SceneObjectPool = typeof SCENE_OBJECT_POOLS[number];

const referencePools: Record<string, SceneObjectPool[]> = {
  'compositions.components': ['components'],
  'compositions.children': ['items'],
  'items.components': ['components'],
  'items.children': ['items'],
  'components.item': ['items', 'compositions'],
  'components.renderer.texture': ['textures'],
  'components.options.video': ['videos'],
  'components.options.audio': ['audios'],
  'textures.source': ['images', 'videos', 'audios'],
  'miscs.children': ['miscs'],
  'miscs.clips': ['miscs'],
  [spec.DataType.CompositionComponent + '.timelineAsset']: ['miscs'],
  [spec.DataType.CompositionComponent + '.sceneBindings.key']: ['miscs'],
  [spec.DataType.CompositionComponent + '.sceneBindings.value']: ['items'],
  [spec.DataType.SpriteComponent + '.sprite']: ['miscs'],
  [spec.DataType.Sprite + '.texture']: ['textures'],
  [spec.DataType.TimelineAsset + '.tracks']: ['miscs'],
};

/**
 * Iterate over references that only contain an ID, following the Effects rules.
 * @param value JSON data
 * @param visit Handle references.
 * @param path Get the current path.
 */
export function visitDataPaths (value: unknown, visit: (id: string, path: string) => void, path = ''): void {
  if (Array.isArray(value)) {
    value.forEach((child, index) => visitDataPaths(child, visit, path + '[' + index + ']'));
  } else if (value !== null && typeof value === 'object') {
    const fields = Object.entries(value);
    const id = (value as Partial<spec.DataPath>).id;

    if (typeof id === 'string' && fields.length === 1) {
      visit(id, path);

      return;
    }
    for (const [key, field] of fields) {
      visitDataPaths(field, visit, path ? path + '.' + key : key);
    }
  }
}

/**
 * Check for duplicate IDs and invalid DataPath, including plugin extensions.
 * @param scene Validate the scenario
 */
export function validateSceneDataPaths (scene: spec.JSONScene): SceneDataPathIssue[] {
  const issues: SceneDataPathIssue[] = [];
  const idsByPool = new Map<SceneObjectPool, Set<string>>();
  const allIds = new Set<string>();

  for (const pool of SCENE_OBJECT_POOLS) {
    const ids = new Set<string>();

    for (const { id } of scene[pool] ?? []) {
      if (id === undefined) {
        continue;
      }
      if (ids.has(id)) {
        issues.push({ path: pool + '[' + id + ']', targetId: id, expectedPool: pool, reason: 'duplicate' });
      }
      ids.add(id);
      allIds.add(id);
    }
    idsByPool.set(pool, ids);
  }

  /**
   * @param path "Reference path"
   * @param targetId "Reference ID"
   * @param pools Specify the target pool.
   */
  const check = (path: string, targetId: string, pools?: SceneObjectPool[]): void => {
    const exists = pools ? pools.some(pool => idsByPool.get(pool)?.has(targetId) === true) : allIds.has(targetId);

    if (!targetId || !exists) {
      issues.push({ path, targetId, expectedPool: pools?.join('|') ?? 'JSONScene object pools', reason: 'missing' });
    }
  };

  if (scene.compositionId != null && scene.compositionId !== '') {
    check('compositionId', scene.compositionId, ['compositions']);
  }
  for (const pool of SCENE_OBJECT_POOLS) {
    for (const data of scene[pool] ?? []) {
      const base = pool + '[' + (data.id ?? '') + ']';

      if (pool === 'items') {
        const { parentId, refId } = data as SceneItemData;

        if (parentId !== undefined) { check(base + '.parentId', parentId, ['items']); }
        if (refId !== undefined) { check(base + '.refId', refId, ['compositions']); }
      }
      const kind = 'dataType' in data ? data.dataType : undefined;

      for (const [key, value] of Object.entries(data)) {
        visitDataPaths(value, (id, path) => {
          const field = path.replace(/\[\d+\]/g, '');
          const target = referencePools[pool + '.' + field] ?? referencePools[kind + '.' + field];

          check(base + '.' + path, id, target);
        }, key);
      }
    }
  }
  for (const [key, value] of Object.entries(scene)) {
    if (!idsByPool.has(key as SceneObjectPool)) {
      visitDataPaths(value, (id, path) => check(path, id), key);
    }
  }

  return issues;
}

/** @param scene Validate the scenario */
export function assertSceneDataPaths (scene: spec.JSONScene): void {
  const issues = validateSceneDataPaths(scene);

  if (issues.length) {
    const details = issues.map(issue => issue.path + ' -> ' + (issue.targetId || '<empty>') + ' (' + issue.expectedPool + ')');

    throw new Error('[Scene IO] Invalid JSONScene DataPath: ' + details.join(', '));
  }
}
