import { describe, expect, it, vi } from 'vitest';
import { LoadingTextTipType } from '../../../../../src/shared';
import type { ElementIdentityStrategy } from '../../../../../src/core/element-registry/element-identity-strategy';
import { AssetType } from '../../../../../src/core/asset';
import { ItemSetVisibilityCommand, ItemTransformCommand } from '../../../../../src/core/command';
import {
  ArtisItemType,
  EffectsItem,
  FrameItem,
  GroupItem,
  SpriteItem,
  TextItem,
  VideoItem,
} from '../../../../../src/core/item';
import type { ArtisItem, GeneratorItem } from '../../../../../src/core/item';
import type { AnyArtisErrorInfo } from '../../../../../src/core/quality/error-monitor/types';
import type { ItemAssetLoadOptions, ItemService } from '../../../../../src/core/service';
import { GeneratorType } from '../../../../../src/core/types';
import type {
  ArtisWarningEventInfo,
  AssetLoadResult,
  BaseArtisEvents,
  ItemSchema,
} from '../../../../../src/core/types';
import { DefaultVFXItems, FrameLayoutMode, Matrix4, spec, Vector2, Vector3 } from '../../../../../src/shared';
import type { VFXItem } from '../../../../../src/shared';
import { createItemService, createMockSpriteItem, createMockStore } from './item-service-fixture';

/** The ItemCreatorService exposes a private resource export port for testing purposes, using a spy to mock private methods. */
interface CreatorServiceSpyPort {
  loadItemAsset: (id: string, url: string, options?: ItemAssetLoadOptions) => Promise<void>;
  loadEffectsAsset: (...args: unknown[]) => Promise<void>;
}

/** setEventEmitter injects the BaseArtis emit signature. */
type BaseArtisEmit = <K extends keyof BaseArtisEvents>(event: K, ...args: BaseArtisEvents[K]) => void;

/** Read the `fallbackSize` from the `ItemService` for assertion purposes. @param service The under test `ItemService` */
const readFallbackSize = (service: ItemService): [number, number] => (service as unknown as { fallbackSize: [number, number] }).fallbackSize;

describe('ItemService - getInitPosition', () => {
  it('空尺寸数组返回空结果，空画布批量落位从原点开始并相互避让', () => {
    const { service, store } = createItemService();

    expect(service.getInitPosition([])).toEqual([]);
    expect(service.getInitPosition([
      { id: 'first', nodeSize: new Vector2(100, 100) },
      { id: 'second', nodeSize: new Vector2(200, 80) },
      { id: 'third', nodeSize: new Vector2(60, 160) },
    ])).toEqual([
      { id: 'first', position: [0, 0] },
      { id: 'second', position: [170, -10] },
      { id: 'third', position: [320, 30] },
    ]);
    expect(store.items).toEqual([]);
  });

  it('不同尺寸按输入顺序避让，排除占位元素且不修改 Store 或输入', () => {
    const item = createMockSpriteItem('existing');
    const placeholder = createMockSpriteItem('first');

    placeholder.property.position = [1000, 1000];
    const { service, store } = createItemService({ store: createMockStore([item, placeholder]) });
    const before = JSON.stringify(store.items);
    const nodes = [
      { id: 'first', nodeSize: new Vector2(200, 80) },
      { id: 'second', nodeSize: new Vector2(60, 160) },
    ];
    const options = { excludeIds: ['first', 'second'] };
    const expected = [
      { id: 'first', position: [270, 190] },
      { id: 'second', position: [420, 230] },
    ];

    expect(service.getInitPosition(nodes, options)).toEqual(expected);
    expect(service.getInitPosition(nodes, options)).toEqual(expected);
    expect(JSON.stringify(store.items)).toBe(before);
    expect(nodes.map(({ nodeSize }) => nodeSize.toArray())).toEqual([[200, 80], [60, 160]]);
    expect(options).toEqual({ excludeIds: ['first', 'second'] });
  });

  it.each([
    { wrapMode: undefined, positions: [[270, 190], [80, 350]] },
    { wrapMode: 'nowrap' as const, positions: [[270, 190], [420, 230]] },
    { wrapMode: 'wrap' as const, positions: [[150, 310], [80, 450]] },
  ])('批量 free 布局遵循换行策略 $wrapMode', ({ wrapMode, positions }) => {
    const { service } = createItemService({ store: createMockStore([createMockSpriteItem('existing')]) });

    expect(service.getInitPosition([
      { id: 'first', nodeSize: new Vector2(200, 80) },
      { id: 'second', nodeSize: new Vector2(60, 160) },
    ], { layout: 'free', wrapThreshold: 300, wrapMode })).toEqual([
      { id: 'first', position: positions[0] },
      { id: 'second', position: positions[1] },
    ]);
  });

  it('row 布局按缩放后的包围盒避让同批元素并保留锚点高度', () => {
    const { service } = createItemService({ store: createMockStore([createMockSpriteItem('existing')]) });
    const rowAnchor = new Vector2(100, 200);
    const rowScale = new Vector2(2, 1.5);

    expect(service.getInitPosition([
      { id: 'first', nodeSize: new Vector2(100, 100) },
      { id: 'second', nodeSize: new Vector2(50, 80) },
    ], { layout: 'row', rowAnchor, rowScale })).toEqual([
      { id: 'first', position: [270, 200] },
      { id: 'second', position: [440, 200] },
    ]);
    expect(rowAnchor.toArray()).toEqual([100, 200]);
    expect(rowScale.toArray()).toEqual([2, 1.5]);
  });

  it('row 布局的小元素加上间距后也不会移入同批已落位的包围盒', () => {
    const { service } = createItemService();

    expect(service.getInitPosition([
      { id: 'first', nodeSize: new Vector2(100, 100) },
      { id: 'second', nodeSize: new Vector2(100, 100) },
      { id: 'small', nodeSize: new Vector2(10, 100) },
    ], { layout: 'row' })).toEqual([
      { id: 'first', position: [0, 0] },
      { id: 'second', position: [120, 0] },
      { id: 'small', position: [195, 0] },
    ]);
  });

  it('free 布局默认将第二个元素水平放在已有元素右侧', () => {
    const item = createMockSpriteItem('item-1');
    const { service } = createItemService({ store: createMockStore([item]) });

    expect(service.getInitPosition([{ id: 'new-item', nodeSize: new Vector2(100, 100) }], { layout: 'free' })).toEqual([{ id: 'new-item', position: [220, 200] }]);
  });

  it('free 布局支持自定义自动换行阈值', () => {
    const item = createMockSpriteItem('item-1');
    const { service } = createItemService({ store: createMockStore([item]) });

    expect(service.getInitPosition(
      [{ id: 'new-item', nodeSize: new Vector2(100, 100) }],
      { layout: 'free', wrapThreshold: 100 },
    )).toEqual([{ id: 'new-item', position: [100, 320] }]);
  });

  it('free 布局支持排除正在布局的占位元素', () => {
    const item = createMockSpriteItem('item-1');
    const placeholder = createMockSpriteItem('pending');

    placeholder.property.position = [0, 0];
    placeholder.property.width = 0;
    placeholder.property.height = 0;
    const { service } = createItemService({
      store: createMockStore([item, placeholder]),
    });

    expect(service.getInitPosition(
      [{ id: 'new-item', nodeSize: new Vector2(100, 100) }],
      { layout: 'free', excludeIds: ['pending'] },
    )).toEqual([{ id: 'new-item', position: [220, 200] }]);
  });

  it('free 布局连续添加第三个元素时继续向右排列', () => {
    const first = createMockSpriteItem('item-1');
    const second = createMockSpriteItem('item-2');

    second.property.position = [220, 200];
    const placeholder = createMockSpriteItem('pending');

    placeholder.property.position = [0, 0];
    placeholder.property.width = 0;
    placeholder.property.height = 0;
    const { service } = createItemService({
      store: createMockStore([first, second, placeholder]),
    });

    expect(service.getInitPosition(
      [{ id: 'new-item', nodeSize: new Vector2(100, 100) }],
      { layout: 'free', excludeIds: ['pending'] },
    )).toEqual([{ id: 'new-item', position: [340, 200] }]);
  });
});

