/**
 * SceneEditorStore - Unit test for data zone + session zone
 */
import { it, expect, describe, vi } from 'vitest';
import type { SceneEntry } from '../../../../src/core/store/scene-editor-store';
import { CardItem, FrameItem, GroupItem } from '../../../../src/core/item';
import type { ArtisItem } from '../../../../src/core/item';
import { FrameLayoutMode, FrameManager } from '../../../../src/shared';
import type { spec, Engine } from '../../../../src/shared';
import { BaseStore, SceneEditorStore } from '../../../../src/core/store';
import { normalizeRulerData } from '../../../../src/core/types/page';

/**
 * Create a minimal entry for use in a scenario storage test.
 *
 * @param id - Scene ID.
 * @param items - The corresponding edit element for the scenario.
 */
function createEntry (id: string, items: ArtisItem[] = []): SceneEntry {
  return {
    id,
    scene: { version: '3.0', items: [], components: [], miscs: [] } as unknown as spec.JSONScene,
    items,
    source: 'origin',
    contentSize: [100, 100],
  };
}

it('最小自定义仓库直接使用默认标尺，支持保存与恢复', () => {
  const store = new class extends BaseStore {
    override items: ArtisItem[] = [];
    override unbind (): void { this.items = []; }
  }();
  const changed = vi.fn();

  store.onRulerChange(changed);
  store.ruler = normalizeRulerData({ guides: { horizontal: [30], vertical: [40] } });
  const saved = store.toArtisData();

  store.ruler = normalizeRulerData();
  expect(store.ruler.guides.horizontal).toEqual([]);
  store.captureRulerTarget().ruler = saved.ruler!;
  saved.ruler!.guides.horizontal.push(999);
  expect(store.ruler.guides).toEqual({ horizontal: [30], vertical: [40] });
  expect(changed).toHaveBeenCalledTimes(3);
});

