// Cover command proxy, batch history, boundary guards, lazy loading of auxiliary objects, and page default values.
// @vitest-environment jsdom
import { it, vi, expect, describe } from 'vitest';
import { Box2, Vector2, scaleBox, maskConfig, GizmoManager } from '../../../../src/shared/gizmo';
import type { MaskConfig } from '../../../../src/shared/gizmo';
import { AlignType } from '../../../../src/core/predict';
import { ArtisItemType, EffectsItem } from '../../../../src/core/item';
import { ViewService } from '../../../../src/core/service';
import { ItemCreateService } from '../../../../src/core/service/item/item-create-service';
import { ReorderType } from '../../../../src/core/command';
import type { ArtisStore } from '../../../../src/core/store';

// Exporter depends on media resources unavailable in jsdom, so expose only its facade members.
vi.mock('../../../../src/features', () => {
  /** Simulate the exporter and record test calls. */
  class Exporter {
    status: unknown = undefined;
    onExport = vi.fn();
    onCancel = vi.fn();
    setOptions = vi.fn();
    downloadByMediaBuffers = vi.fn();
    dispose = vi.fn();
    /**
     * Accepts a production constructor parameter structure, but does not create media resources.
     * @param opts Export the initialization options.
     */
    constructor (opts: unknown) {
      void opts;
    }
  }

  return { Exporter };
});

import { Operations } from '../../../../src/artis/operations/operations';
import type { BaseArtis } from '../../../../src/artis/base-artis';
import type { Artis } from '../../../../src/artis/artis';
import type { ArtisOptions } from '../../../../src/artis/types';

type MockArtis = Record<string, unknown>

/** BaseArtis test fixture for assertions. */
type ArtisStubs = {
  command: { execute: ReturnType<typeof vi.fn> };
  beginBatch: ReturnType<typeof vi.fn>;
  endBatch: ReturnType<typeof vi.fn>;
}
/**
 * Convert the BaseArtis test fixture to an assertion-focused stub view.
 * @param artis Base fixture for basic tests
 */
function stubs (artis: BaseArtis): ArtisStubs {
  return artis as unknown as ArtisStubs;
}

/**
 * Create a minimal BaseArtis facade for Operations testing.
 * @param overrides Coverage of each test's dependencies and status
 */
function makeMockArtis (overrides: MockArtis = {}): Artis {
  const execute = vi.fn(() => ({ createdIds: ['id-1'], resourcePromises: [Promise.resolve()], completion: Promise.resolve() }));
  const artis: MockArtis = {
    command: { execute },
    item: {
      toElementId: vi.fn((id: string) => `el-${id}`),
      getArtisItem: vi.fn(() => undefined),
      getItemErrorState: vi.fn(() => false),
      setItemErrorState: vi.fn(() => true),
      getItemErrorText: vi.fn(() => '元素创建失败'),
      setItemErrorText: vi.fn(() => true),
      getPixelBox: vi.fn(() => undefined),
      updateEffectsSource: vi.fn(),
      getVideoItemPlayTime: vi.fn(() => 0),
      setVideoItemPlayTime: vi.fn(),
      getEffectsItemPlayTime: vi.fn(() => 0),
      setEffectsItemPlayTime: vi.fn(),
    },
    selection: { getSelectedIds: vi.fn(() => ['s-1']), hitTest: vi.fn(() => ['h-1']) },
    store: { items: [] as unknown[] },
    preferences: {
      page: { ignoredInteractionNames: [] as string[] },
      setPage: vi.fn(),
    },
    view: {
      setZoom: vi.fn(), setTranslation: vi.fn(), fitToBox: vi.fn(),
      zoom: 1, translation: new Vector2(0, 0),
    },
    interaction: { getViewBoxByPixelBox: vi.fn(), getPixelPositionByViewPoint: vi.fn() },
    states: { activate: vi.fn(), activeState: { id: 'move' } },
    player: undefined,
    renderer: { goto: vi.fn() },
    screenshot: { generateByItemIds: vi.fn().mockResolvedValue(undefined) },
    history: {
      undo: vi.fn(), redo: vi.fn(),
      canUndo: vi.fn(() => false), canRedo: vi.fn(() => false),
    },
    plugins: { getPlugin: vi.fn(() => undefined) },
    beginBatch: vi.fn(),
    endBatch: vi.fn(),
    run: vi.fn(),
    disposed: false,
    ...overrides,
  };

  return artis as unknown as Artis;
}

