/**
 * "unit test for JsonSceneSyncService"
 *
 * Verify that editing is written back to ArtisItem → activate SceneEntry.scene in-place update transform/content
 * Do not disrupt the timeline/track structure.
 */
import { it, vi, expect, describe } from 'vitest';
import { JsonSceneSyncService } from '../../../../src/core/service';
import { SceneEditorStore } from '../../../../src/core/store';
import { TextItem, FrameItem, GroupItem, SpriteItem, EffectsItem } from '../../../../src/core/item';
import type { ArtisItem } from '../../../../src/core/item';
import { writeArtisItemMetadata } from '../../../../src/core/scene-io';
import type { IOPlugin } from '../../../../src/core/plugin/io-plugin';
import type { Renderer } from '../../../../src/core/renderer';
import { createExportableScene, createNullItemJSON, addItemInfoToScene, extractSubCompositionToScene, validateSceneDataPaths } from '../../../../src/core/scene-io/protocol';
import { spec, Vector3 } from '../../../../src/shared';

/** Test the minimum JSON transform structure (a subset of `spec.TransformData`). */
interface JsonTransformFixture {
  position: { x: number; y: number; z: number };
  eulerHint?: { x: number; y: number; z: number };
  scale?: { x: number; y: number; z: number };
  size?: { x: number; y: number };
  anchor?: { x: number; y: number };
}

/** Test the minimum JSON item structure for an injection/assert (a subset of the observable subtree of the real type `spec.VFXItemData`). */
interface JsonItemFixture {
  refId?: string;
  id: string;
  name: string;
  dataType?: spec.DataType;
  type: spec.ItemType;
  components: JsonComponentFixture[];
  transform: JsonTransformFixture;
  visible?: boolean;
  /** Pre-compose the element reference (content.options.refId). */
  content?: { options?: { refId?: string } };
}

/** Test group for the simplest component structure (subset of `spec.ComponentData`). */
interface JsonComponentFixture {
  id: string;
  dataType?: spec.DataType;
  item?: { id: string };
  options?: { text?: string; fontSize?: number; fontFamily?: string };
}

/** Test the minimum `miscs` structure (a subset of `spec.EffectsObjectData`). */
interface JsonMiscFixture {
  id: string;
  dataType?: spec.DataType;
  children?: unknown[];
  clips?: unknown[];
  tracks?: unknown[];
}

/** Test the minimum composition structure (a subset of `spec.CompositionData`) for injection/assertion. */
interface JsonCompositionFixture {
  id: string;
  name: string;
  camera?: Partial<spec.CameraOptions>;
  duration?: number;
  endBehavior?: spec.EndBehavior;
  components?: unknown[];
  previewSize?: [number, number];
}

/** Test the minimum JSONScene structure; the real type is spec.JSONScene, converted to unknown as a boundary. */
interface SceneFixture {
  version: spec.JSONSceneVersion;
  compositionId?: string;
  items: JsonItemFixture[];
  components: JsonComponentFixture[];
  miscs: JsonMiscFixture[];
  compositions: JsonCompositionFixture[];
  images?: unknown[];
  textures?: unknown[];
  fonts?: spec.FontDefine[];
}

/**
 * Build a minimal JSONScene containing only specified runtime items.
 *
 * @param items Write the runtime data of the scene into the scene.
 */
function makeScene (items: JsonItemFixture[]): SceneFixture {
  return {
    version: '3.0',
    items,
    components: [],
    miscs: [],
  } as unknown as SceneFixture;
}

/**
 * Construct a `Sprite` JSON element with the specified transformation.
 *
 * @param id Element ID.
 * @param transform - Runtime transformations in the scene.
 */
function makeSpriteJson (id: string, transform: JsonTransformFixture): JsonItemFixture {
  return {
    id,
    name: id,
    dataType: spec.DataType.VFXItemData,
    type: spec.ItemType.sprite,
    components: [],
    transform,
    visible: true,
  };
}

/**
 * Construct and activate a SceneEditorStore holding a specified JSONScene.
 *
 * @param scene - Write the scenario where the service writes the returned object to itself.
 */
function makeActiveStoreWithScene (scene: SceneFixture): SceneEditorStore {
  const jsonScene = scene as unknown as spec.JSONScene;
  const store = new SceneEditorStore();

  store.addScene({ id: 's1', scene: jsonScene, items: [], source: 'origin', contentSize: [100, 100] });
  store.setActiveScene('s1');
  // This group test observes the internal scenario held by the synchronous service; the public `add/get` operations are isolated and covered by regression tests.
  store.getMutableEntry('s1')!.scene = jsonScene;

  return store;
}

/**
 * Construct a JsonSceneSyncService connected to the specified scene storage.
 *
 * @param store - Provide storage for activated scenes.
 */