describe('ItemService - removeItem', () => {
  it('应删除存在的元素', () => {
    const item = createMockSpriteItem('item-1');
    const { service, store } = createItemService({ store: createMockStore([item]) });

    service.removeItem('item-1');

    expect(store.items.find(i => i.id === 'item-1')).toBeUndefined();
  });

  it('不存在的元素不应报错', () => {
    const { service } = createItemService();

    expect(() => service.removeItem('not-exist')).not.toThrow();
  });

  it('removeItem 解绑资源引用并按 EFFECT purge（Q4 引用计数）', () => {
    const item = createMockSpriteItem('item-1');
    const { service, assetManager } = createItemService({ store: createMockStore([item]) });

    service.removeItem('item-1');

    expect(assetManager.unbindElement).toHaveBeenCalledOnce();
    expect(assetManager.unbindElement).toHaveBeenCalledWith('item-1');
    expect(assetManager.purgeUnused).toHaveBeenCalledOnce();
    expect(assetManager.purgeUnused).toHaveBeenCalledWith(AssetType.EFFECT);
  });

  it('Artis 下 elementId≠instanceId 时应删除对应 playerItem（undo 回归）', () => {
    // Locate PlayerItem before unregistering dual-ID mappings, or its runtime instance cannot be disposed.
    const item = createMockSpriteItem('elem-1');
    const { service, renderer } = createItemService({ store: createMockStore([item]) });
    const composition = renderer.player.getCompositions()[0];
    const playerItem = composition.items[0];

    expect(playerItem.getInstanceId()).toBe('item-1');
    expect('elem-1').not.toBe('item-1');

    // Ensure that the assertion checks the actual object that is released by `removeItem`.
    renderer.player.getCompositions.mockReturnValue([composition]);

    (service as unknown as { identityStrategy: ElementIdentityStrategy }).identityStrategy.registerMapping('elem-1', 'item-1');

    service.removeItem('elem-1');

    expect(playerItem.dispose).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Effects', () => new EffectsItem({ id: 'effects-elem', name: 'effects' })],
    ['Frame', () => new FrameItem({ id: 'frame-elem', name: 'frame' })],
  ] as const)('删除 %s 时应先销毁预合成再销毁占位节点', (_type, createItem) => {
    const item = createItem();

    item.vfxItemId = 'placeholder-vfx';
    item.subCompositionItemId = 'sub-composition-vfx';
    const subCompositionItem = {
      getInstanceId: vi.fn(() => 'sub-composition-vfx'),
      dispose: vi.fn(),
      children: [],
    };
    const placeholderItem = {
      getInstanceId: vi.fn(() => 'placeholder-vfx'),
      dispose: vi.fn(),
      children: [subCompositionItem],
    };
    const { service, renderer } = createItemService({ store: createMockStore([item]) });

    // Placeholder/precomposition hierarchy is visible only from the player side; inject it through renewed stubbing.
    renderer.player.getCompositions = vi.fn(() => [{
      engine: { effectsObjectServer: { objectsCache: {} } },
      sceneRoot: { id: 'root', children: [placeholderItem] },
      items: [placeholderItem],
    }]) as unknown as typeof renderer.player.getCompositions;

    (service as unknown as { identityStrategy: ElementIdentityStrategy }).identityStrategy.registerMapping(item.id, 'placeholder-vfx');

    service.removeItem(item.id);

    expect(subCompositionItem.dispose).toHaveBeenCalledOnce();
    expect(placeholderItem.dispose).toHaveBeenCalledOnce();
    expect(subCompositionItem.dispose.mock.invocationCallOrder[0]).toBeLessThan(placeholderItem.dispose.mock.invocationCallOrder[0]);
    expect(item.subCompositionItemId).toBe('');
  });

  it('Group 解除编组:子元素 parentId 置空 + 按世界 transform bake 回 root(对偶打组反向补偿)', () => {
    // Child world-matrix translation is (100,200,0); reparenting to an identity root must bake the same local coordinates.
    const identityElements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const childWorldElements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 100, 200, 0, 1];

    const childPlayerItem = {
      id: 'child-inst',
      getInstanceId: vi.fn(() => 'child-inst'),
      parentId: 'group-vfx',
      setParent: vi.fn(),
      children: [],
      transform: {
        size: { x: 100, y: 100 },
        updateLocalMatrix: vi.fn(),
        getWorldMatrix: () => ({ elements: childWorldElements }),
        setScale: vi.fn(),
        setPosition: vi.fn(),
        setSize: vi.fn(),
        setRotation: vi.fn(),
      },
    };
    const groupPlayerItem = {
      id: 'group-vfx',
      getInstanceId: vi.fn(() => 'group-vfx'),
      dispose: vi.fn(),
      children: [childPlayerItem],
    };
    const sceneRoot = {
      id: 'root',
      children: [groupPlayerItem],
      transform: { getWorldMatrix: () => ({ elements: identityElements }) },
    };

    const childItem = {
      id: 'child-elem',
      type: ArtisItemType.SPRITE,
      parentId: 'group-elem',
      property: { position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 100, image: 't.png' },
    };
    const groupItem = new GroupItem({
      id: 'group-elem',
      name: 'group',
      isCoreEditable: true,
      children: ['child-elem'],
      property: { position: [540, 960], rotation: [0, 0, 0], scale: [1, 1], width: 0, height: 0 },
    });

    const { service, store, renderer } = createItemService({ store: createMockStore([groupItem, childItem]) });

    // The group migration requires reading the player's view matrix and sceneRoot, as well as injecting pile data.
    renderer.player.getCompositions = vi.fn(() => ([{ engine: { effectsObjectServer: { objectsCache: {} } }, sceneRoot, items: [childPlayerItem, groupPlayerItem] }])) as unknown as typeof renderer.player.getCompositions;

    (service as unknown as { identityStrategy: ElementIdentityStrategy }).identityStrategy.registerMapping('child-elem', 'child-inst');
    (service as unknown as { identityStrategy: ElementIdentityStrategy }).identityStrategy.registerMapping('group-elem', 'group-vfx');
    vi.spyOn(service.syncService, 'syncItemTransform').mockImplementation(() => { });

    service.removeItem('group-elem');

    expect(store.items.find(i => i.id === 'group-elem')).toBeUndefined();
    const child = store.items.find(i => i.id === 'child-elem');

    expect(child).toBeDefined();
    expect(child!.parentId).toBeUndefined();
    expect(childPlayerItem.setParent).toHaveBeenCalledWith(sceneRoot);
    expect(childPlayerItem.transform.setPosition).toHaveBeenCalledWith(100, 200, 0);
    expect(service.syncService.syncItemTransform).toHaveBeenCalledWith('child-elem');
  });
});

describe('ItemService - collectItemsWithChildren', () => {
  it('应收集元素及其子元素', () => {
    const groupItem = {
      id: 'group-1',
      type: ArtisItemType.GROUP,
      property: { children: ['child-1', 'child-2'] },
    };
    const child1 = { id: 'child-1', type: ArtisItemType.SPRITE, property: {} };
    const child2 = { id: 'child-2', type: ArtisItemType.SPRITE, property: {} };
    const { service } = createItemService({
      store: createMockStore([groupItem, child1, child2]),
    });

    const result = service.collectItemsWithChildren(['group-1']);

    expect(result).toContain('group-1');
    expect(result).toContain('child-1');
    expect(result).toContain('child-2');
  });
});

describe('ItemService - updateItemTransform', () => {
  it('不存在的元素不应报错', () => {
    const { service } = createItemService();

    expect(() => service.updateItemTransform('not-exist', { position: [0, 0] })).not.toThrow();
  });

  it('仅移动或旋转文本时不应重写运行时尺寸', () => {
    const textItem = new TextItem({
      id: 'text-1',
      name: 'text',
      property: {
        position: [100, 200],
        width: 200,
        height: 50,
        scale: [1, 1],
        fontSize: 40,
        text: 'Hello',
      },
    });
    const setSize = vi.fn();
    const playerItem = {
      transform: {
        setSize,
        translate: vi.fn(),
        rotateByQuat: vi.fn(),
        scaleBy: vi.fn(),
        getParentMatrix: vi.fn(() => new Matrix4()),
        updateLocalMatrix: vi.fn(),
      },
    };
    const { service } = createItemService({ store: createMockStore([textItem]) });

    vi.spyOn(service, 'findPlayerItemById').mockReturnValue(playerItem as never);
    service.updateItemTransform('text-1', { position: [150, 170] });
    service.updateItemTransform('text-1', { rotation: 0.5 });

    expect(setSize).not.toHaveBeenCalled();
    expect(textItem.property.position).toEqual([150, 170]);
    expect(textItem.property.rotation[2]).toBe(0.5);
    expect(textItem.property.width).toBe(200);
    expect(textItem.property.height).toBe(50);
    expect(textItem.property.fontSize).toBe(40);
  });

  it('仅向 mutation recorder 报告真实发生变化的属性', () => {
    const item = createMockSpriteItem('item-1');
    const { service, renderer } = createItemService({ store: createMockStore([item]) });
    const playerItem = renderer.player.getCompositions()[0].items[0];

    vi.spyOn(service, 'findPlayerItemById').mockReturnValue(playerItem as never);
    const recordMutation = vi.fn();

    service.setMutationRecorder({
      record: recordMutation,
      capture: () => undefined,
    });

    service.updateItemTransform('item-1', {
      position: [120, 240],
      width: 100,
    });
    service.updateItemTransform('item-1', {
      position: [120, 240],
    });

    expect(recordMutation).toHaveBeenCalledOnce();
    expect(recordMutation).toHaveBeenCalledWith({
      type: 'item.property',
      itemId: 'item-1',
      propertyKeys: ['position'],
    });
  });
});