describe('SceneEditorStore - 数据区', () => {
  it('当前元素直接归属于场景条目，新增、替换和删除后切换不会丢失', () => {
    const store = new SceneEditorStore();

    store.addScene(createEntry('a'));
    store.addScene(createEntry('b'));
    store.setActiveScene('a');
    store.items.push(new GroupItem({ id: 'first', name: 'first' }));
    expect(store.items).toBe(store.getMutableEntry('a')!.items);
    store.setActiveScene('b');
    store.items = [new GroupItem({ id: 'second', name: 'second' })];
    store.setActiveScene('a');
    expect(store.items.map(item => item.id)).toEqual(['first']);
    store.items = store.items.filter(item => item.id !== 'first');
    store.setActiveScene('b');
    expect(store.items.map(item => item.id)).toEqual(['second']);
    store.setActiveScene('a');
    expect(store.items).toEqual([]);
  });

  it('标尺归属于编辑条目，输入、查询和编辑快照均隔离引用，播放导出不含标尺', () => {
    const store = new SceneEditorStore();
    const initial = normalizeRulerData({ origin: { x: 1, y: 2 } });
    const entry = { ...createEntry('a'), ruler: initial };

    store.addScene(entry);
    store.setActiveScene('a');
    initial.origin.x = 999;
    expect(store.ruler.origin.x).toBe(1);
    const changed = normalizeRulerData({ guides: { horizontal: [30], vertical: [40] } });
    const onMutate = vi.fn();

    store.on('sceneDataMutate', onMutate);
    store.ruler = changed;
    store.ruler = changed;
    expect(onMutate).toHaveBeenCalledExactlyOnceWith({ sceneId: 'a', fields: ['ruler'] });
    const snapshot = store.exportEntries()[0];

    changed.guides.horizontal.push(999);
    snapshot.ruler!.guides.horizontal.push(888);
    store.getEntry('a')!.ruler!.guides.vertical.push(777);
    store.ruler.guides.vertical.push(666);
    expect(store.ruler.guides).toEqual({ horizontal: [30], vertical: [40] });
    expect(store.exportEntry()).not.toHaveProperty('ruler');
    expect(snapshot).not.toHaveProperty('items');
  });

  it('addScene 应追加场景并返回索引', () => {
    const store = new SceneEditorStore();
    const i0 = store.addScene(createEntry('a'));
    const i1 = store.addScene(createEntry('b'));

    expect(i0).toBe(0);
    expect(i1).toBe(1);
    expect(store.sceneCount).toBe(2);
  });

  it('addScene 拒绝重复 scene id 且不改变现有场景库', () => {
    const store = new SceneEditorStore();
    const original = createEntry('same');

    store.addScene(original);

    expect(() => store.addScene(createEntry('same'))).toThrow('Duplicate scene id: same');
    expect(store.scenes).toEqual([original]);
  });

  it('getEntry 应按 id 取场景', () => {
    const store = new SceneEditorStore();

    store.addScene(createEntry('a'));
    store.addScene(createEntry('b'));
    expect(store.getEntry('b')?.id).toBe('b');
    expect(store.getEntry('missing')).toBeUndefined();
  });

  it('removeScene 应移除并修正越界 activeIndex', () => {
    const store = new SceneEditorStore();

    store.addScene(createEntry('a'));
    store.addScene(createEntry('b'));
    store.setActiveIndex(1);
    const removed = store.removeScene(1);

    expect(removed?.id).toBe('b');
    expect(store.sceneCount).toBe(1);
    expect(store.activeIndex).toBe(0);
  });

  it('删除 active 之前的场景时保持 active ID 并修正索引', () => {
    const store = new SceneEditorStore();

    store.addScene(createEntry('a'));
    store.addScene(createEntry('b'));
    store.addScene(createEntry('c'));
    store.setActiveScene('c');
    const sceneChanges: { prevIndex: number; nextIndex: number }[] = [];
    const activeChanges: { prevId?: string; nextId?: string }[] = [];

    store.on('sceneChange', info => sceneChanges.push(info));
    store.on('activeSceneChange', info => activeChanges.push(info));

    store.removeScene(0);

    expect(store.activeSceneId).toBe('c');
    expect(store.activeIndex).toBe(1);
    expect(sceneChanges).toEqual([{ prevIndex: 2, nextIndex: 1 }]);
    expect(activeChanges).toEqual([]);
  });

  it('删除 active 场景时选择相邻场景并发出身份变化', () => {
    const store = new SceneEditorStore();

    store.addScene(createEntry('a'));
    store.addScene(createEntry('b'));
    store.addScene(createEntry('c'));
    store.setActiveScene('b');
    const sceneChanges: { prevIndex: number; nextIndex: number }[] = [];
    const activeChanges: { prevId?: string; nextId?: string }[] = [];

    store.on('sceneChange', info => sceneChanges.push(info));
    store.on('activeSceneChange', info => activeChanges.push(info));

    store.removeScene(1);

    expect(store.activeSceneId).toBe('c');
    expect(store.activeIndex).toBe(1);
    expect(sceneChanges).toEqual([{ prevIndex: 1, nextIndex: 1 }]);
    expect(activeChanges).toEqual([{ prevId: 'b', nextId: 'c' }]);
  });

  it('删除唯一 active 场景时回到 -1 并发出清空事件', () => {
    const store = new SceneEditorStore();

    store.addScene(createEntry('a'));
    store.setActiveScene('a');
    const sceneChanges: { prevIndex: number; nextIndex: number }[] = [];
    const activeChanges: { prevId?: string; nextId?: string }[] = [];

    store.on('sceneChange', info => sceneChanges.push(info));
    store.on('activeSceneChange', info => activeChanges.push(info));

    store.removeScene(0);

    expect(store.activeScene).toBeUndefined();
    expect(store.activeIndex).toBe(-1);
    expect(sceneChanges).toEqual([{ prevIndex: 0, nextIndex: -1 }]);
    expect(activeChanges).toEqual([{ prevId: 'a', nextId: undefined }]);
  });
});