function makeSync (store: SceneEditorStore, renderer: Renderer = {} as unknown as Renderer): JsonSceneSyncService {
  return new JsonSceneSyncService({
    store,
    renderer,
  });
}

describe('JsonSceneSyncService - selective scene patches', () => {
  it('删除按 definition ID 清理 JSON，恢复后可再次删除且保留未托管元素', () => {
    const scene = createExportableScene('main', 'Main', [100, 100], {} as spec.CameraOptions);

    addItemInfoToScene(scene, createNullItemJSON('definition-item', 'Editable', new Vector3()));
    addItemInfoToScene(scene, createNullItemJSON('native-only', 'Native', new Vector3()));
    const nativeTrackIds = scene.miscs.map(asset => asset.id);
    const store = makeActiveStoreWithScene(scene as unknown as SceneFixture);
    const item = new GroupItem({ id: 'runtime-item', name: 'Editable', children: [] });
    const runtime = { getInstanceId: () => item.vfxItemId, definition: { id: 'definition-item' } };
    let runtimeItems = [runtime];
    const sync = makeSync(store, { player: { getCompositions: () => [{ items: runtimeItems }] } } as unknown as Renderer);

    sync.captureBaseline(scene, [item]);
    runtimeItems = [];
    sync.syncDirty([]);
    expect(scene.items.map(value => value.id)).toEqual(['native-only']);
    expect(scene.miscs.length).toBeLessThan(nativeTrackIds.length);
    expect(validateSceneDataPaths(scene)).toEqual([]);

    sync.syncDirty([item]);
    expect(scene.items.map(value => value.name)).toEqual(['Native', 'Editable']);
    expect(validateSceneDataPaths(scene)).toEqual([]);
    sync.syncDirty([]);
    expect(scene.items.map(value => value.id)).toEqual(['native-only']);
    expect(validateSceneDataPaths(scene)).toEqual([]);
  });

  it('改名保留未编辑的初始变换，重设父节点时更新 children 和 parentId', () => {
    const scene = createExportableScene('main', 'Main', [100, 100], {
      fov: 60, far: 40, near: 0.1, clipMode: 1, position: [0, 0, 8], rotation: [0, 0, 0],
    });
    const parent = new GroupItem({ id: 'parent', name: 'parent', children: [] });
    const item = new GroupItem({ id: 'child', name: 'child', children: [] });
    const original = createNullItemJSON('child', 'child', new Vector3(5, 6, 0));

    addItemInfoToScene(scene, createNullItemJSON('parent', 'parent', new Vector3()));
    addItemInfoToScene(scene, original);
    const store = makeActiveStoreWithScene(scene as unknown as SceneFixture);
    const sync = makeSync(store);

    sync.captureBaseline(scene, [parent, item]);
    item.name = 'renamed';
    sync.syncDirty([parent, item]);

    expect(original.item.name).toBe('renamed');
    expect(original.item.transform?.position).toEqual({ x: 5, y: 6, z: 0 });

    item.parentId = parent.id;
    sync.syncDirty([item, parent]);

    expect(original.item.parentId).toBe(parent.id);
    expect(scene.items[0].children).toEqual([{ id: item.id }]);
    expect(scene.compositions[0].children).toEqual([{ id: parent.id }]);
    expect(validateSceneDataPaths(scene)).toEqual([]);
  });
});