describe('ItemService - updateTextItemBox', () => {
  it('拖拽创建只更新 TextComponent 宽度并平移，不重写 transform size/scale 或字号', () => {
    const textItem = new TextItem({
      id: 'text-1',
      name: 'text',
      property: {
        position: [130, 120],
        width: 60,
        height: 60,
        scale: [1, 1],
        fontSize: 40,
        text: '请输入文本',
      },
    });
    const setTextWidth = vi.fn();
    const setSize = vi.fn();
    const setScale = vi.fn();
    const scaleBy = vi.fn();
    const translate = vi.fn();
    const playerItem = {
      getInstanceId: vi.fn(() => 'text-1'),
      children: [],
      translate,
      getComponent: vi.fn(() => ({ setTextWidth })),
      transform: {
        setSize,
        setScale,
        scaleBy,
        getParentMatrix: vi.fn(() => new Matrix4()),
        updateLocalMatrix: vi.fn(),
      },
    };
    const { service, renderer } = createItemService({ store: createMockStore([textItem]) });

    renderer.player.getCompositions = vi.fn(() => ([{
      engine: { effectsObjectServer: { objectsCache: {} } },
      sceneRoot: { id: 'root', children: [playerItem] },
      items: [playerItem],
      getComponent: vi.fn(() => undefined),
    }])) as unknown as typeof renderer.player.getCompositions;
    const syncItemTransform = vi.spyOn(service, 'syncItemTransform');

    service.updateTextItemBox('text-1', [170, 120], 140);

    expect(setTextWidth).toHaveBeenCalledWith(140);
    expect(translate).toHaveBeenCalledOnce();
    expect(setSize).not.toHaveBeenCalled();
    expect(setScale).not.toHaveBeenCalled();
    expect(scaleBy).not.toHaveBeenCalled();
    expect(syncItemTransform).not.toHaveBeenCalled();
    expect(textItem.property.fontSize).toBe(40);
    expect(textItem.property.scale).toEqual([1, 1]);
    expect(textItem.property.position).toEqual([170, 120]);
    expect(textItem.property.width).toBe(140);
  });

  it('宽度拖拽的 Undo 应恢复 TextComponent 尺寸和 residual scale，不重写 transform size', () => {
    const textItem = new TextItem({
      id: 'text-1',
      name: 'text',
      property: {
        position: [170, 120],
        width: 140,
        height: 72,
        scale: [1.02, 1],
        fontSize: 40,
        text: '请输入文本',
      },
    });
    const setTextWidth = vi.fn();
    const setTextHeight = vi.fn();
    const setFontSize = vi.fn();
    const setLineHeight = vi.fn();
    const setSize = vi.fn();
    const scaleBy = vi.fn();
    const playerItem = {
      getInstanceId: vi.fn(() => 'text-1'),
      children: [],
      translate: vi.fn(),
      getComponent: vi.fn(() => ({ setTextWidth, setTextHeight, setFontSize, setLineHeight })),
      transform: {
        setSize,
        scaleBy,
        getParentMatrix: vi.fn(() => new Matrix4()),
        updateLocalMatrix: vi.fn(),
      },
    };
    const { service, renderer } = createItemService({ store: createMockStore([textItem]) });

    renderer.player.getCompositions = vi.fn(() => ([{
      engine: { effectsObjectServer: { objectsCache: {} } },
      sceneRoot: { id: 'root', children: [playerItem] },
      items: [playerItem],
      getComponent: vi.fn(() => undefined),
    }])) as unknown as typeof renderer.player.getCompositions;

    service.updateTextItemBox('text-1', [130, 120], 60, {
      scale: [1, 1],
      height: 48,
      fontSize: 32,
      lineHeight: 40,
    });

    expect(setTextWidth).toHaveBeenCalledWith(60);
    expect(setTextHeight).toHaveBeenCalledWith(48);
    expect(setFontSize).toHaveBeenCalledWith(32);
    expect(setLineHeight).toHaveBeenCalledWith(40);
    expect(scaleBy).toHaveBeenCalledWith(1 / 1.02, 1, 1);
    expect(setSize).not.toHaveBeenCalled();
    expect(textItem.property.position).toEqual([130, 120]);
    expect(textItem.property.width).toBe(60);
    expect(textItem.property.height).toBe(48);
    expect(textItem.property.scale).toEqual([1, 1]);
    expect(textItem.property.fontSize).toBe(32);
    expect(textItem.property.lineHeight).toBe(40);
  });
});

describe('ItemService - moveItem', () => {
  it('不存在的元素不应报错', () => {
    const { service } = createItemService();

    expect(() => service.moveItem('not-exist', [50, 50])).not.toThrow();
  });
});

describe('ItemService - getPixelBox', () => {
  it('应返回元素的包围盒', () => {
    const item = createMockSpriteItem('item-1');
    const { service } = createItemService({ store: createMockStore([item]) });

    const box = service.getPixelBox('item-1');

    expect(box).toBeDefined();
    expect(box.isEmpty()).toBe(false);
  });

  it('Group 应返回子元素包围盒的并集', () => {
    const child = createMockSpriteItem('child-1');
    const group = new GroupItem({
      id: 'group-1',
      name: 'group',
      isCoreEditable: true,
      children: ['child-1'],
      property: { position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 0, height: 0 },
    });
    const { service } = createItemService({ store: createMockStore([group, child]) });

    const childBox = service.getPixelBox('child-1');
    const groupBox = service.getPixelBox('group-1');

    expect(groupBox.min.x).toBe(childBox.min.x);
    expect(groupBox.min.y).toBe(childBox.min.y);
    expect(groupBox.max.x).toBe(childBox.max.x);
    expect(groupBox.max.y).toBe(childBox.max.y);
  });

  it('不存在的元素应返回空包围盒', () => {
    const { service } = createItemService();

    const box = service.getPixelBox('not-exist');

    expect(box.isEmpty()).toBe(true);
  });
});

describe('ItemService - getFrameChildPixelBox', () => {
  it('叶子元素应等价于 getPixelBox', () => {
    const item = createMockSpriteItem('leaf-1');
    const { service } = createItemService({ store: createMockStore([item]) });

    const box = service.getFrameChildPixelBox('leaf-1');

    expect(box.isEmpty()).toBe(false);
    expect(box.min.x).toBeCloseTo(50, 5);
    expect(box.min.y).toBeCloseTo(150, 5);
    expect(box.max.x).toBeCloseTo(150, 5);
    expect(box.max.y).toBeCloseTo(250, 5);
  });

  it('Group（空节点）应返回所有后代包围盒的递归并集（组作为画板单 cell）', () => {
    const childA = createMockSpriteItem('child-a');
    const childB = {
      ...createMockSpriteItem('child-b'),
      property: { position: [300, 400], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 100, image: 't.png' },
      toSchema: vi.fn(() => ({
        id: 'child-b',
        type: ArtisItemType.SPRITE,
        name: 'sprite',
        property: { position: [300, 400], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 100, image: 't.png' },
      })),
    };
    const groupItem = new GroupItem({
      id: 'group-1',
      name: 'group',
      isCoreEditable: true,
      children: ['child-a', 'child-b'],
      property: { position: [200, 300], rotation: [0, 0, 0], scale: [1, 1], width: 0, height: 0 },
    });
    const { service } = createItemService({ store: createMockStore([groupItem, childA, childB]) });

    const box = service.getFrameChildPixelBox('group-1');

    expect(box.isEmpty()).toBe(false);
    expect(box.min.x).toBeCloseTo(50, 5);
    expect(box.min.y).toBeCloseTo(150, 5);
    expect(box.max.x).toBeCloseTo(350, 5);
    expect(box.max.y).toBeCloseTo(450, 5);
    const center = box.getCenter(new Vector2());

    expect(center.x).toBeCloseTo(200, 5);
    expect(center.y).toBeCloseTo(300, 5);
  });

  it('不存在的元素应返回空包围盒', () => {
    const { service } = createItemService();

    const box = service.getFrameChildPixelBox('not-exist');

    expect(box.isEmpty()).toBe(true);
  });
});

describe('ItemService - frame 相关委托', () => {
  it('moveItemsToFrame 应委托给 FrameService', () => {
    const { service, frameService } = createItemService();

    service.moveItemsToFrame(['item-1'], 'frame-1');

    expect(frameService.moveItemsToFrame).toHaveBeenCalledWith(['item-1'], 'frame-1');
  });

  it('moveItemsOutOfFrame 应委托给 FrameService', () => {
    const { service, frameService } = createItemService();

    service.moveItemsOutOfFrame(['item-1']);

    expect(frameService.moveItemsOutOfFrame).toHaveBeenCalledWith(['item-1']);
  });

  it('updateFrameLayoutMode 应委托给 FrameService', () => {
    const { service, frameService } = createItemService();

    service.updateFrameLayoutMode('frame-1', 'auto');

    expect(frameService.updateFrameLayoutMode).toHaveBeenCalledWith('frame-1', 'auto');
  });

  it('updateFrameChildren 应委托给 FrameService', () => {
    const { service, frameService } = createItemService();

    service.updateFrameChildren('frame-1', ['item-1', 'item-2']);

    expect(frameService.updateFrameChildren).toHaveBeenCalledWith('frame-1', ['item-1', 'item-2']);
  });

  it('applyFrameAutoLayout 应委托给 FrameService', () => {
    const { service, frameService } = createItemService();

    service.applyFrameAutoLayout('frame-1');

    expect(frameService.applyFrameAutoLayout).toHaveBeenCalledWith('frame-1');
  });
});