describe('SceneEditorStore - 会话区', () => {
  it('setActiveScene 应以 id 激活场景', () => {
    const store = new SceneEditorStore();

    store.addScene(createEntry('a'));
    store.addScene(createEntry('b'));
    store.setActiveScene('b');
    expect(store.activeSceneId).toBe('b');
    expect(store.activeIndex).toBe(1);
  });

  it('setActiveScene 命中不存在的 id 应告警且不变', () => {
    const store = new SceneEditorStore();

    store.addScene(createEntry('a'));
    store.setActiveScene('a');
    store.setActiveScene('missing');
    expect(store.activeSceneId).toBe('a');
  });

  it('time / playing 会话态可读写', () => {
    const store = new SceneEditorStore();

    expect(store.time).toBe(0);
    expect(store.playing).toBe(false);
    store.time = 1.5;
    store.playing = true;
    expect(store.time).toBe(1.5);
    expect(store.playing).toBe(true);
  });
});

describe('SceneEditorStore - 事件', () => {
  it('setActiveScene 应触发 activeSceneChange', () => {
    const store = new SceneEditorStore();

    store.addScene(createEntry('a'));
    store.addScene(createEntry('b'));
    const calls: { prevId?: string; nextId?: string }[] = [];

    store.on('activeSceneChange', info => calls.push(info));
    store.setActiveScene('b');
    expect(calls).toEqual([{ prevId: undefined, nextId: 'b' }]);
  });

  it('更新 items 应触发 sceneDataMutate(items)', () => {
    const store = new SceneEditorStore();

    store.addScene(createEntry('a'));
    store.setActiveScene('a');
    const events: { sceneId: string; fields: string[] }[] = [];

    store.on('sceneDataMutate', info => events.push(info));
    store.items = [new GroupItem({ id: 'x', name: 'x' })];
    expect(events).toHaveLength(1);
    expect(events[0].fields).toContain('items');
    expect(store.getEntry('a')?.items).toHaveLength(1);
  });

  it('markSceneMutated 应触发 sceneDataMutate(scene)', () => {
    const store = new SceneEditorStore();

    store.addScene(createEntry('a'));
    const events: { fields: string[] }[] = [];

    store.on('sceneDataMutate', info => events.push(info));
    store.markSceneMutated('a');
    expect(events[0].fields).toContain('scene');
  });
});

describe('SceneEditorStore - 导出', () => {
  it('exportEntry 缺省导出当前激活场景，且深克隆不污染 Store', () => {
    const store = new SceneEditorStore();

    store.addScene(createEntry('a'));
    store.setActiveScene('a');
    const exported = store.exportEntry()!;

    expect(exported).toBeDefined()
    ;(exported as { version: string }).version = 'mutated';
    expect(store.getEntry('a')!.scene.version).not.toBe('mutated');
  });

  it('exportAll 应导出全部场景', () => {
    const store = new SceneEditorStore();

    store.addScene(createEntry('a'));
    store.addScene(createEntry('b'));
    const all = store.exportAll();

    expect(all).toHaveLength(2);
  });

  it('exportEntries 深拷贝 adapt 的嵌套数组', () => {
    const store = new SceneEditorStore();
    const entry = createEntry('a');

    entry.adapt = {
      viewSize: [100, 200],
      safeArea: [1, 2, 3, 4],
    };
    store.addScene(entry);

    const exported = store.exportEntries()[0];

    exported.adapt!.viewSize[0] = 999;
    exported.adapt!.safeArea[0] = 999;

    expect(store.getEntry('a')!.adapt).toEqual({
      viewSize: [100, 200],
      safeArea: [1, 2, 3, 4],
    });
  });
});

