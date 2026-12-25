import { describe, expect, it, vi } from 'vitest';
import { Artis } from '../../../src/artis/artis';
import type { SceneArtisReproduceInput } from '../../../src/artis/scene-artis';
import { SceneArtis } from '../../../src/artis/scene-artis';
import type { ArtisOptions } from '../../../src/artis/types';
import { CardItem, GroupItem, SpriteItem } from '../../../src/core/item';
import { SceneEditorStore, ArtisStore } from '../../../src/core/store';
import { CardTypeRegistry } from '../../../src/features/html-card/card-type-registry';
import { Vector2 } from '../../../src/shared';
import type { spec } from '../../../src/shared';
import type { ItemSchema } from '../../../src/core';
import { UserPreferencesManager } from '../../../src/core/preferences';
import { normalizeRulerData } from '../../../src/core/types/page';

function fixture<T extends Artis | SceneArtis> (prototype: T) {
  const artis = Object.create(prototype) as T;
  const selection = { getSelectedIds: vi.fn(() => ['runtime-before']), setSelectedItems: vi.fn() };
  const registry = new CardTypeRegistry();
  const preferences = new UserPreferencesManager();

  preferences.setPage({ ignoredInteractionNames: ['guides'] });
  const disposeAsync = vi.fn(async () => {
    (artis as unknown as { lifecycleState: { _disposed: boolean } }).lifecycleState._disposed = true;
  });

  Object.assign(artis, {
    _disposed: false, runInProgress: false,
    container: {}, optionsSnapshot: {}, store: new ArtisStore(),
    emitBase: vi.fn(), emit: vi.fn(),
    view: { zoom: 2, translation: new Vector2(30, 40), setZoom: vi.fn(), setTranslation: vi.fn() },
    editor2D: { getSelection: () => selection },
    command: { waitForPendingWrites: vi.fn(async () => {}) },
    item: { waitForSchemaPatches: vi.fn(async () => {}), toElementId: () => 'sprite', toVfxItemId: () => 'runtime-after', getItemSchemas: vi.fn(() => []) },
    htmlCard: { registry },
    preferences,
    disposeAsync, run: vi.fn(async () => undefined),
  });

  return { artis, selection, registry, disposeAsync };
}

function pair<T extends Artis | SceneArtis> (prototype: T) {
  const old = fixture(prototype);
  const next = fixture(prototype);
  const createInstance = vi.fn((_container: HTMLElement, _options: ArtisOptions) => next.artis);

  Object.assign(old.artis, { createInstance });

  return { ...old, next, createInstance };
}

describe('Artis recreate current state', () => {
  it('保留当前增删改、父子关系、卡片回调和偏好，而非重放 run 初始输入', async () => {
    const { artis, next, registry, createInstance, selection } = pair(Artis.prototype);
    const render = vi.fn();
    const group = new GroupItem({ id: 'group', name: 'group', children: ['sprite', 'card'] });
    const sprite = new SpriteItem({ id: 'sprite', parentId: 'group', name: 'edited', property: { image: 'latest.png', position: [25, 50] } });
    const card = new CardItem({
      id: 'card', parentId: 'group', name: 'new card', property: {
        cardType: 'custom', html: { content: { kind: 'dom', render }, root: { style: { color: 'red' } } },
      },
    });
    const schemas = vi.fn((_ids, withParent) => [group, sprite, card].map(item => item.toSchema(withParent)));

    (artis as unknown as { item: { getItemSchemas: (ids?: string[], withParent?: boolean) => ItemSchema[] } }).item.getItemSchemas = schemas;
    (artis as unknown as { runInputSnapshot: { items: { id: string; name: string }[] } }).runInputSnapshot = { items: [{ id: 'deleted', name: 'initial' }] };
    registry.register({ type: 'custom', label: 'Custom', iconUrl: '', html: () => card.html! });
    artis.preferences.setRuler({ enabled: false, linesVisible: false });
    (artis as unknown as { disposeAsync: () => Promise<void> }).disposeAsync = vi.fn(async () => {
      sprite.name = 'changed during dispose';
      card.html!.root!.style!.color = 'blue';
      artis.preferences.reset();
    });

    expect(await artis.recreate()).toBe(next.artis);
    expect(schemas).toHaveBeenCalledWith(undefined, true);
    const input = vi.mocked(next.artis.run).mock.calls[0][0]!;

    expect(input.items?.map(item => item.id)).toEqual(['group', 'sprite', 'card']);
    expect(input.items?.[1]).toMatchObject({ name: 'edited', parentId: 'group', property: { image: 'latest.png', position: [25, 50] } });
    expect(input.items?.[2].property).toMatchObject({ html: { content: { render }, root: { style: { color: 'red' } } } });
    expect(next.registry.get('custom')?.html).toBe(registry.get('custom')?.html);
    expect(createInstance.mock.calls[0][1]).toMatchObject({ preferences: {
      page: { ignoredInteractionNames: ['guides'] }, ruler: { enabled: false, linesVisible: false },
    } });
    expect(selection.getSelectedIds).toHaveBeenCalledOnce();
    expect(next.selection.setSelectedItems).toHaveBeenCalledWith(['runtime-after']);
    expect(next.artis.view.setZoom).toHaveBeenCalledWith(2);
    expect(next.artis.view.setTranslation).toHaveBeenCalledWith(new Vector2(30, 40));
  });

  it('快照失败时保留旧实例，并允许修复后重试', async () => {
    const { artis, disposeAsync, createInstance } = pair(Artis.prototype);

    vi.mocked(artis.item.getItemSchemas).mockImplementationOnce(() => {
      throw new Error('snapshot failed');
    });
    await expect(artis.recreate()).rejects.toThrow('snapshot failed');
    expect(disposeAsync).not.toHaveBeenCalled();
    expect(createInstance).not.toHaveBeenCalled();
    expect((artis as unknown as { rebuilding: boolean }).rebuilding).toBe(false);
    await expect(artis.recreate()).resolves.toBeDefined();
  });

  it('新实例初始化失败时释放新实例资源，并保留原始错误', async () => {
    const { artis, next } = pair(Artis.prototype);

    vi.mocked(next.artis.run).mockRejectedValueOnce(new Error('reload failed'));
    await expect(artis.recreate()).rejects.toThrow('reload failed');
    expect(next.disposeAsync).toHaveBeenCalledOnce();
  });

  it('初始化期间与并发重建时拒绝进入', async () => {
    const { artis, disposeAsync } = pair(Artis.prototype)

      ; (artis as unknown as { lifecycleState: { runInProgress: boolean } }).lifecycleState.runInProgress = true;
    await expect(artis.recreate()).rejects.toThrow('初始化进行中')
      ; (artis as unknown as { lifecycleState: { runInProgress: boolean } }).lifecycleState.runInProgress = false;
    const first = artis.recreate();

    await expect(artis.recreate()).rejects.toThrow('禁止重入');
    await first;
    expect(disposeAsync).toHaveBeenCalledOnce();
  });

  it('重建期间拒绝新的编辑命令，避免快照之后的修改丢失', () => {
    const { artis } = pair(Artis.prototype);

    (artis as unknown as { lifecycleState: { rebuilding: boolean } }).lifecycleState.rebuilding = true;
    expect(() => (artis as unknown as { assertEditable: (command: string) => void }).assertEditable('item.updateProperty')).toThrow('recreate-pending');
  });
});