describe('JsonSceneSyncService - transform 回写', () => {
  it('应把 ArtisItem 的 position/rotation/scale/size 回写到 JSON item', () => {
    const scene = makeScene([makeSpriteJson('sp1', {
      position: { x: 0, y: 0, z: 0 },
      eulerHint: { x: 0, y: 0, z: 0 },
      size: { x: 10, y: 10 },
      scale: { x: 1, y: 1, z: 1 },
      anchor: { x: 0, y: 0 },
    })]);
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);

    const item = new SpriteItem({ id: 'sp1', name: 'sp1', isCoreEditable: true, property: {
      position: [50, 60], rotation: [0, 0, 0.5], scale: [2, 3], width: 100, height: 80, image: '',
    } });

    sync.syncDirty([item]);

    const jsonItem = scene.items[0];

    expect(jsonItem.transform.position).toEqual({ x: 50, y: 60, z: 0 });
    expect(jsonItem.transform.eulerHint).toEqual({ x: 0, y: 0, z: 0.5 });
    expect(jsonItem.transform.scale).toEqual({ x: 2, y: 3, z: 1 });
    expect(jsonItem.transform.size).toEqual({ x: 100, y: 80 });
  });

  it('SceneArtis 通过 Player definition ID 回写原 JSON item，不重复插入', () => {
    const jsonItem = makeSpriteJson('definition-id', {
      position: { x: 0, y: 0, z: 0 },
      eulerHint: { x: 0, y: 0, z: 0 },
      size: { x: 10, y: 10 },
      scale: { x: 1, y: 1, z: 1 },
      anchor: { x: 0, y: 0 },
    });
    const scene = makeScene([jsonItem]);
    const store = makeActiveStoreWithScene(scene);
    const runtimeItem = {
      children: [],
      definition: { id: 'definition-id' },
      getComponent: () => undefined,
      getInstanceId: () => 'runtime-id',
      transform: {
        position: { x: 1.25, y: 2.5, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        getRotation: () => ({ x: 0, y: 0, z: 0 }),
        scale: { x: 1, y: 1, z: 1 },
        size: { x: 2, y: 3 },
      },
    };
    const sync = makeSync(store, {
      player: { getCompositions: () => [{ items: [runtimeItem] }] },
    } as unknown as Renderer);
    const item = new SpriteItem({
      id: 'runtime-id',
      vfxItemId: 'runtime-id',
      name: 'sprite',
      isCoreEditable: true,
      property: {
        position: [50, 60], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 80, image: '',
      },
    });

    sync.syncDirty([item]);

    expect(scene.items).toHaveLength(1);
    expect(jsonItem.transform.position).toEqual({ x: 1.25, y: 2.5, z: 0 });
  });

  it('JSON 中不存在的 item id 应 insert 为新 item（F1：会话内新建元素持久化）', () => {
    const scene = makeScene([makeSpriteJson('sp1', { position: { x: 0, y: 0, z: 0 } })]);
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);

    const item = new SpriteItem({ id: 'missing', name: 'missing', isCoreEditable: true, property: {
      position: [1, 1], rotation: [0, 0, 0], scale: [1, 1], width: 1, height: 1, image: '',
    } });

    expect(() => sync.syncDirty([item])).not.toThrow();
    expect(scene.items).toHaveLength(2);
    expect(scene.items[0].id).toBe('sp1');
    expect(scene.items[0].transform.position.x).toBe(0);
    expect(scene.items[1].id).toBe('missing');
    expect(scene.items[1].transform.position.x).toBe(1);
  });

  it('无激活场景时应安全返回', () => {
    const store = new SceneEditorStore();
    const sync = makeSync(store);
    const item = new SpriteItem({ id: 'sp1', name: 'sp1', isCoreEditable: true, property: {
      position: [1, 1], rotation: [0, 0, 0], scale: [1, 1], width: 1, height: 1, image: '',
    } });

    expect(() => sync.syncDirty([item])).not.toThrow();
  });

  it('内容未变化时不应标记 scene dirty，真实变化只标记一次', () => {
    const jsonItem = makeSpriteJson('t-idempotent', {
      position: { x: 0, y: 0, z: 0 }, eulerHint: { x: 0, y: 0, z: 0 },
      size: { x: 100, y: 60 }, scale: { x: 1, y: 1, z: 1 }, anchor: { x: 0, y: 0 },
    });

    jsonItem.type = spec.ItemType.text;
    jsonItem.components = [{ id: 'tc-idempotent' }];
    const scene = makeScene([jsonItem]);

    scene.components = [{
      id: 'tc-idempotent',
      dataType: spec.DataType.TextComponent,
      item: { id: 't-idempotent' },
      options: { text: 'same', fontSize: 20, fontFamily: 'sans-serif' },
    }];
    const store = makeActiveStoreWithScene(scene);
    const onMutate = vi.fn();

    store.on('sceneDataMutate', onMutate);
    const sync = makeSync(store);
    const item = new TextItem({ id: 't-idempotent', name: 't-idempotent', isCoreEditable: true, property: {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 60,
      text: 'same', fontSize: 20, fontFamily: 'sans-serif',
    } });

    writeArtisItemMetadata(item, jsonItem as unknown as spec.VFXItemData);

    // The first synchronization fills missing default projection fields; the second must be a no-op.
    sync.syncDirty([item]);
    onMutate.mockClear();
    sync.syncDirty([item]);
    expect(onMutate).not.toHaveBeenCalled();

    item.property.text = 'changed';
    sync.syncDirty([item]);
    expect(onMutate).toHaveBeenCalledTimes(1);
    expect(scene.components[0].options?.text).toBe('changed');
    expect(jsonItem.components).toEqual([{ id: 'tc-idempotent' }]);
  });
});

