import { describe, expect, it, vi } from 'vitest';
import { SpriteItem, VideoItem, TextItem } from '../../../../src/core/item';
import { SceneEditorStore } from '../../../../src/core/store';
import { JsonSceneSyncService } from '../../../../src/core/service/json-scene-sync-service';
import { createArtisItemVFXData, readArtisItemSchema, syncItemResources } from '../../../../src/core/scene-io';
import { SCENE_JSON_VERSION } from '../../../../src/core/scene-io/protocol';
import { getSceneTexturePath } from '../../../../src/core/scene-io/protocol/resources';
import { spec } from '../../../../src/shared';
import type { Renderer } from '../../../../src/core/renderer';

/** The minimum shape of the JSON required for media resource assertions (reading `renderer.texture.id` and `options.video`). */
interface MediaComponentJsonStub extends spec.ComponentData {
  sprite?: spec.DataPath;
  renderer: { texture?: spec.DataPath };
  options: { video?: { id: string }; startColor?: number[]; [key: string]: unknown };
}

function mediaFixture (video = false, legacy = false) {
  const item = video
    ? new VideoItem({ id: 'edited', name: 'media', property: { video: 'old.mp4', muted: false, playbackRate: 1.5 } })
    : new SpriteItem({ id: 'edited', name: 'media', property: { image: 'old.png' } });
  const json = createArtisItemVFXData(item)!;

  json.components = [{ id: 'component' }];
  const source = { id: 'old-source', url: video ? 'old.mp4' : 'old.png' };
  const scene = {
    version: SCENE_JSON_VERSION, compositionId: 'main',
    compositions: [{ id: 'main', children: [{ id: 'edited' }, { id: 'shared' }] }],
    items: [json, { id: 'shared', components: [{ id: 'other' }] }],
    components: [
      { id: 'component', dataType: video ? spec.DataType.VideoComponent : spec.DataType.SpriteComponent,
        sprite: video ? undefined : { id: 'old-sprite' },
        renderer: { texture: video ? { id: 'old-texture' } : undefined, blending: 100, mask: 7 },
        options: { video: video ? { id: 'old-source' } : undefined, startColor: [1, 0, 0, 1] } },
      { id: 'other', dataType: spec.DataType.SpriteComponent, sprite: { id: 'old-sprite' } },
    ],
    textures: [{ id: 'old-texture', dataType: spec.DataType.Texture,
      source: legacy ? 0 : { id: 'old-source' }, flipY: false, wrapS: 33071, minFilter: 9729 }],
    images: video ? [] : [source], videos: video ? [source] : [],
    miscs: [
      { id: 'timeline', dataType: 'TimelineAsset', tracks: [{ id: 'animation-track' }] },
      { id: 'old-sprite', dataType: spec.DataType.Sprite, texture: { id: 'old-texture' }, rect: [0, 0.25, 1, 0.75] },
    ],
  } as unknown as spec.JSONScene;
  const store = new SceneEditorStore();

  store.addScene({ id: 'main', scene, items: [], source: 'origin', contentSize: [100, 100] });
  store.setActiveScene('main');
  const sync = new JsonSceneSyncService({ store, renderer: {} as unknown as Renderer });

  return { item, scene, store, sync };
}

function mediaUrl (scene: spec.JSONScene, componentIndex = 0, video = false): string | undefined {
  const component = scene.components[componentIndex] as MediaComponentJsonStub;
  const path = getSceneTexturePath(scene, component);
  const texture = scene.textures!.find(value => value.id === path?.id) as spec.SerializedTexture2DImageSource;
  const pool = video ? scene.videos! : scene.images;
  const source = texture.source;

  return typeof source === 'number' ? pool[source]?.url : pool.find(value => value.id === source.id)?.url;
}