describe('SceneArtis recreate current scenes', () => {
  it.each([false, true])('从 reproduce 初始化的实例恢复所有场景、当前游标和播放态 %s', async playing => {
    const { artis, next } = pair(SceneArtis.prototype);
    const store = new SceneEditorStore();

    for (const id of ['origin', 'view']) {
      store.addScene({
        id, scene: { compositionId: id, items: [] } as unknown as spec.JSONScene,
        items: [], source: id === 'origin' ? 'origin' : 'adapted', contentSize: [480, 270],
        readonly: id === 'origin', adapt: { viewSize: [480, 270], safeArea: [1, 2, 3, 4] },
        ruler: normalizeRulerData({ origin: { x: id === 'origin' ? 10 : 20, y: 0 } }),
      });
    }
    store.setActiveScene('view');
    store.time = 1.25;
    store.playing = playing;
    let finishSwitch!: () => void;
    const pendingSwitch = new Promise<void>(resolve => {
      finishSwitch = resolve;
    });
    const sync = vi.fn(() => {
      store.getMutableEntry()!.scene.items.push({ id: 'latest-edit' } as spec.VFXItemData);
    });

    Object.assign(artis, { store: store, switchRequestChain: pendingSwitch, switchChain: Promise.resolve(), syncActiveSceneToJson: sync });
    const reproduce = vi.fn(async (_input: SceneArtisReproduceInput) => undefined);
    const play = vi.fn();

    Object.assign(next.artis, { reproduce, play });
    const rebuilding = artis.recreate();

    expect(sync).not.toHaveBeenCalled();
    finishSwitch();
    expect(await rebuilding).toBe(next.artis);
    expect(next.artis.run).not.toHaveBeenCalled();
    expect(reproduce).toHaveBeenCalledWith(expect.objectContaining({ activeSceneId: 'view', sceneTime: 1.25, scenePlaying: playing }));
    const input = reproduce.mock.calls[0][0];

    expect(input.entries[0]).toMatchObject({ readonly: true, contentSize: [480, 270] });
    expect(input.entries[1].scene.items).toEqual([{ id: 'latest-edit' }]);
    expect(input.entries.map(entry => entry.ruler?.origin.x)).toEqual([10, 20]);
    expect(input.entries.every(entry => !('ruler' in entry.scene))).toBe(true);
    store.getMutableEntry()!.scene.items.length = 0;
    expect(input.entries[1].scene.items).toHaveLength(1);
    expect(play).toHaveBeenCalledTimes(playing ? 1 : 0);
    if (playing) {
      expect(play).toHaveBeenCalledWith(1.25);
    }
  });
});