describe('JsonSceneSyncService - 不破坏动画结构', () => {
  it('应保留 JSON item 上的 timeline/miscs 等动画字段不动', () => {
    const jsonItem = makeSpriteJson('sp1', {
      position: { x: 0, y: 0, z: 0 },
      eulerHint: { x: 0, y: 0, z: 0 },
      size: { x: 10, y: 10 },
      scale: { x: 1, y: 1, z: 1 },
      anchor: { x: 0, y: 0 },
    });

    jsonItem.components = [{ id: 'comp1', dataType: spec.DataType.SpriteComponent, item: { id: 'sp1' } }];
    const timelineMisc = { id: 'track1', dataType: spec.DataType.ObjectBindingTrack, children: [], clips: [] };
    const scene = makeScene([jsonItem]);

    scene.miscs = [timelineMisc];

    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);
    const item = new SpriteItem({ id: 'sp1', name: 'sp1', isCoreEditable: true, property: {
      position: [9, 9], rotation: [0, 0, 0], scale: [1, 1], width: 20, height: 20, image: '',
    } });

    sync.syncDirty([item]);

    expect(jsonItem.transform.position.x).toBe(9);
    expect(scene.miscs[0]).toBe(timelineMisc);
    expect(jsonItem.components[0].dataType).toBe(spec.DataType.SpriteComponent);
  });
});

describe('JsonSceneSyncService - 文本 content 回写', () => {
  it('应回写 TextComponent 的 text/fontSize/fontFamily', () => {
    const jsonItem = makeSpriteJson('t1', {
      position: { x: 0, y: 0, z: 0 }, eulerHint: { x: 0, y: 0, z: 0 },
      size: { x: 100, y: 60 }, scale: { x: 1, y: 1, z: 1 }, anchor: { x: 0, y: 0 },
    });

    jsonItem.type = spec.ItemType.text;
    jsonItem.components = [{
      id: 'tc1',
      dataType: spec.DataType.TextComponent,
      item: { id: 't1' },
      options: { text: 'old', fontSize: 20, fontFamily: 'serif' },
    }];
    const scene = makeScene([jsonItem]);
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);

    const item = new TextItem({ id: 't1', name: 't1', isCoreEditable: true, property: {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 60,
      text: 'new text', fontSize: 48, fontFamily: 'sans-serif',
    } });

    sync.syncDirty([item]);

    const textComp = jsonItem.components[0];

    expect(textComp.options?.text).toBe('new text');
    expect(textComp.options?.fontSize).toBe(48);
    expect(textComp.options?.fontFamily).toBe('sans-serif');
  });

  it('非 TEXT 类型不应回写 text content', () => {
    const jsonItem = makeSpriteJson('sp1', {
      position: { x: 0, y: 0, z: 0 }, eulerHint: { x: 0, y: 0, z: 0 },
      size: { x: 10, y: 10 }, scale: { x: 1, y: 1, z: 1 }, anchor: { x: 0, y: 0 },
    });
    const scene = makeScene([jsonItem]);
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);
    const item = new SpriteItem({ id: 'sp1', name: 'sp1', isCoreEditable: true, property: {
      position: [5, 5], rotation: [0, 0, 0], scale: [1, 1], width: 10, height: 10, image: 'x',
    } });

    expect(() => sync.syncDirty([item])).not.toThrow();
  });
});

describe('JsonSceneSyncService - F1 新建元素 insert', () => {
  it('新建 GROUP 元素经 syncDirty 后 insert 为 null item（id/transform 落盘）', () => {
    const scene = makeScene([]);
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);
    const item = new GroupItem({ id: 'g-new', name: 'g', isCoreEditable: true, children: [], property: {
      position: [7, 8], rotation: [0, 0, 0], scale: [1, 1], width: 10, height: 10,
    } });

    sync.syncDirty([item]);

    expect(scene.items).toHaveLength(1);
    expect(scene.items[0].id).toBe('g-new');
    expect(scene.items[0].type).toBe(spec.ItemType.null);
    expect(scene.items[0].transform.position).toEqual({ x: 7, y: 8, z: 0 });
  });

  it('新建 TEXT 元素 insert 时携带 text component（text/fontSize/fontFamily）', () => {
    const scene = makeScene([]);
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);
    const item = new TextItem({ id: 't-new', name: 't', isCoreEditable: true, property: {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 50, height: 50,
      text: 'hi', fontSize: 30, fontFamily: 'sans',
    } });

    sync.syncDirty([item]);

    const inserted = scene.items[0];

    expect(inserted.type).toBe(spec.ItemType.text);
    expect(inserted.components).toEqual([{ id: 't-new_text' }]);
    const textComp = scene.components.find(c => c.dataType === spec.DataType.TextComponent);

    expect(textComp).toBeTruthy();
    expect(textComp?.options?.text).toBe('hi');
    expect(textComp?.options?.fontSize).toBe(30);
  });

  it('syncDirty 批量 insert 多个新元素', () => {
    const scene = makeScene([]);
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);
    const g = new GroupItem({ id: 'g1', name: 'g', isCoreEditable: true, children: [], property: { position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 1, height: 1 } });
    const t = new TextItem({ id: 't1', name: 't', isCoreEditable: true, property: { position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 1, height: 1, text: '', fontSize: 20, fontFamily: '' } });

    sync.syncDirty([g, t]);

    expect(scene.items).toHaveLength(2);
    expect(scene.items.map(i => i.id)).toEqual(['g1', 't1']);
  });

  it('已存在元素走 update 不重复 insert', () => {
    const existing = makeSpriteJson('sp1', {
      position: { x: 0, y: 0, z: 0 }, eulerHint: { x: 0, y: 0, z: 0 },
      size: { x: 10, y: 10 }, scale: { x: 1, y: 1, z: 1 }, anchor: { x: 0, y: 0 },
    });
    const scene = makeScene([existing]);
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);
    const item = new SpriteItem({ id: 'sp1', name: 'sp1', isCoreEditable: true, property: {
      position: [99, 88], rotation: [0, 0, 0], scale: [1, 1], width: 10, height: 10, image: '',
    } });

    sync.syncDirty([item]);

    expect(scene.items).toHaveLength(1);
    expect(scene.items[0].transform.position).toEqual({ x: 99, y: 88, z: 0 });
  });
});