describe('Operations 元素错误态', () => {
  it('获取和设置错误态及文案均委托 ItemService', () => {
    const artis = makeMockArtis({ item: {
      getArtisItem: vi.fn(() => ({ id: 'item-1' })),
      getItemErrorState: vi.fn(() => false),
      setItemErrorState: vi.fn(() => true),
      getItemErrorText: vi.fn(() => '元素创建失败'),
      setItemErrorText: vi.fn(() => true),
    } });
    const ops = new Operations(artis);

    expect(ops.getItemErrorState('item-1')).toBe(false);
    expect(ops.getItemErrorText('item-1')).toBe('元素创建失败');
    expect(ops.setItemErrorState('item-1', true)).toBe(true);
    expect(ops.setItemErrorText('item-1', '加载失败，请重试')).toBe(true);

    expect((artis as unknown as { item: { setItemErrorState: () => void } }).item.setItemErrorState).toHaveBeenCalledWith('item-1', true);
    expect(stubs(artis).command.execute).toHaveBeenCalledWith('item.updateProperty', {
      itemId: 'item-1', property: { errorText: '加载失败，请重试' },
    });
  });
});

/**
 * Construct a focus calculation fixture with an actual ViewService.
 * @param boxes Element ID to pixel bounding box mapping
 * @param viewSize Set the container's visible dimensions.
 * @returns Operations, ViewService, and bounding box query stubs.
 */
function makeFocusFixture (boxes: Record<string, Box2>, viewSize: Vector2) {
  const view = new ViewService(viewSize);
  const getPixelBox = vi.fn((id: string) => boxes[id]?.clone() ?? new Box2());
  const artis = makeMockArtis({ item: { getPixelBox }, view });
  const ops = new Operations(artis);

  return { getPixelBox, ops, view };
}

/** Project the baseline pixel point onto the ViewService viewport. */
function projectToViewport (view: ViewService, point: Vector2): Vector2 {
  return point.clone()
    .subtract(view.center)
    .multiply(view.zoom)
    .add(view.center)
    .add(view.translation);
}
describe('Operations 批量初始落位', () => {
  it('接收普通尺寸对象并将 row 选项转换为向量，返回对应 ID 的位置', () => {
    const store = { items: [] } as unknown as ArtisStore;
    const item = new ItemCreateService({ store });
    const artis = makeMockArtis({ item });
    const ops = new Operations(artis);

    expect(ops.getInitPosition([
      { id: 'first', nodeSize: { width: 100, height: 50 } },
      { id: 'second', nodeSize: { width: 100, height: 50 } },
    ], { layout: 'row', rowAnchor: [10, 20], rowScale: [2, 2], shift: 30 })).toEqual([
      { id: 'first', position: [0, 0] },
      { id: 'second', position: [230, 20] },
    ]);
    expect(store.items).toEqual([]);
  });
});

describe('Operations 文本编辑', () => {
  it('文字入口只执行状态命令，由状态统一选区和会话', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);

    ops.openTextGizmo('text-1', true);
    expect(artis.command.execute).toHaveBeenCalledExactlyOnceWith('state.textEdit', { itemId: 'text-1', selectAll: true });
  });
});

describe('Operations 删除 / 层级', () => {
  it('deleteItem：单条委托 item.delete', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);

    ops.deleteItem('a');
    expect(stubs(artis).command.execute).toHaveBeenCalledWith('item.delete', { itemIds: ['a'] });
  });

  it('deleteItems：多条只执行一次 item.delete', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);

    ops.deleteItems(['a', 'b', 'c']);
    const a = stubs(artis);

    expect(a.beginBatch).not.toHaveBeenCalled();
    expect(a.endBatch).not.toHaveBeenCalled();
    expect(a.command.execute).toHaveBeenCalledOnce();
    expect(a.command.execute).toHaveBeenCalledWith('item.delete', { itemIds: ['a', 'b', 'c'] });
  });

  it('deleteItems：空数组 short-circuit，不开启 batch', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);

    ops.deleteItems([]);
    const a = stubs(artis);

    expect(a.beginBatch).not.toHaveBeenCalled();
    expect(a.endBatch).not.toHaveBeenCalled();
    expect(a.command.execute).not.toHaveBeenCalled();
  });

  it('deleteItems：Command 抛错直接向调用方传播且不产生 batch', () => {
    const artis = makeMockArtis({
      command: {
        execute: vi.fn(() => {
          throw new Error('boom');
        }),
      },
    });
    const ops = new Operations(artis);

    expect(() => ops.deleteItems(['a'])).toThrow('boom');
    expect(stubs(artis).beginBatch).not.toHaveBeenCalled();
    expect(stubs(artis).endBatch).not.toHaveBeenCalled();
  });

  it('updateItemOrder：委托 item.reorder + ReorderType', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);

    ops.updateItemOrder('a', ReorderType.MOVE_UP);
    expect(stubs(artis).command.execute).toHaveBeenCalledWith('item.reorder', { itemId: 'a', reorderType: 'moveUp' });
  });
});

