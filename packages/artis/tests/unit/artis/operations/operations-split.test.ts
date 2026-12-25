import { describe,expect,it,vi } from 'vitest';
import { ItemOperations } from '../../../../src/artis/operations/item-operations';
import { SelectionOperations } from '../../../../src/artis/operations/selection-operations';
import { ViewportOperations } from '../../../../src/artis/operations/viewport-operations';
import { ArtisItemType, EffectsItem, FrameItem } from '../../../../src/core/item';
import { ArtisStore } from '../../../../src/core/store/artis-store';
import { spec } from '../../../../src/shared';

/** Construct an edit animation for actions that are not registered to the Store's runtime subtree. */
function makeEffectsHoverFixture () {
  const effect = { id: 'effect', type: ArtisItemType.EFFECTS, name: 'effect', visible: true };
  const owner = { getInstanceId: () => 'runtime-effect', name: '动效', isVisible: true, parent: undefined };
  const composition = { getInstanceId: () => 'composition', name: 'composition', isVisible: true, parent: owner };
  const child = { getInstanceId: () => 'child', name: 'child', isVisible: true, parent: composition };
  const setHoverOverlayTarget = vi.fn();
  const execute = vi.fn();
  const getArtisItem = vi.fn((id: string) => id === effect.id ? effect : undefined);
  const operations = new SelectionOperations({
    command: { execute },
    selection: { setHoverOverlayTarget },
    item: {
      toElementId: (id: string) => id === 'runtime-effect' ? 'effect' : id,
      toVfxItemId: (id: string) => id === 'effect' ? 'runtime-effect' : id,
      getArtisItem,
      findPlayerItemById: (id: string) => id === 'child' ? child : id === 'effect' ? owner : undefined,
    },
    preferences: { page: { ignoredInteractionNames: ['ignored'] } },
  } as never);

  return { operations, effect, owner, composition, child, setHoverOverlayTarget, execute, getArtisItem };
}