describe('ItemService.createItemCore · GENERATOR 短路创建', () => {
  it.each([GeneratorType.IMAGE, GeneratorType.VIDEO])('preserves an explicit name when creating generated %s media directly', generatorType => {
    const { service } = createItemService();
    const createSprite = vi.spyOn(service.creatorService, 'createSpriteItem').mockImplementation(() => ({ artisItem: new SpriteItem({ id: 'sprite', name: '工具生成器产品海报' }) }));
    const createVideo = vi.spyOn(service.creatorService, 'createVideoItem').mockImplementation(() => ({ artisItem: new VideoItem({ id: 'video', name: '工具生成器产品海报' }) }));

    service.createItemCore({ ...genSchema(generatorType, 'generated.asset'), name: '工具生成器产品海报' });

    expect((generatorType === GeneratorType.IMAGE ? createSprite : createVideo).mock.calls[0][1].name).toBe('工具生成器产品海报');
  });

  // Create a resource-aware generator to create the target media element and remove the generator suffix from the name.
  function genSchema (generatorType: GeneratorType, resourceUrl?: string): ItemSchema {
    return {
      type: ArtisItemType.GENERATOR,
      name: generatorType === GeneratorType.VIDEO ? '视频生成器' : '图片生成器',
      property: {
        generatorType,
        width: 300,
        height: 300,
        position: [0, 0],
        resourceUrl,
      },
    };
  }

  it('带 resourceUrl 的图片生成器 → 短路直建 sprite,不经 createGeneratorItem', () => {
    const { service } = createItemService();
    const spriteStub = createMockSpriteItem('sprite-1');
    const createSprite = vi.spyOn(service.creatorService, 'createSpriteItem').mockImplementation(() => ({ artisItem: spriteStub as unknown as SpriteItem }));
    const createVideo = vi.spyOn(service.creatorService, 'createVideoItem').mockImplementation(() => ({ artisItem: createMockSpriteItem('video-1') as unknown as VideoItem }));
    const createGen = vi.spyOn(service.creatorService, 'createGeneratorItem').mockImplementation(() => createMockSpriteItem('gen-1') as unknown as GeneratorItem);

    const result = service.createItemCore(genSchema(GeneratorType.IMAGE, 'img.png'));

    expect(createSprite).toHaveBeenCalledTimes(1);
    expect(createSprite.mock.calls[0][1].name).toBe('图片');
    expect(createSprite.mock.calls[0][1].resourceUrl).toBe('img.png');
    expect(createVideo).not.toHaveBeenCalled();
    expect(createGen).not.toHaveBeenCalled();
    expect(result.id).toBe('sprite-1');
  });

  it('带 resourceUrl 的视频生成器 → 短路直建 video,不经 createGeneratorItem', () => {
    const { service } = createItemService();
    const videoStub = createMockSpriteItem('video-1');
    const createSprite = vi.spyOn(service.creatorService, 'createSpriteItem').mockImplementation(() => ({ artisItem: createMockSpriteItem('sprite-1') as unknown as SpriteItem }));
    const createVideo = vi.spyOn(service.creatorService, 'createVideoItem').mockImplementation(() => ({ artisItem: videoStub as unknown as VideoItem }));
    const createGen = vi.spyOn(service.creatorService, 'createGeneratorItem').mockImplementation(() => createMockSpriteItem('gen-1') as unknown as GeneratorItem);

    const result = service.createItemCore(genSchema(GeneratorType.VIDEO, 'v.mp4'));

    expect(createVideo).toHaveBeenCalledTimes(1);
    expect(createVideo.mock.calls[0][1].name).toBe('视频');
    expect(createVideo.mock.calls[0][1].videoUrl).toBe('v.mp4');
    expect(createSprite).not.toHaveBeenCalled();
    expect(createGen).not.toHaveBeenCalled();
    expect(result.id).toBe('video-1');
  });

  it('无 resourceUrl → 仍建生成器占位(行为不变)', () => {
    const { service } = createItemService();
    const createSprite = vi.spyOn(service.creatorService, 'createSpriteItem').mockImplementation(() => createMockSpriteItem('sprite-1') as unknown as { artisItem: SpriteItem; resourcePromise?: Promise<void> });
    const createVideo = vi.spyOn(service.creatorService, 'createVideoItem').mockImplementation(() => createMockSpriteItem('video-1') as unknown as { artisItem: VideoItem; resourcePromise?: Promise<void> });
    const createGen = vi.spyOn(service.creatorService, 'createGeneratorItem').mockImplementation(() => createMockSpriteItem('gen-1') as unknown as GeneratorItem);

    const result = service.createItemCore(genSchema(GeneratorType.IMAGE));

    expect(createGen).toHaveBeenCalledTimes(1);
    expect(createSprite).not.toHaveBeenCalled();
    expect(createVideo).not.toHaveBeenCalled();
    expect(result.id).toBe('gen-1');
  });
});

describe('ItemService.createItemCore · 基础 Schema 元数据', () => {
  it.each([undefined, '官网首屏'])('preserves an explicit Frame name or its default: %s', name => {
    const { service } = createItemService();
    const frame = new FrameItem({ id: 'frame', name: name ?? '画板' });
    const createFrame = vi.spyOn(service.creatorService, 'createFrameItemSync').mockReturnValue(frame);

    vi.spyOn(service.creatorService, 'loadFrameAssetFor').mockResolvedValue();
    service.createItemCore({ type: ArtisItemType.FRAME, name, property: { width: 100, height: 100, position: [0, 0], layoutMode: FrameLayoutMode.FREE, children: [] } });

    expect(createFrame.mock.calls[0][1].name).toBe(name ?? '画板');
  });

  it.each([undefined, '品牌标志入场动效'])('preserves an explicit Effects name or its default: %s', name => {
    const { service } = createItemService();
    const effects = new EffectsItem({ id: 'effects', name: name ?? '动效' });
    const createEffects = vi.spyOn(service.creatorService, 'createEffectsItem').mockReturnValue({ artisItem: effects });

    service.createItemCore({ type: ArtisItemType.EFFECTS, name, property: { effects: '', width: 100, height: 100, position: [0, 0] } });

    expect(createEffects.mock.calls[0][1].name).toBe(name ?? '动效');
  });

  it('creates Effects with its wrapper background color', () => {
    const { service } = createItemService();
    const effects = new EffectsItem({ id: 'effects', name: '动效' });
    const createEffects = vi.spyOn(service.creatorService, 'createEffectsItem').mockReturnValue({ artisItem: effects });

    service.createItemCore({
      type: ArtisItemType.EFFECTS,
      name: '动效',
      property: { effects: '', width: 100, height: 100, position: [0, 0], backgroundColor: [1, 1, 1, 0] },
    });

    expect(createEffects.mock.calls[0][1].backgroundColor).toEqual([1, 1, 1, 0]);
  });

  it('把非默认基础字段写入模型并隔离 extension 输入引用', () => {
    const { service, renderer } = createItemService();
    const item = new SpriteItem({ id: 'sprite-1', name: 'Sprite' });
    const setVisible = vi.fn();

    item.vfxItemId = 'item-1';
    Object.assign(renderer.player.composition.items[0], { isVisible: true, setVisible });
    vi.spyOn(service.creatorService, 'createSpriteItem').mockImplementation(() => ({ artisItem: item }));
    const schema: ItemSchema = {
      schemaVersion: 1,
      type: ArtisItemType.SPRITE,
      id: 'sprite-1',
      name: 'Sprite',
      duration: 42,
      delay: 3,
      endBehavior: spec.EndBehavior.destroy,
      visible: false,
      isLocked: true,
      isCoreEditable: false,
      extension: { nested: { value: 1 } },
      property: { image: 'a.png', width: 100, height: 80, position: [0, 0] },
    };

    service.createItemCore(schema)
    ;((schema.extension!.nested as { value: number })).value = 2;

    expect(item).toMatchObject({
      duration: 42,
      delay: 3,
      endBehavior: spec.EndBehavior.destroy,
      visible: false,
      isLocked: true,
      isCoreEditable: false,
    });
    expect(item.getExtension('nested')).toEqual({ value: 1 });
    expect(setVisible).toHaveBeenCalledExactlyOnceWith(false);
  });
});

describe('ItemService.setItemVisibility', () => {
  it('按命令同步动效容器和预合成的可见性，并支持撤销', () => {
    const effect = new EffectsItem({ id: 'item-1', name: '动效' });
    const { service, renderer } = createItemService({ store: createMockStore([effect]) });
    const composition = {
      getInstanceId: () => 'composition-1',
      isVisible: true,
      setVisible (visible: boolean) { this.isVisible = visible; },
    };
    const runtimeItem = Object.assign(renderer.player.composition.items[0], {
      children: [composition],
      isVisible: true,
      setVisible (visible: boolean) { this.isVisible = visible; },
    });

    effect.vfxItemId = 'item-1';
    effect.subCompositionItemId = 'composition-1';
    const command = new ItemSetVisibilityCommand({ itemService: service, itemIds: [effect.id], visible: false });

    command.execute();
    expect([effect.visible, runtimeItem.isVisible, composition.isVisible]).toEqual([false, false, false]);

    command.undo();
    expect([effect.visible, runtimeItem.isVisible, composition.isVisible]).toEqual([true, true, true]);
  });
});

describe('ItemService.updateSpriteImage · 薄委托(switchItemAsset 收口后)', () => {
  // The `ItemService` is responsible for loading and saving state, while resource application and release are handled by the `ItemAssetService`.
  function makeSprite (id: string, image: string): SpriteItem {
    return new SpriteItem({ id, name: id, isCoreEditable: false, property: { image } });
  }

  it('非 sprite(元素不存在) → 不委托、不写 property、不 gotoEdit', async () => {
    const { service, renderer } = createItemService();
    const spy = vi.spyOn(service.assetService, 'updateSpriteImage');

    await service.updateSpriteImage('nope', 'img.png');
    expect(spy).not.toHaveBeenCalled();
    expect(renderer.gotoEdit).not.toHaveBeenCalled();
  });

  it('assetService 返回 true → 写 property.image + gotoEdit', async () => {
    const sprite = makeSprite('s1', 'old.png');
    const { service, renderer } = createItemService({ store: createMockStore([sprite]) });

    vi.spyOn(service.assetService, 'updateSpriteImage').mockResolvedValue(true);
    await service.updateSpriteImage('s1', 'new.png');
    expect(service.assetService.updateSpriteImage).toHaveBeenCalledWith('s1', 'new.png', expect.objectContaining({ shouldApply: expect.any(Function) }));
    expect(sprite.property.image).toBe('new.png');
    expect(renderer.gotoEdit).toHaveBeenCalled();
  });

  it('assetService 返回 false → 不写 property.image、不 gotoEdit(力学失败兜底)', async () => {
    const sprite = makeSprite('s1', 'old.png');
    const { service, renderer } = createItemService({ store: createMockStore([sprite]) });

    vi.spyOn(service.assetService, 'updateSpriteImage').mockResolvedValue(false);
    await service.updateSpriteImage('s1', 'new.png');
    expect(sprite.property.image).toBe('old.png');
    expect(renderer.gotoEdit).not.toHaveBeenCalled();
  });
});