describe('Operations 写属性 · 单/多属性分流', () => {
  it('setItemProperty 多属性：单次 execute 传递完整 property', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);

    ops.setItemProperty({ itemId: 'a', type: ArtisItemType.TEXT, property: { name: 'n', isLocked: true } });
    const a = stubs(artis);

    expect(a.beginBatch).not.toHaveBeenCalled();
    expect(a.endBatch).not.toHaveBeenCalled();
    expect(a.command.execute).toHaveBeenCalledTimes(1);
    expect(a.command.execute).toHaveBeenCalledWith('item.updateProperty', {
      itemId: 'a',
      property: { name: 'n', isLocked: true },
    });
  });

  it('setItemProperty 多属性空 entries：short-circuit，不调 execute', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);

    ops.setItemProperty({ itemId: 'a', property: {} } as never);
    const a = stubs(artis);

    expect(a.beginBatch).not.toHaveBeenCalled();
    expect(a.command.execute).not.toHaveBeenCalled();
  });

  it('setItemProperty 单属性：直接 execute', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);

    ops.setItemProperty({ itemId: 'a', propertyName: 'name', propertyValue: 'n' } as never);
    const a = stubs(artis);

    expect(a.beginBatch).not.toHaveBeenCalled();
    expect(a.command.execute).toHaveBeenCalledWith('item.updateProperty', { itemId: 'a', property: { name: 'n' } });
  });

  it('setItemFontFamily 返回命令的字体加载 completion', () => {
    const completion = Promise.resolve();
    const execute = vi.fn(() => ({ completion }));
    const artis = makeMockArtis({ command: { execute } });
    const ops = new Operations(artis);

    expect(ops.setItemFontFamily('a', 'CustomFont', 'custom.woff')).toBe(completion);
    expect(execute).toHaveBeenCalledWith('item.setFontFamily', {
      itemId: 'a',
      fontFamily: 'CustomFont',
      fontUrl: 'custom.woff',
    });
  });
});

describe('Operations 边界守卫', () => {
  it('groupItems：空 children short-circuit + warn，不调 execute', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => { });

    ops.groupItems([]);
    expect(stubs(artis).command.execute).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('setItemExtension：元素不存在返回 false + warn', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => { });

    expect(ops.setItemExtension('nope', { a: 1 })).toBe(false);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('setItemExtension：元素存在透传 setExtensions 返回 true', () => {
    const setExtensions = vi.fn();
    const artis = makeMockArtis({ item: { getArtisItem: vi.fn(() => ({ setExtensions })) } });
    const ops = new Operations(artis);

    expect(ops.setItemExtension('a', { a: 1 })).toBe(true);
    expect(setExtensions).toHaveBeenCalledWith({ a: 1 });
  });

  it('getItemLockState：元素不存在返回 false', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);

    expect(ops.getItemLockState('nope')).toBe(false);
  });

  it('getChildrenIds：元素不存在/无 children 返回 []', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);

    expect(ops.getChildrenIds('nope')).toEqual([]);
  });

  it('getItemChildren：按元素 ID 查找 PlayerItem 并递归返回全部子元素', () => {
    const leaf = { getInstanceId: () => 'leaf' };
    const nested = { getInstanceId: () => 'nested', children: [leaf] };
    const selected = { getInstanceId: () => 'selected', children: [nested] };
    const findPlayerItemById = vi.fn((id: string) => id === 'selected-element' ? selected : undefined);
    const artis = makeMockArtis({ item: { findPlayerItemById } });
    const ops = new Operations(artis);

    expect(ops.getItemChildren('selected-element')).toEqual([nested, leaf]);
    expect(findPlayerItemById).toHaveBeenCalledWith('selected-element');
    expect(ops.getItemChildren('missing')).toEqual([]);
  });

  it('getEffectsChildren：通过公共门面按动效元素 ID 读取运行时子树', () => {
    const leaf = { getInstanceId: () => 'leaf' };
    const composition = { getInstanceId: () => 'composition', children: [leaf] };
    const effect = new EffectsItem({ id: 'effect', name: '动效' });
    const findPlayerItemById = vi.fn(() => ({ children: [composition] }));
    const artis = makeMockArtis({ item: {
      getArtisItem: (id: string) => id === 'effect' ? effect : undefined,
      findPlayerItemById,
    } });
    const ops = new Operations(artis);

    expect(ops.getEffectsChildren('effect')).toEqual([composition, leaf]);
    expect(findPlayerItemById).toHaveBeenCalledWith('effect');
    expect(ops.getEffectsChildren('missing')).toEqual([]);
  });

  it('hasItemExtension：元素不存在返回 false', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);

    expect(ops.hasItemExtension('nope', 'k')).toBe(false);
  });
});