describe('JsonSceneSyncService - F1b IOPlugin 含资源联动', () => {
  /** Construct a mock IOPlugin that returns a JSON fragment containing resources. */
  function makeMockIOPlugin (id: string, fonts: spec.FontDefine[] = []) {
    return {
      serializeItemWithAssets: vi.fn(() => ({
        item: { id, type: spec.ItemType.sprite, components: [{ id: `${id}-comp` }], transform: { position: { x: 1, y: 2, z: 0 } } },
        components: [{ id: `${id}-comp`, dataType: spec.DataType.SpriteComponent, item: { id } }],
        images: [{ id: `${id}-img`, url: 'https://example.com/x.png', renderLevel: spec.RenderLevel.BPlus }],
        videos: [],
        textures: [{ id: `${id}-tex`, source: { id: `${id}-img` }, flipY: true, dataType: spec.DataType.Texture }],
        fonts,
      tracks: [],
      playableAssets: [],
      })),
    } as unknown as IOPlugin;
  }

  function makeServiceWithIOPlugin (scene: SceneFixture, ioPlugin?: IOPlugin) {
    const store = makeActiveStoreWithScene(scene);
    const sync = new JsonSceneSyncService({ store, renderer: {} as unknown as Renderer });

    if (ioPlugin) {
      sync.setIOPlugin(ioPlugin);
    }

    return sync;
  }

  it('注入 IOPlugin 后新建 sprite insert 联动并入 items/components/images/textures', () => {
    const scene = makeScene([]);
    const sync = makeServiceWithIOPlugin(scene, makeMockIOPlugin('sp-new'));
    const item = new SpriteItem({ id: 'sp-new', name: 'sp', isCoreEditable: true, property: {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 10, height: 10, image: '',
    } });

    sync.syncDirty([item]);

    expect(scene.items).toHaveLength(1);
    expect(scene.items[0].id).toBe('sp-new');
    expect(scene.components).toContainEqual(expect.objectContaining({ id: 'sp-new-comp', dataType: spec.DataType.SpriteComponent }));
    expect(scene.images).toContainEqual(expect.objectContaining({ id: 'sp-new-img' }));
    expect(scene.textures).toContainEqual(expect.objectContaining({ id: 'sp-new-tex' }));
  });

  it('插入元素时并入字体资源并按 fontFamily 去重', () => {
    const scene = makeScene([]);

    scene.fonts = [{ fontFamily: 'Existing Font', fontURL: 'existing.woff2' }];
    const ioPlugin = makeMockIOPlugin('sp-font', [
      { fontFamily: 'Existing Font', fontURL: 'replacement.woff2' },
      { fontFamily: 'New Font', fontURL: 'new.woff2' },
    ]);
    const sync = makeServiceWithIOPlugin(scene, ioPlugin);
    const item = new SpriteItem({ id: 'sp-font', name: 'sp', isCoreEditable: true, property: {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 10, height: 10, image: '',
    } });

    sync.syncDirty([item]);

    expect(scene.fonts).toEqual([
      { fontFamily: 'Existing Font', fontURL: 'existing.woff2' },
      { fontFamily: 'New Font', fontURL: 'new.woff2' },
    ]);
  });

  it('未注入 IOPlugin 时降级单体骨架（无 resources，仍记录元素结构）', () => {
    const scene = makeScene([]);
    const sync = makeServiceWithIOPlugin(scene);
    const item = new SpriteItem({ id: 'sp-fallback', name: 'sp', isCoreEditable: true, property: {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 10, height: 10, image: '',
    } });

    sync.syncDirty([item]);

    expect(scene.items).toHaveLength(1);
    expect(scene.items[0].id).toBe('sp-fallback');
    expect(scene.components ?? []).toHaveLength(0);
    expect(scene.images ?? []).toHaveLength(0);
  });

  it('IOPlugin 返回 undefined（元素不支持序列化）时降级单体', () => {
    const scene = makeScene([]);
    const ioPlugin = { serializeItemWithAssets: vi.fn(() => undefined) } as unknown as IOPlugin;
    const sync = makeServiceWithIOPlugin(scene, ioPlugin);
    const item = new GroupItem({ id: 'g-fallback', name: 'g', isCoreEditable: true, children: [], property: {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 1, height: 1,
    } }) as unknown as ArtisItem;

    sync.syncDirty([item]);

    expect(scene.items).toHaveLength(1);
    expect(scene.items[0].id).toBe('g-fallback');
    expect(scene.items[0].type).toBe(spec.ItemType.null);
  });

  it('已存在元素不触发 serializeItemWithAssets（走 update）', () => {
    const existing = makeSpriteJson('sp1', {
      position: { x: 0, y: 0, z: 0 }, eulerHint: { x: 0, y: 0, z: 0 },
      size: { x: 10, y: 10 }, scale: { x: 1, y: 1, z: 1 }, anchor: { x: 0, y: 0 },
    });
    const scene = makeScene([existing]);
    const mock = makeMockIOPlugin('sp1');
    const sync = makeServiceWithIOPlugin(scene, mock);
    const item = new SpriteItem({ id: 'sp1', name: 'sp1', isCoreEditable: true, property: {
      position: [9, 9], rotation: [0, 0, 0], scale: [1, 1], width: 10, height: 10, image: '',
    } });

    sync.syncDirty([item]);

    expect(scene.items).toHaveLength(1);
    expect((mock.serializeItemWithAssets)).not.toHaveBeenCalled();
    expect(scene.items[0].transform.position).toEqual({ x: 9, y: 9, z: 0 });
  });
});