describe('SceneEditorStore - 查询隔离', () => {
  it.each(['scenes', 'activeScene', 'getEntry'] as const)('%s 返回的嵌套数据不能修改真源或运行时元素', method => {
    const store = new SceneEditorStore();
    const entry = createEntry('a', [new GroupItem({ id: 'group', name: 'original', children: ['child'], extension: { nested: { value: 1 } } })]);

    entry.scene.items.push({ id: 'json', name: 'original' } as unknown as spec.VFXItemData);
    entry.originScene = JSON.parse(JSON.stringify(entry.scene));
    entry.adapt = { viewSize: [100, 100], safeArea: [1, 2, 3, 4] };
    store.addScene(entry);
    store.setActiveScene('a');
    const events: unknown[] = [];

    store.on('sceneDataMutate', event => events.push(event));
    const copy = method === 'scenes' ? store.scenes[0] : method === 'activeScene' ? store.activeScene! : store.getEntry('a')!;

    copy.id = 'changed';
    copy.scene.items[0].name = 'changed';
    copy.originScene!.items[0].name = 'changed';
    copy.contentSize[0] = 999;
    copy.adapt!.safeArea[0] = 999;
    copy.items[0].name = 'changed';
    copy.items[0].property.position[0] = 999;
    (copy.items[0].extension.get('nested') as { value: number }).value = 999;
    const stored = store.getEntry('a')!;

    expect(stored.scene.items[0].name).toBe('original');
    expect(stored.originScene!.items[0].name).toBe('original');
    expect(stored.contentSize).toEqual([100, 100]);
    expect(stored.adapt!.safeArea).toEqual([1, 2, 3, 4]);
    expect(stored.items[0].name).toBe('original');
    expect(stored.items[0].property.position).toEqual([0, 0]);
    expect(stored.items[0].getExtension('nested')).toEqual({ value: 1 });
    expect(events).toEqual([]);
  });

  it('Frame 副本不绑定原管理器，Card 副本保留回调但隔离文件和样式', () => {
    const store = new SceneEditorStore();

    store.addScene(createEntry('a'));
    store.setActiveScene('a');
    const frame = new FrameItem({ id: 'frame', name: 'frame', children: ['child'] });

    frame.bindFrameManager(new FrameManager({} as unknown as Engine));
    const onMessage = () => undefined;
    const card = new CardItem({ id: 'card', name: 'card', property: { html: {
      content: { kind: 'document', entry: 'index.html', files: { 'index.html': '<p>original</p>' }, onMessage },
      root: { style: { color: 'red' } },
    } } });

    store.items = [frame, card];
    const copy = store.activeScene!;
    const copiedFrame = copy.items[0] as FrameItem;
    const copiedCard = copy.items[1] as CardItem;

    copiedFrame.property.children = [];
    copiedFrame.property.layoutMode = FrameLayoutMode.AUTO;
    const content = copiedCard.html!.content;

    expect(content.kind).toBe('document');
    if (content.kind === 'document') {
      expect(content.onMessage).toBe(onMessage);
      content.files['index.html'] = 'changed';
    }
    copiedCard.html!.root!.style!.color = 'blue';
    expect(frame.property.children).toEqual(['child']);
    expect(frame.property.layoutMode).toBe(FrameLayoutMode.FREE);
    expect(card.html!.content).toMatchObject({ files: { 'index.html': '<p>original</p>' } });
    expect(card.html!.root!.style!.color).toBe('red');
  });

  it('addScene 接收的数据也被隔离，显式保存元素后仍能更新并发布事件', () => {
    const store = new SceneEditorStore();
    const group = new GroupItem({ id: 'g', name: 'initial' });
    const entry = createEntry('a', [group]);

    store.addScene(entry);
    store.setActiveScene('a');
    entry.contentSize[0] = 999;
    group.name = 'edited';
    expect(store.getEntry('a')!.items[0].name).toBe('initial');
    expect(store.getEntry('a')!.contentSize).toEqual([100, 100]);
    const events: unknown[] = [];

    store.on('sceneDataMutate', event => events.push(event));
    store.items = [group];
    expect(store.getEntry('a')!.items[0].name).toBe('edited');
    expect(events).toHaveLength(1);
  });
});