describe('Operations 选区/命中 · elementId 翻译', () => {
  it('getActiveItemIds：selection.getSelectedIds 经 itemService.toElementId 翻译', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);

    expect(ops.getActiveItemIds()).toEqual(['el-s-1']);
  });

  it('hitTest：selection.hitTest 经 itemService.toElementId 翻译', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);

    expect(ops.hitTest(5, 5)).toEqual(['el-h-1']);
  });
});

describe('Operations 播放 / 时间 · 委托与 clamp', () => {
  it('setPlayState：player 缺省 short-circuit 不抛', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);

    expect(() => ops.setPlayState('play')).not.toThrow();
  });

  it('setPlayState：play 调 player.play；pause 调 player.pause', () => {
    const play = vi.fn(), pause = vi.fn();
    const artis = makeMockArtis({ player: { play, pause, paused: true, getCompositions: () => [] } });
    const ops = new Operations(artis);

    ops.setPlayState('play');
    ops.setPlayState('pause');
    expect(play).toHaveBeenCalledTimes(1);
    expect(pause).toHaveBeenCalledTimes(1);
  });

  it('setPlayProgress：progress 经 clamp[0,100] + duration 换算后委托 renderer.goto', () => {
    const goto = vi.fn();
    const artis = makeMockArtis({
      player: { getCompositions: () => [{ getDuration: () => 10 }] },
      renderer: { goto, playing: true },
    });
    const ops = new Operations(artis);

    ops.setPlayProgress(150); // Truncate to 100 → Time = 10 * 100 / 100 = 10
    expect(goto).toHaveBeenCalledWith(10, true, true);
  });

  it('setPlayProgress：暂停态从 renderer 真源读取并在跳转后保持', () => {
    const goto = vi.fn();
    const artis = makeMockArtis({
      player: { getCompositions: () => [{ getDuration: () => 8 }] },
      renderer: { goto, playing: false },
    });
    const ops = new Operations(artis);

    ops.setPlayProgress(25);

    expect(goto).toHaveBeenCalledWith(2, false, true);
  });

  it('setPlayProgress：无 composition short-circuit 不调 goto', () => {
    const goto = vi.fn();
    const artis = makeMockArtis({ player: { paused: false, getCompositions: () => [] }, renderer: { goto } });
    const ops = new Operations(artis);

    ops.setPlayProgress(50);
    expect(goto).not.toHaveBeenCalled();
  });
});