describe('JsonSceneSyncService - F1c frame 子预合成 embed', () => {
  function makeFrame (id: string, subCompId: string): FrameItem {
    const frame = new FrameItem({ id, name: id, isCoreEditable: true, children: [], property: {
      position: [10, 20], rotation: [0, 0, 0], scale: [1, 1], width: 300, height: 200,
    } });

    frame.subCompositionItemId = subCompId;

    return frame;
  }

  it('新建 FRAME insert：placeholder item 为 composition 类型且 refId=subCompositionItemId', () => {
    const scene = makeScene([]);
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);
    const frame = makeFrame('frame-1', 'sub-comp-1');

    sync.syncDirty([frame]);

    expect(scene.items).toHaveLength(1);
    const placeholder = scene.items[0];

    expect(placeholder.id).toBe('frame-1');
    expect(placeholder.type).toBe(spec.ItemType.composition);
    expect(placeholder.refId).toBe('sub-comp-1');
    expect(placeholder.transform.size).toEqual({ x: 300, y: 200 });
  });

  it('insert 后主 scene.compositions 增子 composition 条目（id=subCompositionItemId）', () => {
    const scene = makeScene([]);

    scene.compositions = [{ id: 'main', name: 'Main', camera: {} }];
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);

    sync.syncDirty([makeFrame('frame-1', 'sub-comp-1')]);

    const comps = scene.compositions;

    expect(comps.some(c => c.id === 'sub-comp-1')).toBe(true);
    const sub = comps.find(c => c.id === 'sub-comp-1');

    expect(sub?.previewSize).toEqual([300, 200]);
  });

  it('子预合成关联的 CompositionComponent/TimelineAsset 一并入主 scene', () => {
    const scene = makeScene([]);

    scene.compositions = [{ id: 'main', name: 'Main', camera: {} }];
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);

    sync.syncDirty([makeFrame('frame-1', 'sub-comp-1')]);

    const comp = scene.components.find(c =>
      c.dataType === spec.DataType.CompositionComponent && c.item?.id === 'sub-comp-1');

    expect(comp).toBeTruthy();
    const hasTimeline = scene.miscs?.some(m => m.dataType === spec.DataType.TimelineAsset);

    expect(hasTimeline).toBe(true);
  });

  it('二次回写不重复 merge 子 composition（去重）', () => {
    const scene = makeScene([]);

    scene.compositions = [{ id: 'main', name: 'Main', camera: {} }];
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);
    const frame = makeFrame('frame-1', 'sub-comp-1');

    sync.syncDirty([frame]);
    sync.syncDirty([frame]);

    const subCount = scene.compositions.filter(c => c.id === 'sub-comp-1').length;

    expect(subCount).toBe(1);
    expect(scene.items.filter(i => i.id === 'frame-1')).toHaveLength(1);
  });

  it('无 subCompositionItemId 时降级单体骨架', () => {
    const scene = makeScene([]);
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);
    const frame = new FrameItem({ id: 'frame-bad', name: 'f', isCoreEditable: true, children: [], property: {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 10, height: 10,
    } });

    sync.syncDirty([frame]);

    expect(scene.items).toHaveLength(1);
    expect(scene.items[0].id).toBe('frame-bad');
    expect((scene.compositions ?? []).some(c => c.name === 'f_inner')).toBe(false);
  });
});