describe('existing media resource persistence', () => {
  it('换图后导出的 DataPath 指向新资源，保留共享资源、组件配置和动画', () => {
    const { item, scene, store, sync } = mediaFixture()

    ;(item as SpriteItem).image = 'new.png';
    sync.syncDirty([item]);
    const exported = store.exportEntry()!;

    expect(mediaUrl(exported)).toBe('new.png');
    expect(mediaUrl(exported, 1)).toBe('old.png');
    expect(exported.miscs).toEqual(expect.arrayContaining(scene.miscs));
    const edited = exported.components[0] as MediaComponentJsonStub;

    expect(exported.miscs.find(data => data.id === edited.sprite?.id)).toMatchObject({ rect: [0, 0.25, 1, 0.75] });
    expect(exported.items[0].components).toEqual([{ id: 'component' }]);
    expect((exported.components[0] as MediaComponentJsonStub).renderer).toMatchObject({ blending: 100, mask: 7 });
    expect((exported.components[0] as MediaComponentJsonStub).options.startColor).toEqual([1, 0, 0, 1]);
    expect(exported.textures![1]).toMatchObject({ flipY: false, wrapS: 33071, minFilter: 9729 });
    expect(readArtisItemSchema(exported.items[0])?.property).toMatchObject({ image: 'new.png' });
  });

  it('重复同步无事件或资源增长，撤销换源复用原纹理', () => {
    const { item, store, sync } = mediaFixture()

    ;(item as SpriteItem).image = 'new.png';
    sync.syncDirty([item]);
    const onMutate = vi.fn();

    store.on('sceneDataMutate', onMutate);
    sync.syncDirty([item]);
    expect(onMutate).not.toHaveBeenCalled()
    ;(item as SpriteItem).image = 'old.png';
    sync.syncDirty([item]);
    const exported = store.exportEntry()!;

    expect(mediaUrl(exported)).toBe('old.png');
    expect((exported.components[0] as MediaComponentJsonStub).sprite?.id).toBe('old-sprite');
    expect(exported.miscs.filter(asset => asset.dataType === spec.DataType.Sprite)).toHaveLength(2);
    expect(exported.textures).toHaveLength(2);
    expect(exported.images).toHaveLength(2);
  });

  it('兼容旧数字资源索引，并仅在换源时转换为 DataPath', () => {
    const { item, store, sync } = mediaFixture(false, true);

    sync.syncDirty([item]);
    expect((store.exportEntry()!.textures![0] as spec.SerializedTexture2DImageSource).source).toBe(0)
    ;(item as SpriteItem).image = 'new.png';
    sync.syncDirty([item]);
    expect(mediaUrl(store.exportEntry()!)).toBe('new.png');
    expect(mediaUrl(store.exportEntry()!, 1)).toBe('old.png');
  });

  it('换视频同时更新纹理和 options.video，保留播放参数', () => {
    const { item, store, sync } = mediaFixture(true)

    ;(item as VideoItem).video = 'new.mp4';
    sync.syncDirty([item]);
    const exported = store.exportEntry()!;
    const options = (exported.components[0] as MediaComponentJsonStub).options;

    expect(mediaUrl(exported, 0, true)).toBe('new.mp4');
    expect(exported.videos!.find(source => source.id === options.video!.id)?.url).toBe('new.mp4');
    expect(options).toMatchObject({ muted: false, playbackRate: 1.5 });
    expect(exported.videos![0].url).toBe('old.mp4');
  });

  it('显式清空已持久化地址时清除引用，旧场景无法解析地址时保留原图', () => {
    const { item, store, sync } = mediaFixture();
    const component = store.getMutableEntry()!.scene.components[0] as MediaComponentJsonStub

    ;(item as SpriteItem).image = '';
    expect(syncItemResources(item, [component], store.getMutableEntry()!.scene)).toBe(false);
    expect(component.sprite?.id).toBe('old-sprite');
    sync.syncDirty([item]);
    expect(component.sprite).toBeUndefined();
    expect(store.exportEntry()!.images[0].url).toBe('old.png');
  });

  it('已有文本切换字体后写入字体池并可更新同名字体 URL', () => {
    const scene = { fonts: [{ fontFamily: 'Existing', fontURL: 'existing.woff2' }] } as spec.JSONScene;
    const text = new TextItem({ id: 'text', name: 'text', property: { fontFamily: 'New', fontUrl: 'new.woff2' } });

    expect(syncItemResources(text, [], scene)).toBe(true);
    expect(syncItemResources(text, [], scene)).toBe(false);
    text.property.fontUrl = 'updated.woff2';
    expect(syncItemResources(text, [], scene)).toBe(true);
    expect(scene.fonts).toEqual([
      { fontFamily: 'Existing', fontURL: 'existing.woff2' },
      { fontFamily: 'New', fontURL: 'updated.woff2' },
    ]);
  });

  it('批量回写时不会让仍持有旧值的同名字体元素覆盖新地址', () => {
    const scene = { fonts: [{ fontFamily: 'Shared', fontURL: 'old.woff2' }] } as spec.JSONScene;
    const first = new TextItem({ id: 'first', name: 'first', property: { fontFamily: 'Shared', fontUrl: 'new.woff2' } });
    const second = new TextItem({ id: 'second', name: 'second', property: { fontFamily: 'Shared', fontUrl: 'old.woff2' } });
    const oldFirst = new TextItem({ id: 'first', name: 'first', property: { fontFamily: 'Shared', fontUrl: 'old.woff2' } });
    const oldFirstSchema = oldFirst.toSchema(true);
    const oldSchema = second.toSchema(true);

    expect(syncItemResources(first, [], scene, oldFirstSchema)).toBe(true);
    expect(syncItemResources(second, [], scene, oldSchema)).toBe(false);
    expect((scene.fonts![0] as spec.FontDefine).fontURL).toBe('new.woff2');
  });
});