describe('Operations 视口 / 交互 / Page', () => {
  it('ArtisOptions 接受卡片聚焦初始化参数', () => {
    const options: ArtisOptions = {
      cardFocusShiftParam: { left: 24, right: 24, scale: 1.5 },
    };

    expect(options.cardFocusShiftParam).toEqual({ left: 24, right: 24, scale: 1.5 });
  });

  it('getFocusPixelBox：横向并集的长轴适配倍率达到阈值时保留完整盒', () => {
    const { ops, view } = makeFocusFixture({
      left: new Box2(new Vector2(0, 0), new Vector2(400, 100)),
      right: new Box2(new Vector2(400, 0), new Vector2(800, 100)),
    }, new Vector2(1000, 600));

    const focusBox = ops.getFocusPixelBox(
      ['left', 'right'],
      { scale: 1 },
      1,
    );

    expect(focusBox.min.toArray()).toEqual([0, 0]);
    expect(focusBox.max.toArray()).toEqual([800, 100]);
    expect(focusBox.getCenter().toArray()).toEqual([400, 50]);

    view.fitToBox(focusBox, { scale: 1 });
    expect(view.zoom).toBeCloseTo(1.25);
  });

  it('getFocusPixelBox：提高横向元素阈值后按短轴适配并聚焦左侧', () => {
    const { ops, view } = makeFocusFixture({
      target: new Box2(new Vector2(0, 0), new Vector2(800, 100)),
    }, new Vector2(1000, 600));

    const focusBox = ops.getFocusPixelBox(['target'], { scale: 1 }, 1.5);

    expect(focusBox.min.toArray()).toEqual([0, 0]);
    expect(focusBox.getSize().x).toBeCloseTo(1000 / 6);
    expect(focusBox.getSize().y).toBeCloseTo(100);
    expect(focusBox.getCenter().toArray()).toEqual([1000 / 12, 50]);

    view.fitToBox(focusBox, { scale: 1 });
    expect(view.zoom).toBeCloseTo(6);
  });

  it('getFocusPixelBox：纵向元素低于默认阈值时按短轴适配并聚焦顶部', () => {
    const { ops, view } = makeFocusFixture({
      target: new Box2(new Vector2(100, 100), new Vector2(300, 2100)),
    }, new Vector2(600, 1000));

    const focusBox = ops.getFocusPixelBox(['target'], { scale: 1 });

    expect(focusBox.min.y).toBeCloseTo(100);
    expect(focusBox.getCenter().x).toBeCloseTo(200);
    expect(focusBox.getCenter().y).toBeCloseTo(100 + 1000 / 6);
    expect(focusBox.getSize().x).toBeCloseTo(200);
    expect(focusBox.getSize().y).toBeCloseTo(1000 / 3);

    view.fitToBox(focusBox, { scale: 1 });
    expect(view.zoom).toBeCloseTo(3);
  });

  it('getFocusPixelBox：降低纵向元素阈值后保留完整盒并保持中心', () => {
    const { ops, view } = makeFocusFixture({
      target: new Box2(new Vector2(100, 100), new Vector2(200, 900)),
    }, new Vector2(600, 1000));

    const focusBox = ops.getFocusPixelBox(['target'], { scale: 1 }, 0.5);

    expect(focusBox.min.toArray()).toEqual([100, 100]);
    expect(focusBox.max.toArray()).toEqual([200, 900]);
    expect(focusBox.getCenter().toArray()).toEqual([150, 500]);

    view.fitToBox(focusBox, { scale: 1 });
    expect(view.zoom).toBeCloseTo(1.25);
  });

  it('getFocusPixelBox：长轴适配倍率等于阈值时不触发裁剪', () => {
    const { ops } = makeFocusFixture({
      target: new Box2(new Vector2(0, 0), new Vector2(800, 100)),
    }, new Vector2(800, 600));

    const focusBox = ops.getFocusPixelBox(['target'], { scale: 1 }, 1);

    expect(focusBox.min.toArray()).toEqual([0, 0]);
    expect(focusBox.max.toArray()).toEqual([800, 100]);
  });

  it('getFocusPixelBox：未触发裁剪时由 viewportFit 完整展示原始盒', () => {
    const { ops, view } = makeFocusFixture({
      target: new Box2(new Vector2(0, 0), new Vector2(800, 600)),
    }, new Vector2(1000, 500));

    const focusBox = ops.getFocusPixelBox(['target'], { scale: 1 });

    expect(focusBox.min.toArray()).toEqual([0, 0]);
    expect(focusBox.max.toArray()).toEqual([800, 600]);

    view.fitToBox(focusBox, { scale: 1 });
    expect(view.zoom).toBeCloseTo(500 / 600);
  });

  it('getFocusPixelBox：非对称偏移与整体缩放共同决定顶部聚焦区域', () => {
    const target = new Box2(new Vector2(200, 100), new Vector2(300, 1300));
    const { ops, view } = makeFocusFixture({ target }, new Vector2(1000, 800));
    const shift = { left: 100, right: 200, top: 50, bottom: 150, scale: 2 };

    const focusBox = ops.getFocusPixelBox(['target'], shift);

    expect(focusBox.min.toArray()).toEqual([200, 100]);
    expect(focusBox.getSize().x).toBeCloseTo(100);
    expect(focusBox.getSize().y).toBeCloseTo(600 / 7);

    view.fitToBox(focusBox, shift);
    expect(view.zoom).toBeCloseTo(3.5);

    const fitArea = scaleBox(focusBox.clone(), shift.scale);
    const projectedMin = projectToViewport(view, fitArea.min);
    const projectedMax = projectToViewport(view, fitArea.max);

    expect(projectedMin.x).toBeCloseTo(100);
    expect(projectedMin.y).toBeCloseTo(50);
    expect(projectedMax.x).toBeCloseTo(800);
    expect(projectedMax.y).toBeCloseTo(650);
  });

  it('getFocusPixelBox：无有效元素时返回空包围盒', () => {
    const { getPixelBox, ops } = makeFocusFixture({}, new Vector2(1000, 600));

    const focusBox = ops.getFocusPixelBox(['missing']);

    expect(getPixelBox).toHaveBeenCalledWith('missing');
    expect(focusBox.isEmpty()).toBe(true);
  });

  it('getFocusPixelBox：无效比例回退默认值 1', () => {
    const { ops } = makeFocusFixture({
      target: new Box2(new Vector2(0, 0), new Vector2(800, 100)),
    }, new Vector2(1000, 600));

    const fallbackBox = ops.getFocusPixelBox(['target'], { scale: 1 }, 0);
    const defaultBox = ops.getFocusPixelBox(['target'], { scale: 1 });

    expect(fallbackBox.min.toArray()).toEqual(defaultBox.min.toArray());
    expect(fallbackBox.max.toArray()).toEqual(defaultBox.max.toArray());
  });

  it('setCardFocusShiftParam：委托 HTMLCardService 合并更新配置', () => {
    const setFocusShiftParam = vi.fn();
    const artis = makeMockArtis({ htmlCard: { setFocusShiftParam } });
    const ops = new Operations(artis);
    const shiftParam = { left: 32, scale: 1.4 };

    ops.setCardFocusShiftParam(shiftParam);

    expect(setFocusShiftParam).toHaveBeenCalledWith(shiftParam);
  });

  it('setPageZoom：委托 view.setZoom，center 归一为 Vector2', () => {
    const setZoom = vi.fn();
    const artis = makeMockArtis({ view: { setZoom, setTranslation: vi.fn(), fitToBox: vi.fn(), zoom: 1, translation: new Vector2() } });
    const ops = new Operations(artis);

    ops.setPageZoom(2, [3, 4]);
    expect(setZoom).toHaveBeenCalledWith(2, expect.any(Vector2));
    expect((setZoom.mock.calls[0][1] as Vector2).x).toBe(3);
  });

  it('setPageMove：按 [x, y] 设置视口绝对平移量', () => {
    const view = new ViewService(new Vector2(800, 600));
    const artis = makeMockArtis({ view });
    const ops = new Operations(artis);

    view.setTranslation(new Vector2(1, 2));
    ops.setPageMove([5, 6]);
    expect(view.translation.toArray()).toEqual([5, 6]);
    view.dispose();
  });

  it('setViewportRange/resetViewportRange：委托 ViewService 更新范围', () => {
    const setViewportRange = vi.fn();
    const resetViewportRange = vi.fn();
    const artis = makeMockArtis({
      view: {
        setZoom: vi.fn(),
        setTranslation: vi.fn(),
        setViewportRange,
        resetViewportRange,
        fitToBox: vi.fn(),
        zoom: 1,
        translation: new Vector2(),
      },
    });
    const ops = new Operations(artis);
    const range = { minScale: 0.5, maxScale: 2, minTranslation: [-10, -10] as [number, number] };

    ops.setViewportRange(range);
    ops.resetViewportRange();

    expect(setViewportRange).toHaveBeenCalledWith(range);
    expect(resetViewportRange).toHaveBeenCalledOnce();
  });

  it('getViewportRangeByBox：委托 ViewService 计算包围盒范围', () => {
    const range = { minTranslation: [-1, -2] as [number, number], maxTranslation: [3, 4] as [number, number] };
    const getViewportRangeByBox = vi.fn(() => range);
    const artis = makeMockArtis({
      view: { getViewportRangeByBox, setZoom: vi.fn(), setTranslation: vi.fn(), fitToBox: vi.fn(), zoom: 1, translation: new Vector2() },
    });
    const ops = new Operations(artis);
    const box = new Box2(new Vector2(0, 0), new Vector2(10, 10));

    expect(ops.getViewportRangeByBox(box, 1.2)).toBe(range);
    expect(getViewportRangeByBox).toHaveBeenCalledWith(box, 1.2);
  });

  it('getPageConfig：缺省字段取默认值（safeAreaPreview=false / adsorption=true / asyncMode=false）', () => {
    const artis = makeMockArtis({
      preferences: { page: {}, setPage: vi.fn() },
      view: { zoom: 2, translation: new Vector2(3, 4), setZoom: vi.fn(), setTranslation: vi.fn(), fitToBox: vi.fn() },
    });
    const ops = new Operations(artis);

    expect(ops.getPageConfig()).toEqual({
      safeAreaPreview: false, adsorption: true, asyncMode: false, zoom: 2, translation: [3, 4],
    });
  });

  it('setPageConfig：开关走 preferences.setPage，zoom 走 view.setZoom', () => {
    const setPage = vi.fn(), setZoom = vi.fn();
    const artis = makeMockArtis({
      preferences: { page: {}, setPage },
      view: { setZoom, setTranslation: vi.fn(), fitToBox: vi.fn(), zoom: 1, translation: new Vector2() },
    });
    const ops = new Operations(artis);

    ops.setPageConfig({ safeAreaPreview: true, zoom: 3 });
    expect(setPage).toHaveBeenCalledWith({ safeAreaPreview: true });
    expect(setZoom).toHaveBeenCalledWith(3);
  });

  it('makeItemAlign：ids 缺省取 selection.getSelectedIds()', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);

    ops.makeItemAlign(AlignType.LEFT);
    expect(stubs(artis).command.execute).toHaveBeenCalledWith('item.align', { alignType: 'left', itemIds: ['s-1'] });
  });

  it('viewportFit：无 box 走 viewport.fitToItems 命令聚焦全部元素', () => {
    const artis = makeMockArtis({ view: { fitToBox: vi.fn(), setZoom: vi.fn(), setTranslation: vi.fn(), zoom: 1, translation: new Vector2() } });
    const ops = new Operations(artis);

    ops.viewportFit();
    expect(stubs(artis).command.execute).toHaveBeenCalledWith('viewport.fitToItems', { itemIds: undefined, shiftParam: undefined });
  });

  it('viewportFit：给定 box 走 viewport.fitToBox 命令聚焦该盒', () => {
    const artis = makeMockArtis({ view: { fitToBox: vi.fn(), setZoom: vi.fn(), setTranslation: vi.fn(), zoom: 1, translation: new Vector2() } });
    const ops = new Operations(artis);
    const box = new Box2(new Vector2(0, 0), new Vector2(10, 10));
    const shift = { left: 10, right: 10, top: 10, bottom: 10, scale: 1.1 };

    ops.viewportFit({ shift, target: box, type: 'box' });
    expect(stubs(artis).command.execute).toHaveBeenCalledWith('viewport.fitToBox', { box, shiftParam: shift });
  });

  it('viewportFitToBox：委托 viewport.fitToBox 命令', () => {
    const artis = makeMockArtis();
    const ops = new Operations(artis);
    const box = new Box2(new Vector2(0, 0), new Vector2(20, 20));

    ops.viewportFit({ shift: undefined, target: box, type: 'box' });
    expect(stubs(artis).command.execute).toHaveBeenCalledWith('viewport.fitToBox', { box, shiftParam: undefined });
  });
});