describe('Operations 拆分协作者', () => {
  it('面板 hover 转换元素 ID，runtime-only 目标保持原 ID，并清理无效目标', () => {
    const setHoverOverlayTarget = vi.fn();
    const item = { name: 'page', visible: true };
    const playerItem = { isVisible: true };
    const getArtisItem = vi.fn(() => item);
    const findPlayerItemById = vi.fn(() => playerItem);
    const toVfxItemId = vi.fn((id: string) => `runtime:${id}`);
    const operations = new SelectionOperations({
      selection: { setHoverOverlayTarget },
      item: { getArtisItem, findPlayerItemById, toVfxItemId, toElementId: (id: string) => id },
      preferences: { page: { ignoredInteractionNames: ['ignored'] } },
    } as never);

    expect(operations.setHoverItem('page')).toBe(true);
    expect(setHoverOverlayTarget).toHaveBeenLastCalledWith('runtime:page');
    expect(operations.setHoverRuntimeItem('effect-child')).toBe(true);
    expect(setHoverOverlayTarget).toHaveBeenLastCalledWith('effect-child');
    expect(toVfxItemId).toHaveBeenCalledOnce();
    playerItem.isVisible = false;
    expect(operations.setHoverRuntimeItem('hidden-child')).toBe(false);
    expect(setHoverOverlayTarget).toHaveBeenLastCalledWith(undefined);
    playerItem.isVisible = true;
    item.name = 'ignored';
    expect(operations.setHoverItem('page')).toBe(false);
    expect(setHoverOverlayTarget).toHaveBeenLastCalledWith(undefined);
    item.name = 'page';
    item.visible = false;
    expect(operations.setHoverItem('page')).toBe(false);
    operations.clearHoverItem();
    expect(setHoverOverlayTarget).toHaveBeenLastCalledWith(undefined);
    expect(operations.setHoverItem()).toBe(true);
    expect(operations.setHoverRuntimeItem()).toBe(true);
  });

  it('SelectionOperations 委托选区命令和 ID 转换', () => {
    const execute = vi.fn();
    const selection = {
      getSelectedIds: vi.fn(() => ['runtime-1']),
      hitTest: vi.fn(() => ['runtime-2']),
      getFocusedGroupId: vi.fn(() => undefined),
      setHoverOverlayTarget: vi.fn(),
    };
    const artis = {
      command: { execute },
      selection,
      item: {
        toElementId: (id: string) => `element:${id}`,
        toVfxItemId: (id: string) => `runtime:${id}`,
        getArtisItem: vi.fn(() => ({ id: 'element-1', name: 'item', visible: true })),
        findPlayerItemById: vi.fn(() => ({ isVisible: true })),
      },
      preferences: { page: { ignoredInteractionNames: [] } },
    } as never;
    const operations = new SelectionOperations(artis);

    operations.setSelectedItems(['element-1']);
    expect(execute).toHaveBeenCalledWith('selection.set', { newSelectedIds: ['element-1'] });
    expect(operations.getActiveItemIds()).toEqual(['element:runtime-1']);
    expect(operations.hitTest(10, 20)).toEqual(['element:runtime-2']);
  });

  it('SelectionOperations 支持一次性 hover 并返回焦点组', () => {
    const execute = vi.fn();
    const getFocusedGroupId = vi.fn(() => 'runtime-group');
    const setHoverOverlayTarget = vi.fn();
    const selection = {
      getSelectedIds: vi.fn(() => ['runtime-child']),
      getFocusedGroupId,
      setHoverOverlayTarget,
      hitTest: vi.fn(() => []),
    };
    const artis = {
      command: { execute },
      selection,
      item: {
        toElementId: (id: string) => `element:${id}`,
        toVfxItemId: (id: string) => `runtime:${id}`,
        getArtisItem: vi.fn(() => ({ id: 'element-1', name: 'item', visible: true })),
        findPlayerItemById: vi.fn(() => ({ isVisible: true })),
      },
      preferences: { page: { ignoredInteractionNames: [] } },
    } as never;
    const operations = new SelectionOperations(artis);

    expect(operations.setHoverItem('element-1')).toBe(true);
    expect(setHoverOverlayTarget).toHaveBeenCalledWith('runtime:element-1');
    expect(operations.setHoverRuntimeItem('runtime-layer')).toBe(true);
    expect(setHoverOverlayTarget).toHaveBeenLastCalledWith('runtime-layer');
    operations.setSelectedItems(['element-1']);
    expect(operations.getFocusedGroupId()).toBe('element:runtime-group');
    expect(setHoverOverlayTarget).toHaveBeenLastCalledWith(undefined);
  });

  it('SelectionOperations 对不存在和不可交互元素统一返回 false', () => {
    const execute = vi.fn();
    const selection = {
      getSelectedIds: vi.fn(() => []),
      getFocusedGroupId: vi.fn(() => undefined),
      setHoverOverlayTarget: vi.fn(),
    };
    const getArtisItem = vi.fn((id: string) => id === 'visible'
      ? { id, name: 'visible', visible: true }
      : id === 'hidden'
        ? { id, name: 'hidden', visible: false }
        : undefined);
    const artis = {
      command: { execute },
      selection,
      item: {
        toElementId: (id: string) => id,
        toVfxItemId: (id: string) => id,
        getArtisItem,
        findPlayerItemById: vi.fn((id: string) => id === 'missing' || id === 'runtime-missing'
          ? undefined
          : id === 'runtime-hidden'
            ? { isVisible: false }
            : { isVisible: true }),
      },
      preferences: { page: { ignoredInteractionNames: [] } },
    } as never;
    const operations = new SelectionOperations(artis);

    expect(operations.setHoverItem('visible')).toBe(true);
    expect(selection.setHoverOverlayTarget).toHaveBeenLastCalledWith('visible');
    expect(operations.setHoverRuntimeItem('runtime-visible')).toBe(true);
    expect(selection.setHoverOverlayTarget).toHaveBeenLastCalledWith('runtime-visible');
    expect(operations.setHoverRuntimeItem('runtime-missing')).toBe(false);
    expect(selection.setHoverOverlayTarget).toHaveBeenLastCalledWith(undefined);
    expect(operations.setHoverRuntimeItem('runtime-hidden')).toBe(false);
    expect(selection.setHoverOverlayTarget).toHaveBeenLastCalledWith(undefined);
    expect(operations.setHoverItem('missing')).toBe(false);
    expect(selection.setHoverOverlayTarget).toHaveBeenLastCalledWith(undefined);
    expect(operations.setSelectedItems(['missing'])).toBe(false);
    expect(operations.setHoverItem('hidden')).toBe(false);
    expect(operations.setSelectedItems(['hidden'])).toBe(false);
    expect(execute).not.toHaveBeenCalled();
    expect(selection.setHoverOverlayTarget).toHaveBeenLastCalledWith(undefined);
  });

  it('动效子节点按运行时 ID 独立 hover，且不进入编辑选区或历史', () => {
    const { operations, setHoverOverlayTarget, execute } = makeEffectsHoverFixture();

    expect(operations.setHoverItem('child')).toBe(true);
    expect(setHoverOverlayTarget).toHaveBeenLastCalledWith('child');
    expect(operations.setSelectedItems(['child'])).toBe(false);
    expect(execute).not.toHaveBeenCalled();
    expect(operations.setHoverItem()).toBe(true);
    expect(setHoverOverlayTarget).toHaveBeenLastCalledWith(undefined);
    expect(operations.setHoverItem('runtime-effect')).toBe(true);
    expect(setHoverOverlayTarget).toHaveBeenLastCalledWith('runtime-effect');
  });

  it.each(['child', 'composition', 'owner', 'effect'] as const)('拒绝隐藏或忽略的动效子树：%s', target => {
    const fixture = makeEffectsHoverFixture();
    const item = fixture[target];

    if ('isVisible' in item) {
      item.isVisible = false;
    } else {
      item.visible = false;
    }
    expect(fixture.operations.setHoverItem('child')).toBe(false);
    if ('isVisible' in item) {
      item.isVisible = true;
    } else {
      item.visible = true;
    }
    item.name = 'ignored';
    expect(fixture.operations.setHoverItem('child')).toBe(false);
    expect(fixture.setHoverOverlayTarget).toHaveBeenLastCalledWith(undefined);
  });

  it('拒绝不存在、脱离编辑动效或属于其他编辑元素的运行时节点', () => {
    const { operations, effect, getArtisItem, setHoverOverlayTarget } = makeEffectsHoverFixture();

    expect(operations.setHoverItem('missing')).toBe(false);
    effect.type = ArtisItemType.FRAME;
    expect(operations.setHoverItem('child')).toBe(false);
    getArtisItem.mockReturnValue(undefined);
    expect(operations.setHoverItem('child')).toBe(false);
    expect(setHoverOverlayTarget).toHaveBeenLastCalledWith(undefined);
  });

  it('ViewportOperations 委托坐标转换服务', () => {
    const box = { min: { x: 0, y: 0 }, max: { x: 10, y: 10 } } as never;
    const viewBox = { min: { x: 1, y: 1 }, max: { x: 2, y: 2 } };
    const pixelBox = { min: { x: 3, y: 3 }, max: { x: 4, y: 4 } };
    const interaction = {
      getViewBoxByPixelBox: vi.fn(() => viewBox),
      getPixelBoxByViewBox: vi.fn(() => pixelBox),
      getPixelPositionByViewPoint: vi.fn(() => ({ x: 5, y: 6 })),
    };
    const artis = { interaction } as never;
    const operations = new ViewportOperations(artis);

    expect(operations.getViewBoxByPixelBox(box)).toBe(viewBox);
    expect(operations.getPixelBoxByViewBox(box)).toBe(pixelBox);
    expect(operations.getPixelPositionByViewPosition({ x: 1, y: 2 } as never)).toEqual({ x: 5, y: 6 });
  });

  it('ItemOperations 通过元素 ID 查询 PlayerItem 子树', () => {
    const leaf = { getInstanceId: () => 'leaf' };
    const parent = { getInstanceId: () => 'parent', children: [leaf] };
    const findPlayerItemById = vi.fn(() => parent);
    const itemOperations = new ItemOperations({
      item: { findPlayerItemById },
      store: new ArtisStore(),
    } as never);

    expect(itemOperations.getItemChildren('element-id')).toEqual([leaf]);
    expect(findPlayerItemById).toHaveBeenCalledWith('element-id');
  });

  it('getEffectsChildren 展开动效后代，getItemChildren 保留原有动效边界', () => {
    const leaf = { getInstanceId: () => 'leaf', children: [] };
    const nested = { getInstanceId: () => 'nested', children: [leaf] };
    const sibling = { getInstanceId: () => 'sibling', children: [] };
    const composition = { getInstanceId: () => 'composition', children: [nested, sibling] };
    const effect = {
      getInstanceId: () => 'runtime-effect',
      name: '动效',
      type: spec.ItemType.null,
      getComponent: () => ({}),
      children: [composition],
    };
    const effectsItem = new EffectsItem({ id: 'effect', name: '动效' });
    const frameItem = new FrameItem({ id: 'frame', name: '画板' });
    const operations = new ItemOperations({
      item: {
        getArtisItem: (id: string) => id === 'effect' || id === 'unloaded' ? effectsItem : id === 'frame' ? frameItem : undefined,
        findPlayerItemById: (id: string) => id === 'effect' || id === 'frame' ? effect : undefined,
      },
      store: new ArtisStore(),
    } as never);

    expect(operations.getItemChildren('effect')).toEqual([]);
    expect(operations.getEffectsChildren('effect')).toEqual([composition, nested, leaf, sibling]);
    expect(operations.getEffectsChildren('missing')).toEqual([]);
    expect(operations.getEffectsChildren('unloaded')).toEqual([]);
    expect(operations.getEffectsChildren('frame')).toEqual([]);
    effect.name = '自定义动效名称';
    expect(operations.getEffectsChildren('effect')).toEqual([composition, nested, leaf, sibling]);
    effect.children = [];
    expect(operations.getEffectsChildren('effect')).toEqual([]);
  });
});