describe('JsonSceneSyncService - F1c effects 子预合成 embed', () => {
  /** Construct an effects sub-precomposition scene (with compositionId + compositions + sub-elements). */
  function makeEffectsScene (compId: string): SceneFixture {
    return {
      version: spec.JSONSceneVersion['3_6'],
      compositionId: compId,
      compositions: [{ id: compId, name: 'fx_inner', duration: 999, endBehavior: spec.EndBehavior.restart, camera: { fov: 60, far: 40, near: 0.1, clipMode: 1, position: [0, 0, 8], rotation: [0, 0, 0] }, components: [] }],
      components: [{ id: `${compId}-comp`, dataType: spec.DataType.CompositionComponent, item: { id: compId }, timelineAsset: { id: `${compId}-tl` }, items: [], sceneBindings: [] }],
      items: [],
      miscs: [{ id: `${compId}-tl`, dataType: spec.DataType.TimelineAsset, tracks: [] }],
      images: [], videos: [], textures: [], shaders: [], materials: [], geometries: [], animations: [], plugins: [], bins: [],
    } as unknown as SceneFixture;
  }

  function makeEffects (id: string, scene: SceneFixture): EffectsItem {
    const item = new EffectsItem({ id, name: id, isCoreEditable: true, property: {
      position: [5, 5], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 100, effects: 'https://example.com/fx.json',
    } });

    item.effectsScene = scene as unknown as spec.JSONScene;

    return item;
  }

  it('新建 EFFECTS insert：placeholder composition item 且 refId=effectsScene.compositionId', () => {
    const scene = makeScene([]);

    scene.compositions = [{ id: 'main', name: 'Main', camera: {} }];
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);
    const fxScene = makeEffectsScene('fx-comp-1');

    sync.syncDirty([makeEffects('fx-1', fxScene)]);

    const placeholder = scene.items[0];

    expect(placeholder.id).toBe('fx-1');
    expect(placeholder.type).toBe(spec.ItemType.composition);
    expect(placeholder.refId).toBe('fx-comp-1');
  });

  it('insert 后主 scene.compositions 增 effects 子 composition（id=fx-comp-1）', () => {
    const scene = makeScene([]);

    scene.compositions = [{ id: 'main', name: 'Main', camera: {} }];
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);

    sync.syncDirty([makeEffects('fx-1', makeEffectsScene('fx-comp-1'))]);

    const comps = scene.compositions;

    expect(comps.some(c => c.id === 'fx-comp-1')).toBe(true);
  });

  it('effects 子预合成的 CompositionComponent/TimelineAsset 联动并入主 scene', () => {
    const scene = makeScene([]);

    scene.compositions = [{ id: 'main', name: 'Main', camera: {} }];
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);

    sync.syncDirty([makeEffects('fx-1', makeEffectsScene('fx-comp-1'))]);

    const comp = scene.components.find(c =>
      c.dataType === spec.DataType.CompositionComponent && c.item?.id === 'fx-comp-1');

    expect(comp).toBeTruthy();
    expect((scene.miscs ?? []).some(m => m.id === 'fx-comp-1-tl')).toBe(true);
  });

  it('二次回写不重复 merge effects 子 composition（去重）', () => {
    const scene = makeScene([]);

    scene.compositions = [{ id: 'main', name: 'Main', camera: {} }];
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);
    const fx = makeEffects('fx-1', makeEffectsScene('fx-comp-1'));

    sync.syncDirty([fx]);
    sync.syncDirty([fx]);

    const subCount = scene.compositions.filter(c => c.id === 'fx-comp-1').length;

    expect(subCount).toBe(1);
    expect(scene.items.filter(i => i.id === 'fx-1')).toHaveLength(1);
  });

  it('无 effectsScene（fetch 失败/未加载完）时降级单体骨架', () => {
    const scene = makeScene([]);

    scene.compositions = [{ id: 'main', name: 'Main', camera: {} }];
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);
    const fx = new EffectsItem({ id: 'fx-bad', name: 'fx', isCoreEditable: true, property: {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 10, height: 10, effects: 'bad.json',
    } });

    sync.syncDirty([fx]);

    expect(scene.items).toHaveLength(1);
    expect(scene.items[0].id).toBe('fx-bad');
    expect((scene.compositions ?? []).some(c => c.id === 'fx-comp-1')).toBe(false);
  });
});