describe('Operations undo/redo · 委托 history', () => {
  it('undo/redo 委托 history', () => {
    const history = { undo: vi.fn(), redo: vi.fn() };
    const artis = makeMockArtis({ history });
    const ops = new Operations(artis);

    ops.undo();
    ops.redo();
    expect(history.undo).toHaveBeenCalledTimes(1);
    expect(history.redo).toHaveBeenCalledTimes(1);
  });
});

describe('Operations 截图 · ScreenshotService 委托', () => {
  it('createScreenShotSceneByIds 委托异步截图服务以支持 Card 栅格化', async () => {
    const generateByItemIds = vi.fn().mockResolvedValue('card-image');
    const artis = makeMockArtis({ screenshot: { generateByItemIds } });
    const ops = new Operations(artis);

    await expect(ops.createScreenShotSceneByIds(['card-1'], { time: 1.25 })).resolves.toBe('card-image');
    expect(generateByItemIds).toHaveBeenCalledWith(['card-1'], { time: 1.25 });
  });

  it('createScreenShotSceneByIds 透传封面输出设置', async () => {
    const generateByItemIds = vi.fn().mockResolvedValue('card-cover');
    const artis = makeMockArtis({ screenshot: { generateByItemIds } });
    const ops = new Operations(artis);

    await expect(ops.createScreenShotSceneByIds('card-1', {
      size: [1000, 1000],
      fit: 'cover',
      position: 'top',
    })).resolves.toBe('card-cover');
    expect(generateByItemIds).toHaveBeenCalledWith('card-1', {
      size: [1000, 1000],
      fit: 'cover',
      position: 'top',
    });
  });

  it('generateScreenShot 透传统一截图选项', async () => {
    const generateByItemIds = vi.fn().mockResolvedValue('card-image');
    const artis = makeMockArtis({ screenshot: { generateByItemIds } });
    const ops = new Operations(artis);
    const backgroundColor: [number, number, number, number] = [1, 0.5, 0, 1];

    await expect(ops.generateScreenShot('card-1', {
      size: [640, 360],
      time: 2,
      backgroundColor,
    })).resolves.toBe('card-image');
    expect(generateByItemIds).toHaveBeenCalledWith('card-1', {
      size: [640, 360],
      time: 2,
      backgroundColor,
    });
  });
});