describe('ItemService · sprite/video 自适应尺寸 sizeMode (auto/fixed)', () => {
  // auto size follows original resource dimensions; explicit width/height changes switch to fixed, while scaling alone does not.
  function makeSprite (id: string, sizeMode: 'auto' | 'fixed', width: number, height: number): SpriteItem {
    return new SpriteItem({
      id,
      name: id,
      isCoreEditable: false,
      property: { image: 'img.png', width, height, sizeMode },
    });
  }

  it('createItemCore: sprite 未指定 width/height → 推导 auto + 300×300 占位', () => {
    const { service } = createItemService();
    const createSprite = vi.spyOn(service.creatorService, 'createSpriteItem').mockImplementation((() => {
      const item = makeSprite('s-auto', 'auto', 300, 300);

      return { artisItem: item, resourcePromise: undefined };
    }));

    service.createItemCore({
      type: ArtisItemType.SPRITE,
      name: '图片',
      property: { image: 'img.png', position: [0, 0] },
    });

    expect(createSprite).toHaveBeenCalledTimes(1);
    expect(createSprite.mock.calls[0][1].width).toBe(300);
    expect(createSprite.mock.calls[0][1].height).toBe(300);
    expect(createSprite.mock.calls[0][1].resourceUrl).toBe('img.png');
    expect(createSprite.mock.calls[0][1].sizeMode).toBe('auto');
  });

  it('createItemCore: 显式指定 width/height → 推导 fixed,透传 fixed', () => {
    const { service } = createItemService();
    const createSprite = vi.spyOn(service.creatorService, 'createSpriteItem').mockImplementation((() => {
      const item = makeSprite('s-fixed', 'fixed', 300, 279);

      return { artisItem: item, resourcePromise: undefined };
    }));

    service.createItemCore({
      type: ArtisItemType.SPRITE,
      name: '图片',
      property: { image: 'img.png', position: [0, 0], width: 300, height: 279 },
    });

    expect(createSprite.mock.calls[0][1].sizeMode).toBe('fixed');
  });

  it('createItemCore: video 未指定尺寸 → auto + 400×300 占位', () => {
    const { service } = createItemService();
    const createVideo = vi.spyOn(service.creatorService, 'createVideoItem').mockImplementation((() => {
      const item = new VideoItem({
        id: 'v-auto', name: 'v', isCoreEditable: false,
        property: { video: 'v.mp4', width: 400, height: 300, sizeMode: 'auto' },
      });

      return { artisItem: item, resourcePromise: undefined };
    }));

    service.createItemCore({
      type: ArtisItemType.VIDEO,
      name: '视频',
      property: { video: 'v.mp4', position: [0, 0] },
    });

    expect(createVideo.mock.calls[0][1].width).toBe(400);
    expect(createVideo.mock.calls[0][1].height).toBe(300);
    expect(createVideo.mock.calls[0][1].videoUrl).toBe('v.mp4');
    expect(createVideo.mock.calls[0][1].sizeMode).toBe('auto');
  });

  it('applyAutoSizeByElementAsset: auto + entry 有宽高 → 写 property 尺寸 + setSize + gotoEdit(收敛)', () => {
    const sprite = makeSprite('s1', 'auto', 300, 300);
    const { service, renderer, assetManager, interactionService } = createItemService({ store: createMockStore([sprite]) });
    const setSize = vi.fn();
    const updateLocalMatrix = vi.fn();

    assetManager.getBoundAssets = vi.fn(() => [{ type: 'image', width: 300, height: 279 }]) as unknown as typeof assetManager.getBoundAssets;

    ; (service as unknown as { findPlayerItemById: (id: string) => object }).findPlayerItemById = () => ({ transform: { setSize, updateLocalMatrix }, getInstanceId: () => 's1' });
    interactionService.getWorldSizeByPixelSize = vi.fn((p: Vector2) => p);

    service.applyAutoSizeByElementAsset('s1');

    expect(sprite.property.width).toBe(300);
    expect(sprite.property.height).toBe(279);
    expect(setSize).toHaveBeenCalled();
    expect(renderer.gotoEdit).toHaveBeenCalled();
  });

  it('applyAutoSizeByElementAsset: fixed → 不动尺寸、不 gotoEdit', () => {
    const sprite = makeSprite('s1', 'fixed', 300, 279);
    const { service, renderer, assetManager } = createItemService({ store: createMockStore([sprite]) });

    assetManager.getBoundAssets = vi.fn(() => [{ type: 'image', width: 999, height: 999 }]) as unknown as typeof assetManager.getBoundAssets;

    service.applyAutoSizeByElementAsset('s1');

    expect(sprite.property.width).toBe(300);
    expect(renderer.gotoEdit).not.toHaveBeenCalled();
  });

  it('applyAutoSizeByElementAsset: auto 但 entry 宽高为 0 → 维持占位、不 gotoEdit(兜底)', () => {
    const sprite = makeSprite('s1', 'auto', 300, 300);
    const { service, renderer, assetManager } = createItemService({ store: createMockStore([sprite]) });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

    assetManager.getBoundAssets = vi.fn(() => [{ type: 'image', width: 0, height: 0 }]) as unknown as typeof assetManager.getBoundAssets;

    service.applyAutoSizeByElementAsset('s1');

    expect(sprite.property.width).toBe(300);
    expect(renderer.gotoEdit).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('applyAutoSizeByElementAsset: 尺寸与当前相同时 → 跳过(不写、不 gotoEdit)', () => {
    const sprite = makeSprite('s1', 'auto', 300, 279);
    const { service, renderer, assetManager } = createItemService({ store: createMockStore([sprite]) });

    assetManager.getBoundAssets = vi.fn(() => [{ type: 'image', width: 300, height: 279 }]) as unknown as typeof assetManager.getBoundAssets;

    service.applyAutoSizeByElementAsset('s1');

    expect(renderer.gotoEdit).not.toHaveBeenCalled();
  });

  it('markFixedSizeIfAuto: sprite auto → 转 fixed;非 sprite/video 不动;text 不受影响', () => {
    const sprite = makeSprite('s1', 'auto', 300, 300);
    const { service } = createItemService({ store: createMockStore([sprite]) });

    service.markFixedSizeIfAuto('s1');

    expect(sprite.sizeMode).toBe('fixed');
  });

  it('markFixedSizeIfAuto: 已是 fixed → 幂等不变', () => {
    const sprite = makeSprite('s1', 'fixed', 300, 279);
    const { service } = createItemService({ store: createMockStore([sprite]) });

    service.markFixedSizeIfAuto('s1');

    expect(sprite.sizeMode).toBe('fixed');
  });

  it('ItemTransformCommand 带 width/height → 触发 markFixedSizeIfAuto(auto 转 fixed)', () => {
    const sprite = makeSprite('s1', 'auto', 300, 300);
    const { service, store } = createItemService({ store: createMockStore([sprite]) });

    vi.spyOn(service, 'updateItemTransform').mockImplementation(() => { });
    vi.spyOn(service, 'markFixedSizeIfAuto').mockImplementation(() => {
      sprite.property.sizeMode = 'fixed';
    });

    const cmd = new ItemTransformCommand({
      itemId: 's1',
      newTransform: { width: 300, height: 279 },
      itemService: service,
      store,
    });

    cmd.execute();

    expect(service.markFixedSizeIfAuto).toHaveBeenCalledWith('s1');
    expect(sprite.sizeMode).toBe('fixed');
  });

  it('ItemTransformCommand 仅改 scale(模拟 gizmo transform.scale) → 不触发 markFixedSizeIfAuto(不退 auto)', () => {
    const sprite = makeSprite('s1', 'auto', 300, 300);
    const { service, store } = createItemService({ store: createMockStore([sprite]) });

    vi.spyOn(service, 'updateItemTransform').mockImplementation(() => { });
    const markSpy = vi.spyOn(service, 'markFixedSizeIfAuto').mockImplementation(() => { });

    const cmd = new ItemTransformCommand({
      itemId: 's1',
      newTransform: { scale: [1.5, 1.5] },
      itemService: service,
      store,
    });

    cmd.execute();

    expect(markSpy).not.toHaveBeenCalled();
    expect(sprite.sizeMode).toBe('auto');
  });
});

/**
 * The resource class element URL is a placeholder, loading, and replacement loop.
 *
 * Coverage:
 * - markResourcePending for an empty URL video placeholder (handled by createVideoItem in the empty URL branch)
 * - pending video + replaceSourceSilent with a valid resource → exit loading + clear marker through finally cleanup
 * - pending video + replaceSourceSilent with a bad url → set loadError + exit loading + clear marker
 * - Do not create a loading record when non-placeholder resources are silently replaced without a prompt.
 * - removeItem on a pending video → clean up loading
 * - updateVideoContent through video.setSource → clear the pending marker
 * - Empty url with createEffectsItem → no throw, create placeholder + loading + pendingResource=true, without calling loadEffectsAsset.
 * - pending effects + successful replaceSourceSilent → exit loading + clear marker + write property.effects
 * - pending effects + failed replaceSourceSilent → record loadError + exit loading + clear marker
 */
describe('ItemService · 资源类元素空 url 占位 loading 闭环', () => {
  function makePendingSprite (id: string, image = ''): SpriteItem {
    const sprite = new SpriteItem({
      id,
      name: 'sprite',
      isCoreEditable: true,
      property: {
        position: [100, 200],
        rotation: [0, 0, 0],
        scale: [1, 1],
        width: 100,
        height: 100,
        image,
        sizeMode: 'auto',
      },
    });

    sprite.vfxItemId = id;
    sprite.pendingResource = true;

    return sprite;
  }

  function makePendingVideo (id: string, video = ''): VideoItem {
    const v = new VideoItem({
      id,
      name: 'v',
      isCoreEditable: true,
      property: {
        position: [100, 200],
        rotation: [0, 0, 0],
        scale: [1, 1],
        width: 0,
        height: 0,
        video,
        sizeMode: 'auto' as const,
      },
    });

    v.vfxItemId = id;
    v.pendingResource = true;

    return v;
  }

  function setupWithRegistry (items: ArtisItem[]) {
    const ret = createItemService({ store: createMockStore(items) });

    // Register the elementId↔vfxItemId mapping to make toVfxItemId effective (Artis RegistryIdentityStrategy).
    for (const it of items) {
      ; (ret.service as unknown as { identityStrategy: ElementIdentityStrategy }).identityStrategy.registerMapping(it.id, it.vfxItemId ?? it.id);
    }

    return ret;
  }

  it('纯空白 sprite url 创建 → 归一为空值、挂 loading 且不发起加载', () => {
    const { service, loadingManager } = createItemService();
    const removeSelectedItems = vi.fn();

    loadingManager.on('removeselecteditems', removeSelectedItems);
    const stubItem = {
      getInstanceId: vi.fn(() => 's-empty'),
      duration: 0,
      endBehavior: 0,
      transform: { setSize: vi.fn(), setPosition: vi.fn(), setRotation: vi.fn(), setScale: vi.fn() },
    } as unknown as VFXItem;
    const createSpriteSpy = vi.spyOn(DefaultVFXItems, 'createSprite').mockReturnValue(stubItem);
    const loadSpy = vi.spyOn(service.creatorService as unknown as CreatorServiceSpyPort, 'loadItemAsset').mockResolvedValue(undefined);

    const { artisItem, resourcePromise } = service.creatorService.createSpriteItem('s-empty', {
      name: 'sprite',
      pixelPosition: [0, 0],
      rotation: 0,
      scale: [1, 1],
      width: 100,
      height: 100,
      worldSize: [1, 1],
      worldPosition: new Vector3(),
      worldRotation: new Vector3(),
      worldScale: new Vector3(),
      resourceUrl: '   ',
      sizeMode: 'fixed',
      loadingTips: { type: 'text', text: '图片生成中' },
    });

    expect(artisItem.property.image).toBe('');
    expect(artisItem.property.loadingTips).toEqual({ type: 'text', text: '图片生成中' });
    expect(artisItem.pendingResource).toBe(true);
    expect(resourcePromise).toBeUndefined();
    expect(loadSpy).not.toHaveBeenCalled();
    expect(loadingManager.get('s-empty')).toMatchObject({ type: 'text', text: '图片生成中' });
    expect(removeSelectedItems).not.toHaveBeenCalled();

    createSpriteSpy.mockRestore();
    loadSpy.mockRestore();
  });

  it('资源加载期间保留当前选区', async () => {
    const sprite = makePendingSprite('s-loading', 'old.png');

    sprite.pendingResource = false;
    const { service, loadingManager } = setupWithRegistry([sprite]);
    const removeSelectedItems = vi.fn();

    loadingManager.on('removeselecteditems', removeSelectedItems);
    vi.spyOn(service.assetService, 'loadItemAsset').mockResolvedValue({} as unknown as AssetLoadResult);

    await service.loadItemAsset('s-loading', 'https://cdn/new.png');

    expect(removeSelectedItems).not.toHaveBeenCalled();
    expect(loadingManager.ids).not.toContain('s-loading');
  });

  it('pending sprite replace 成功 → 原子写 URL、清 pending 并退出 loading', async () => {
    const sprite = makePendingSprite('s-1');
    const { service, loadingManager } = setupWithRegistry([sprite]);

    loadingManager.add('s-1');
    vi.spyOn(service.assetService, 'updateSpriteImage').mockResolvedValue(true);
    vi.spyOn(service, 'applyAutoSizeByElementAsset').mockImplementation(() => { });

    const ok = await service.replaceSourceSilent('s-1', ' https://cdn/new.png ');

    expect(ok).toBe(true);
    expect(sprite.property.image).toBe('https://cdn/new.png');
    expect(sprite.pendingResource).toBe(false);
    expect(sprite.loadError).toBeNull();
    expect(loadingManager.ids).not.toContain('s-1');
  });

  it('pending sprite replace 失败 → 保留旧 URL、记录错误并退出 loading', async () => {
    const sprite = makePendingSprite('s-1');
    const { service, loadingManager } = setupWithRegistry([sprite]);

    loadingManager.add('s-1');
    vi.spyOn(service.assetService, 'updateSpriteImage').mockRejectedValue(new Error('image load fail'));

    const ok = await service.replaceSourceSilent('s-1', 'https://cdn/bad.png');

    expect(ok).toBe(false);
    expect(sprite.property.image).toBe('');
    expect(sprite.pendingResource).toBe(false);
    expect(sprite.loadError).toEqual(expect.objectContaining({ message: 'image load fail' }));
    expect(loadingManager.ids).not.toContain('s-1');
  });

  it('ready sprite replace 纯空白 → 不 fetch，转为 pending 并持续 loading', async () => {
    const sprite = makePendingSprite('s-1', 'old.png');

    sprite.pendingResource = false;
    sprite.property.loadingTips = { type: 'text', text: '等待新资源' };
    const { service, loadingManager } = setupWithRegistry([sprite]);
    const updateSpy = vi.spyOn(service.assetService, 'updateSpriteImage');

    const ok = await service.replaceSourceSilent('s-1', ' \t ');

    expect(ok).toBe(true);
    expect(sprite.property.image).toBe('');
    expect(sprite.pendingResource).toBe(true);
    expect(updateSpy).not.toHaveBeenCalled();
    expect(loadingManager.get('s-1')).toMatchObject({ type: 'text', text: '等待新资源' });
  });

  it('pending 期间更新或清除 loadingTips → property 与当前文案同步', () => {
    const sprite = makePendingSprite('s-tip');

    sprite.property.loadingTips = { type: 'text', text: '排队中' };
    const { service, loadingManager } = setupWithRegistry([sprite]);

    loadingManager.add('s-tip');
    loadingManager.update('s-tip', { type: LoadingTextTipType.TEXT, text: '排队中' });

    service.updateItemLoadingTips('s-tip', { type: 'text', text: '生成中' });
    expect(sprite.property.loadingTips).toEqual({ type: 'text', text: '生成中' });
    expect(loadingManager.get('s-tip')).toMatchObject({ type: 'text', text: '生成中' });

    service.updateItemLoadingTips('s-tip');
    expect(sprite.property.loadingTips).toBeUndefined();
    expect(loadingManager.get('s-tip')).toMatchObject({ type: 'text', text: '' });
  });

  it('sprite.setSource undo 回空值 → 进入 pending/loading，且不请求空 URL', async () => {
    const sprite = makePendingSprite('s-undo', 'current.png');

    sprite.pendingResource = false;
    const { service, loadingManager } = setupWithRegistry([sprite]);
    const updateSpy = vi.spyOn(service.assetService, 'updateSpriteImage');

    await service.updateSpriteImage('s-undo', '');

    expect(sprite.property.image).toBe('');
    expect(sprite.pendingResource).toBe(true);
    expect(updateSpy).not.toHaveBeenCalled();
    expect(loadingManager.ids).toContain('s-undo');
  });

  it('并发 replace 仅最后一次可提交，旧请求先完成时不提前关闭 loading', async () => {
    const video = makePendingVideo('v-race');
    const { service, loadingManager } = setupWithRegistry([video]);

    loadingManager.add('v-race');
    let resolveFirst!: () => void;
    let resolveSecond!: () => void;
    const firstGate = new Promise<void>(resolve => {
      resolveFirst = resolve;
    });
    const secondGate = new Promise<void>(resolve => {
      resolveSecond = resolve;
    });

    vi.spyOn(service.assetService, 'switchVideoAsset').mockImplementation(async (_id, url, { shouldApply } = {}) => {
      await (url.endsWith('first.mp4') ? firstGate : secondGate);

      return shouldApply?.() ?? true;
    });
    vi.spyOn(service, 'applyAutoSizeByElementAsset').mockImplementation(() => { });

    const first = service.replaceSourceSilent('v-race', 'https://cdn/first.mp4');
    const second = service.replaceSourceSilent('v-race', 'https://cdn/second.mp4');

    resolveFirst();
    await first;

    expect(video.property.video).toBe('');
    expect(video.pendingResource).toBe(true);
    expect(loadingManager.ids).toContain('v-race');

    resolveSecond();
    await expect(second).resolves.toBe(true);
    expect(video.property.video).toBe('https://cdn/second.mp4');
    expect(video.pendingResource).toBe(false);
    expect(loadingManager.ids).not.toContain('v-race');
  });

  it('replace 加载中删除元素 → 淘汰在途提交并回收 loading', async () => {
    const video = makePendingVideo('v-delete');
    const { service, loadingManager } = setupWithRegistry([video]);

    loadingManager.add('v-delete');
    let resolveLoad!: () => void;
    const gate = new Promise<void>(resolve => {
      resolveLoad = resolve;
    });

    vi.spyOn(service.assetService, 'switchVideoAsset').mockImplementation(async (_id, _url, { shouldApply } = {}) => {
      await gate;

      return shouldApply?.() ?? true;
    });
    vi.spyOn(service, 'findPlayerItemById').mockReturnValue(undefined);

    const replacing = service.replaceSourceSilent('v-delete', 'https://cdn/new.mp4');

    service.removeItem('v-delete');
    resolveLoad();

    await expect(replacing).resolves.toBe(false);
    expect(video.property.video).toBe('');
    expect(loadingManager.ids).not.toContain('v-delete');
  });

  it('pending video + replaceSourceSilent 成功 → 退 loading + 清 pendingResource', async () => {
    const v = makePendingVideo('v-1');
    const { service, loadingManager } = setupWithRegistry([v]);

    loadingManager.add('v-1', { type: LoadingTextTipType.TEXT, text: '', clearSelected: false });
    vi.spyOn(service.assetService, 'switchVideoAsset').mockResolvedValue(true);
    vi.spyOn(service, 'applyAutoSizeByElementAsset').mockImplementation(() => { });

    const ok = await service.replaceSourceSilent('v-1', 'https://online.mp4');

    expect(ok).toBe(true);
    expect(v.pendingResource).toBe(false);
    expect(loadingManager.ids).not.toContain('v-1');
  });

  it('pending video + replaceSourceSilent 失败 → 记 loadError + 退 loading + 清标记', async () => {
    const v = makePendingVideo('v-1');
    const { service, loadingManager } = setupWithRegistry([v]);

    loadingManager.add('v-1', { type: LoadingTextTipType.TEXT, text: '', clearSelected: false });
    vi.spyOn(service.assetService, 'switchVideoAsset').mockRejectedValue(new Error('load fail'));

    const ok = await service.replaceSourceSilent('v-1', 'https://bad.mp4');

    expect(ok).toBe(false);
    expect(v.pendingResource).toBe(false);
    expect(loadingManager.ids).not.toContain('v-1');
    expect(v.loadError).toBeDefined();
    expect(service.getLoadError('v-1')).toBeTruthy();
  });

  it('非占位(在线→在线) replaceSourceSilent → 不挂 loading（静默契约不破）', async () => {
    const v = makePendingVideo('v-1', 'https://old.mp4');

    v.pendingResource = undefined;
    const { service, loadingManager } = setupWithRegistry([v]);

    vi.spyOn(service.assetService, 'switchVideoAsset').mockResolvedValue(true);
    vi.spyOn(service, 'applyAutoSizeByElementAsset').mockImplementation(() => { });

    await service.replaceSourceSilent('v-1', 'https://new.mp4');

    expect(loadingManager.ids).not.toContain('v-1');
    expect(v.pendingResource).toBeUndefined();
  });

  it('removeItem pending video → 回收 loading + 清标记', () => {
    const v = makePendingVideo('v-1');
    const { service, loadingManager } = setupWithRegistry([v]);

    loadingManager.add('v-1', { type: LoadingTextTipType.TEXT, text: '', clearSelected: false });
    vi.spyOn(service, 'findPlayerItemById').mockReturnValue(undefined);

    service.removeItem('v-1');

    expect(loadingManager.ids).not.toContain('v-1');
  });

  it('updateVideoContent(video.setSource) → 加载完成后清 pending 标记 + 写 property.video', async () => {
    const v = makePendingVideo('v-1');
    const { service } = setupWithRegistry([v]);

    vi.spyOn(service, 'findPlayerItemById').mockReturnValue({ getComponent: () => undefined } as unknown as VFXItem);
    vi.spyOn(service.assetService, 'switchVideoAsset').mockResolvedValue(true);
    vi.spyOn(service, 'applyAutoSizeByElementAsset').mockImplementation(() => { });

    await service.updateVideoContent('v-1', { videoUrl: 'https://online.mp4' });

    await vi.waitFor(() => {
      expect(v.pendingResource).toBe(false);
      expect(v.property.video).toBe('https://online.mp4');
    });
  });

  it('空 url createEffectsItem → 不抛错、建占位 + 挂 loading + pendingResource=true 且不调 loadEffectsAsset', () => {
    const { service, loadingManager } = createItemService();
    // Empty-resource placeholders depend on the real Player engine; isolate runtime here with DefaultVFXItems stubs.
    const stubItem = {
      getInstanceId: vi.fn(() => 'e-1'),
      duration: 0, endBehavior: 0,
      transform: { setSize: vi.fn(), setPosition: vi.fn(), setRotation: vi.fn(), setScale: vi.fn() },
      addComponent: vi.fn(() => ({ color: 0 })),
    } as unknown as VFXItem;
    const createEmptySpy = vi.spyOn(DefaultVFXItems, 'createEmpty').mockReturnValue(stubItem);
    const loadEffectsSpy = vi.spyOn(service.creatorService as unknown as CreatorServiceSpyPort, 'loadEffectsAsset').mockResolvedValue(undefined);

    const { artisItem, resourcePromise } = service.creatorService.createEffectsItem('e-1', {
      name: 'fx',
      pixelPosition: [0, 0],
      rotation: 0,
      scale: [1, 1],
      width: 100,
      height: 100,
      worldSize: [1, 1],
      worldPosition: new Vector3(),
      worldRotation: new Vector3(),
      worldScale: new Vector3(),
      effectsUrl: '',
      autoFit: false,
      loadingTips: { type: 'text', text: '动效生成中' },
    });

    expect(artisItem.property.effects).toBe('');
    expect(artisItem.property.loadingTips).toEqual({ type: 'text', text: '动效生成中' });
    expect(artisItem.pendingResource).toBe(true);
    expect(resourcePromise).toBeUndefined();
    expect(loadEffectsSpy).not.toHaveBeenCalled();
    expect(loadingManager.get('e-1')).toMatchObject({ type: 'text', text: '动效生成中' });

    createEmptySpy.mockRestore();
    loadEffectsSpy.mockRestore();
  });

  function makePendingEffects (id: string, effects = ''): EffectsItem {
    const e = new EffectsItem({
      id,
      name: 'fx',
      isCoreEditable: true,
      property: {
        position: [100, 200],
        rotation: [0, 0, 0],
        scale: [1, 1],
        width: 100,
        height: 100,
        effects,
        autoFit: false,
      },
    });

    e.vfxItemId = id;
    e.pendingResource = true;

    return e;
  }

  it('pending effects + replaceSourceSilent 成功 → 退 loading + 清 pendingResource + 写 property.effects', async () => {
    const e = makePendingEffects('e-1');
    const { service, loadingManager } = setupWithRegistry([e]);

    loadingManager.add('e-1', { type: LoadingTextTipType.TEXT, text: '', clearSelected: false });
    vi.spyOn(service.assetService, 'loadEffectsAsset').mockResolvedValue(undefined);

    const ok = await service.replaceSourceSilent('e-1', 'https://online.effects');

    expect(ok).toBe(true);
    expect(e.pendingResource).toBe(false);
    expect(e.property.effects).toBe('https://online.effects');
    expect(loadingManager.ids).not.toContain('e-1');
  });

  it('pending effects + replaceSourceSilent 失败 → 记 loadError + 退 loading + 清标记', async () => {
    const e = makePendingEffects('e-1');
    const { service, loadingManager } = setupWithRegistry([e]);

    loadingManager.add('e-1', { type: LoadingTextTipType.TEXT, text: '', clearSelected: false });
    vi.spyOn(service.assetService, 'loadEffectsAsset').mockRejectedValue(new Error('load fail'));

    const ok = await service.replaceSourceSilent('e-1', 'https://bad.effects');

    expect(ok).toBe(false);
    expect(e.pendingResource).toBe(false);
    expect(loadingManager.ids).not.toContain('e-1');
    expect(e.loadError).toBeDefined();
  });

  it('ready effects 换源失败 → 回滚旧 URL、子合成、scene 与 autoFit 尺寸', async () => {
    const e = makePendingEffects('e-atomic', 'https://cdn/old.effects');

    e.pendingResource = undefined;
    e.subCompositionItemId = 'old-sub';
    const oldScene = { compositions: [{ id: 'old' }] } as unknown as spec.JSONScene;

    e.effectsScene = oldScene;
    e.property.width = 320;
    e.property.height = 180;
    const { service } = setupWithRegistry([e]);

    vi.spyOn(service.assetService, 'loadEffectsAsset').mockImplementation(async () => {
      e.subCompositionItemId = 'new-sub';
      e.effectsScene = { compositions: [{ id: 'new' }] } as unknown as spec.JSONScene;
      e.property.width = 1920;
      e.property.height = 1080;
      throw new Error('effects load fail');
    });

    const ok = await service.replaceSourceSilent('e-atomic', 'https://cdn/new.effects');

    expect(ok).toBe(false);
    expect(e.property.effects).toBe('https://cdn/old.effects');
    expect(e.subCompositionItemId).toBe('old-sub');
    expect(e.effectsScene).toBe(oldScene);
    expect([e.property.width, e.property.height]).toEqual([320, 180]);
    expect(e.loadError).toEqual(expect.objectContaining({ message: 'effects load fail' }));
  });

  it('ready effects 换源成功 → 提交新资源后解绑并清理旧 effect 引用', async () => {
    const e = makePendingEffects('e-assets', 'https://cdn/old.effects');

    e.pendingResource = undefined;
    e.subCompositionItemId = 'old-sub';
    const oldAsset = { id: 'asset-old', type: 'effect', url: 'https://cdn/old.effects' };
    const newAsset = { id: 'asset-new', type: 'effect', url: 'https://cdn/new.effects' };
    let boundAssets = [oldAsset];
    const { service, assetManager } = setupWithRegistry([e]);

    (assetManager.getBoundAssets as ReturnType<typeof vi.fn>).mockImplementation(() => boundAssets);
    vi.spyOn(service.assetService, 'loadEffectsAsset').mockImplementation(async () => {
      boundAssets = [oldAsset, newAsset];
      e.subCompositionItemId = 'new-sub';
      e.effectsScene = { compositions: [] } as unknown as spec.JSONScene;
    });

    const ok = await service.replaceSourceSilent('e-assets', 'https://cdn/new.effects');

    expect(ok).toBe(true);
    expect(e.property.effects).toBe('https://cdn/new.effects');
    expect(assetManager.unbindAssetFromElement).toHaveBeenCalledWith('asset-old', 'e-assets');
    expect(assetManager.purgeUnused).toHaveBeenCalledWith(AssetType.EFFECT);
  });
});

describe('ItemService 健壮性 - 尺寸 0 兜底 + error/warning 事件出口', () => {
  // All exceptions related to invalid dimensions and coordinates are handled gracefully, with observable deprecation. The element creation process is not interrupted.
  function spriteSchema (width?: number, height?: number): ItemSchema {
    return {
      type: ArtisItemType.SPRITE,
      name: '图片',
      property: {
        position: [100, 200],
        rotation: 0,
        scale: [1, 1],
        width,
        height,
        image: 'test.png',
      },
    } as unknown as ItemSchema;
  }

  function mockCreator (service: ItemService, stubId = 'sprite-1') {
    const stub = createMockSpriteItem(stubId);

    // The return value must retain the { artisItem, ... } runtime structure, including the creator.
    vi.spyOn(service.creatorService, 'createSpriteItem').mockImplementation(() => ({ artisItem: stub as unknown as SpriteItem }));

    return stub;
  }

  it('setFallbackSize 非法尺寸(0/NaN/负)被忽略并告警，配置不变', () => {
    const { service } = createItemService();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => { });
    const before = readFallbackSize(service);

    service.setFallbackSize([0, 100]);
    service.setFallbackSize([NaN, 100]);
    service.setFallbackSize([-1, 100]);
    expect(readFallbackSize(service)).toEqual(before);
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });

  it('setFallbackSize 合法 → 写入', () => {
    const { service } = createItemService();

    service.setFallbackSize([640, 480]);
    expect(readFallbackSize(service)).toEqual([640, 480]);
  });

  it('构造入口复用 fallbackSize 校验并克隆外部 tuple', () => {
    const configured: [number, number] = [640, 480];
    const valid = createItemService({ fallbackSize: configured }).service;

    configured[0] = 1;
    expect(readFallbackSize(valid)).toEqual([640, 480]);

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => { });
    const invalid = createItemService({ fallbackSize: [Infinity, -1] }).service;

    expect(readFallbackSize(invalid)).toEqual([1024, 1024]);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('显式 width=0 → fallbackSize 兜底 + 回写 property + emit warning', () => {
    const { service } = createItemService();

    mockCreator(service);
    let warningPayload: ArtisWarningEventInfo | null = null;

    service.setEventEmitter(((event: string, info: ArtisWarningEventInfo) => {
      if (event === 'artis.warning') {
        warningPayload = info;
      }
    }) as unknown as BaseArtisEmit);
    const schema = spriteSchema(0, 200);

    service.createItemCore(schema);

    expect((schema.property as { width?: number; height?: number }).width).toBe(1024);
    expect((schema.property as { width?: number; height?: number }).height).toBe(200);
    expect(warningPayload).toMatchObject({
      code: 'zero-size-fallback',
      itemId: expect.any(String),
      params: { width: 0, height: 200 },
      result: { width: 1024, height: 200 },
    });
  });

  it('显式 height=0 → 兜底 height，width 不动', () => {
    const { service } = createItemService();

    mockCreator(service);
    let warningPayload: ArtisWarningEventInfo | null = null;

    service.setEventEmitter(((event: string, info: ArtisWarningEventInfo) => {
      if (event === 'artis.warning') {
        warningPayload = info;
      }
    }) as unknown as BaseArtisEmit);
    const schema = spriteSchema(300, 0);

    service.createItemCore(schema);

    expect((schema.property as { width?: number; height?: number }).height).toBe(1024);
    expect((schema.property as { width?: number; height?: number }).width).toBe(300);
    expect(warningPayload!.code).toBe('zero-size-fallback');
  });

  it('合法尺寸(均>0) → 不兜底、不 emit warning', () => {
    const { service } = createItemService();

    mockCreator(service);
    let warned = false;

    service.setEventEmitter(((event: string) => {
      if (event === 'artis.warning') {
        warned = true;
      }
    }) as unknown as BaseArtisEmit);
    const schema = spriteSchema(300, 200);

    service.createItemCore(schema);

    expect((schema.property as { width?: number; height?: number }).width).toBe(300);
    expect((schema.property as { width?: number; height?: number }).height).toBe(200);
    expect(warned).toBe(false);
  });

  it('interactionService.getWorldSizeByPixelSize 抛错 → emit error 且 element 仍建出', () => {
    const { service, interactionService } = createItemService();

    mockCreator(service);
    interactionService.getWorldSizeByPixelSize.mockImplementation(() => {
      throw new Error('viewport invalid');
    });
    let errorPayload: string | null = null;

    service.setEventEmitter(((event: string) => {
      if (event === 'artis.error') {
        errorPayload = event;
      }
    }) as unknown as BaseArtisEmit, (e, phase) => ({
      phase, error: e instanceof Error ? e : new Error(String(e)), recentCommands: [],
      timestamp: 0, artisVariant: 'Artis',
      snapshot: { sceneSize: { width: 0, height: 0 }, viewport: { zoom: 1, translation: [0, 0], size: [0, 0], contentRatio: 1 }, items: [], selectedItems: [] },
    }) as unknown as AnyArtisErrorInfo);

    const result = service.createItemCore(spriteSchema(300, 200));

    expect(result.id).toBe('sprite-1');
    expect(errorPayload).not.toBeNull();
    expect(service.creatorService.createSpriteItem).toHaveBeenCalledTimes(1);
  });

  it('未注入 setEventEmitter → warning/error 降级到 console，不抛、不中断创建', () => {
    const { service } = createItemService();

    mockCreator(service);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => { });
    const err = vi.spyOn(console, 'error').mockImplementation(() => { });
    const schema = spriteSchema(0, 0);

    expect(() => service.createItemCore(schema)).not.toThrow();

    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    err.mockRestore();
  });

  it('未注入 captureErrorSnapshot → emitError 走降级最小 AnyArtisErrorInfo，事件仍 emit', () => {
    const { service, interactionService } = createItemService();

    mockCreator(service);
    interactionService.getWorldSizeByPixelSize.mockImplementation(() => {
      throw new Error('boom');
    });
    let errorInfo: AnyArtisErrorInfo | null = null;

    service.setEventEmitter(((event: string, info: AnyArtisErrorInfo) => {
      if (event === 'artis.error') {
        errorInfo = info;
      }
    }) as unknown as BaseArtisEmit);

    service.createItemCore(spriteSchema(300, 200));

    expect(errorInfo).not.toBeNull();
    expect(errorInfo!.recentCommands).toEqual([]);
    expect(errorInfo!.artisVariant).toBe('Artis');
    expect((errorInfo!.snapshot as { items: unknown[] }).items).toEqual([]);
  });
});

it('换源时显示并更新进度，完成后提交新资源并关闭提示', async () => {
  const item = new SpriteItem({ id: 'item', vfxItemId: 'runtime', name: 'image', property: { image: 'current.png', loadingTips: { type: 'text', text: 'loading' } } });
  const { service, loadingManager, loadingTips } = createItemService({ store: { items: [item] } });
  let finish!: (value: boolean) => void;
  const pending = new Promise<boolean>(resolve => { finish = resolve; });

  vi.spyOn(service, 'toVfxItemId').mockReturnValue('runtime');
  vi.spyOn(service.assetService, 'updateSpriteImage').mockReturnValue(pending);
  try {
    const task = service.replaceSpriteSource('item', 'new.png');

    expect(loadingManager.get('runtime')).toMatchObject({ text: 'loading' });
    service.updateItemLoadingTips('item', { type: 'text', text: '50%' });
    expect(loadingManager.get('runtime')).toMatchObject({ text: '50%' });
    finish(true);
    await task;
    expect(item.property.image).toBe('new.png');
    expect(loadingManager.ids).toEqual([]);
  } finally {
    loadingTips.dispose();
    vi.restoreAllMocks();
  }
});