/**
 * Self-correcting feedback loop verification for reload (proof of concept for the closest reload structure to the actual reload mechanism):
 * Composition items created by insert must be consumable by extractSubCompositionToScene, the inverse of embed,
 * Complete rollback - if the insert refId/comp/comp is correct, extract must hit and be structurally complete.
 * This condition is necessary for "exporting JSON → re-interpretation" when Players can find child compositions by refId.
 */
describe('JsonSceneSyncService - F1c insert→extract reload 自洽闭环', () => {
  /** The scene loaded from the real source contains a complete resource array; the makeScene function is too simplistic, this version is a complete update. */
  function makeFullScene (): SceneFixture {
    return {
      version: spec.JSONSceneVersion['3_6'],
      compositionId: 'main',
      compositions: [{ id: 'main', name: 'Main', duration: 999, endBehavior: spec.EndBehavior.restart, camera: { fov: 60, far: 40, near: 0.1, clipMode: 1, position: [0, 0, 8], rotation: [0, 0, 0] }, components: [] }],
      components: [],
      items: [],
      miscs: [],
      images: [],
      videos: [],
      textures: [],
      shaders: [],
      materials: [],
      geometries: [],
      animations: [],
      plugins: [],
      bins: [],
    } as unknown as SceneFixture;
  }

  it('frame insert 后可被 extractSubCompositionToScene 抽回完整子预合成', () => {
    const scene = makeFullScene();
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);
    const frame = new FrameItem({ id: 'frame-rt', name: 'rt', isCoreEditable: true, children: [], property: {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 400, height: 300,
    } });

    frame.subCompositionItemId = 'sub-rt';

    sync.syncDirty([frame]);

    const extracted = extractSubCompositionToScene(scene as unknown as spec.JSONScene, 'frame-rt');

    expect(extracted).toBeTruthy();
    expect(extracted!.compositionId).toBe('sub-rt');
    expect(extracted!.compositions.some(c => c.id === 'sub-rt')).toBe(true);
    expect(extracted!.components.some(c =>
      c.dataType === spec.DataType.CompositionComponent && c.item?.id === 'sub-rt')).toBe(true);
  });

  it('effects insert 后可被 extractSubCompositionToScene 抽回完整子预合成', () => {
    const scene = makeFullScene();
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);
    const fxScene: SceneFixture = {
      version: spec.JSONSceneVersion['3_6'],
      compositionId: 'fx-rt-comp',
      compositions: [{ id: 'fx-rt-comp', name: 'fx_inner', duration: 999, endBehavior: spec.EndBehavior.restart, camera: { fov: 60, far: 40, near: 0.1, clipMode: 1, position: [0, 0, 8], rotation: [0, 0, 0] }, components: [] }],
      components: [{ id: 'fx-rt-comp-comp', dataType: spec.DataType.CompositionComponent, item: { id: 'fx-rt-comp' }, timelineAsset: { id: 'fx-rt-tl' }, items: [], sceneBindings: [] }],
      items: [],
      miscs: [{ id: 'fx-rt-tl', dataType: spec.DataType.TimelineAsset, tracks: [] }],
      images: [], videos: [], textures: [], shaders: [], materials: [], geometries: [], animations: [], plugins: [], bins: [],
    } as unknown as SceneFixture;
    const fx = new EffectsItem({ id: 'fx-rt', name: 'fx', isCoreEditable: true, property: {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 100, effects: 'fx.json',
    } });

    fx.effectsScene = fxScene as unknown as spec.JSONScene;

    sync.syncDirty([fx]);

    const extracted = extractSubCompositionToScene(scene as unknown as spec.JSONScene, 'fx-rt');

    expect(extracted).toBeTruthy();
    expect(extracted!.compositionId).toBe('fx-rt-comp');
    expect(extracted!.compositions.some(c => c.id === 'fx-rt-comp')).toBe(true);
  });

  it('reload 后二次回写走 update 不重复 insert（findJSONItem 命中已 insert 的元素）', () => {
    const scene = makeScene([]);

    scene.compositions = [{ id: 'main', name: 'Main', camera: {} }];
    const store = makeActiveStoreWithScene(scene);
    const sync = makeSync(store);
    const frame = new FrameItem({ id: 'frame-dbl', name: 'd', isCoreEditable: true, children: [], property: {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 10, height: 10,
    } });

    frame.subCompositionItemId = 'sub-dbl';

    sync.syncDirty([frame]);
    const itemsAfterFirst = scene.items.length;
    const compsAfterFirst = scene.compositions.filter(c => c.id === 'sub-dbl').length;

    sync.syncDirty([frame]);
    const itemsAfterSecond = scene.items.length;
    const compsAfterSecond = scene.compositions.filter(c => c.id === 'sub-dbl').length;

    expect(itemsAfterSecond).toBe(itemsAfterFirst);
    expect(compsAfterSecond).toBe(compsAfterFirst);
  });
});