describe('Operations setMaskGizmoConfig · 蒙版 Gizmo 偏好全字段覆盖', () => {
  /**
   * Use a real GizmoManager (with a real ConfigManager) to verify that the setMaskGizmoConfig method merges partial into the full mask.
   * maskConfig: 1) covers the input fields; 2) retains default values for fields not involved; 3) overlays multiple calls; 4) injects all fields at once.
   * Reuse the same true path as `gizmo-preferences-option.test` (using `preferences.set` without stubbing, ensuring semantic injection is feasible).
   */
  function opsWithRealGizmoManager () {
    const gizmoManager = new GizmoManager();
    const artis = makeMockArtis({ gizmoManager });
    const ops = new Operations(artis);

    return { ops, preferences: gizmoManager.configs };
  }

  it('覆盖单个字段（brushSize），其余字段保留 builtin 默认', () => {
    const { ops, preferences } = opsWithRealGizmoManager();

    ops.setMaskGizmoConfig({ brushSize: 30 });
    const value = preferences.get(maskConfig);

    expect(value.brushSize).toBe(30);
    expect(value.brushColor).toBe(maskConfig.defaults.brushColor);
    expect(value.maskColor).toBe(maskConfig.defaults.maskColor);
  });

  it('支持覆盖全部 MaskConfig 字段（颜色为 hex number）', () => {
    const { ops, preferences } = opsWithRealGizmoManager();
    const full: Partial<MaskConfig> = {
      maskImage: 'https://example.com/mask.png',
      brushSize: 40,
      brushColor: 0xFF0000CC,
      maskColor: 0x00FF0080,
      maskBackgroundColor: 0x000000,
      boxLineWidth: 2,
      boxLineColor: 0x123456E6,
    };

    ops.setMaskGizmoConfig(full);
    const value = preferences.get(maskConfig);

    expect(value).toEqual({ ...maskConfig.defaults, ...full });
  });

  it('直接保存 maskImage URL，不依赖蒙版 Gizmo 已激活', () => {
    const { ops, preferences } = opsWithRealGizmoManager();

    ops.setMaskGizmoConfig({ maskImage: 'https://example.com/mask.png' });

    expect(preferences.get(maskConfig).maskImage).toBe('https://example.com/mask.png');
  });

  it('多次调用不同字段叠加合并，互不覆盖', () => {
    const { ops, preferences } = opsWithRealGizmoManager();

    ops.setMaskGizmoConfig({ brushSize: 50, brushColor: 0xAAAAAA });
    ops.setMaskGizmoConfig({ maskColor: 0x123456, boxLineWidth: 3 });
    ops.setMaskGizmoConfig({ brushColor: 0xAAAAAA33 });
    const value = preferences.get(maskConfig);

    expect(value.brushSize).toBe(50);
    expect(value.brushColor).toBe(0xAAAAAA33);
    expect(value.maskColor).toBe(0x123456);
    expect(value.boxLineWidth).toBe(3);
    // Do not modify fields that are not involved.
    expect(value.maskBackgroundColor).toBe(maskConfig.defaults.maskBackgroundColor);
  });

  it('空 config 不抛且不改变当前值（no-op）', () => {
    const { ops, preferences } = opsWithRealGizmoManager();
    const before = preferences.get(maskConfig).brushSize;

    expect(() => ops.setMaskGizmoConfig({})).not.toThrow();
    expect(preferences.get(maskConfig).brushSize).toBe(before);
  });
});

describe('Operations setMaskGizmoMode', () => {
  it('将模式委托给当前蒙版 Gizmo', () => {
    const setMode = vi.fn();
    const artis = makeMockArtis({
      gizmoManager: { get: vi.fn(() => ({ setMode })) },
    });
    const ops = new Operations(artis);

    ops.setMaskGizmoMode('box-paint');

    expect(setMode).toHaveBeenCalledWith('box-paint');
  });

  it('蒙版 Gizmo 未就绪时不抛错', () => {
    const artis = makeMockArtis({
      gizmoManager: { get: vi.fn(() => undefined) },
    });
    const ops = new Operations(artis);

    expect(() => ops.setMaskGizmoMode('erase')).not.toThrow();
  });
});

describe('Operations selectAllText', () => {
  it('将全文选择委托给当前文本 Gizmo', () => {
    const selectAllText = vi.fn(() => true);
    const get = vi.fn(() => ({ selectAllText }));
    const artis = makeMockArtis({ gizmoManager: { get } });
    const ops = new Operations(artis);

    expect(ops.selectAllText()).toBe(true);
    expect(get).toHaveBeenCalledWith('text');
    expect(selectAllText).toHaveBeenCalledOnce();
  });

  it('文本 Gizmo 未就绪时返回 false', () => {
    const artis = makeMockArtis({
      gizmoManager: { get: vi.fn(() => undefined) },
    });
    const ops = new Operations(artis);

    expect(ops.selectAllText()).toBe(false);
  });
});
