import { describe,expect,it,vi } from 'vitest';
import { SpriteItem } from '../../../../../src/core/item';
import { ItemLayoutService } from '../../../../../src/core/service/item/item-layout-service';
import type { ItemLayoutServiceHost } from '../../../../../src/core/service/item/types';
import { Box2,Vector2 } from '../../../../../src/shared';

function createLayout () {
  const item = new SpriteItem({ id: 'sprite', name: 'sprite', property: { width: 100, height: 100 } });
  const host: ItemLayoutServiceHost = {
    store: { items: [item] } as never,
    getPixelBox: () => new Box2(new Vector2(), new Vector2(100, 100)),
    getArtisItem: id => id === item.id ? item : undefined,
    moveItem: vi.fn(),
    viewService: { reset: vi.fn(), fitToBox: vi.fn() } as never,
    interactionService: { viewportParam: { width: 800, height: 600 } } as never,
    snapshotItemMutations: vi.fn(() => new Map()),
    recordItemMutationDiff: vi.fn(),
    frameService: { moveItemsToFrame: vi.fn() } as never,
  };

  return { service: new ItemLayoutService(host), host, item };
}

describe('ItemLayoutService', () => {
  it.each([
    [{ left: 100 }, [400, 250]],
    [{ right: 100 }, [300, 250]],
    [{ top: 80 }, [350, 290]],
    [{ bottom: 80 }, [350, 210]],
  ] as const)('padding %o 使用可用矩形中心的半差偏移', (padding, expected) => {
    const { service } = createLayout();

    expect(service.getGlobalLayoutAnchor(new Box2(new Vector2(), new Vector2(100, 100)), padding).toArray()).toEqual(expected);
  });

  it('全量布局将元素居中，focus=false 不重置视口', () => {
    const { service, host } = createLayout();

    service.autoLayoutPage({ focus: false });
    expect(host.moveItem).toHaveBeenCalledWith('sprite', [400, 300]);
    expect(host.viewService.reset).not.toHaveBeenCalled();
    expect(host.viewService.fitToBox).not.toHaveBeenCalled();
  });

  it('局部布局以原包围盒锚定，跳过不在请求内的元素', () => {
    const { service, host } = createLayout();

    service.autoLayoutPage({ ids: ['missing'] });
    expect(host.moveItem).not.toHaveBeenCalled();
    expect(host.viewService.reset).not.toHaveBeenCalled();
  });

  it('指定 parentId 时仅排布该容器的直属子元素', () => {
    const child = new SpriteItem({ id: 'child', parentId: 'group', name: 'child', property: { width: 100, height: 100 } });
    const sibling = new SpriteItem({ id: 'sibling', parentId: 'other', name: 'sibling', property: { width: 100, height: 100 } });
    const items = [child, sibling];
    const host: ItemLayoutServiceHost = {
      store: { items } as never,
      getPixelBox: () => new Box2(new Vector2(), new Vector2(100, 100)),
      getArtisItem: id => items.find(item => item.id === id),
      moveItem: vi.fn(),
      viewService: { reset: vi.fn(), fitToBox: vi.fn() } as never,
      interactionService: { viewportParam: { width: 800, height: 600 } } as never,
      snapshotItemMutations: vi.fn(() => new Map()),
      recordItemMutationDiff: vi.fn(),
      frameService: { moveItemsToFrame: vi.fn() } as never,
    };

    new ItemLayoutService(host).autoLayoutPage({ parentId: 'group', focus: false });

    expect(host.moveItem).toHaveBeenCalledWith('child', [50, 50]);
    expect(host.moveItem).not.toHaveBeenCalledWith('sibling', expect.anything());
  });

  it('容器排布以内容中心为锚点，内容尺寸变化时不改变容器中心', () => {
    const { service } = createLayout();
    const elements = [
      { id: 'first', box: new Box2(new Vector2(100, 100), new Vector2(200, 200)) },
      { id: 'second', box: new Box2(new Vector2(300, 100), new Vector2(400, 200)) },
    ];

    expect(service.getContainerLayoutAnchor(
      elements,
      new Box2(new Vector2(0, 0), new Vector2(210, 100)),
    ).toArray()).toEqual([145, 100]);
  });

  it('画板 mutation 在结构变化前取快照，并写入同一命令出口', () => {
    const { service, host } = createLayout();
    const sink = vi.fn();

    service.moveItemsToFrame(['sprite'], 'frame', sink);
    expect(host.frameService.moveItemsToFrame).toHaveBeenCalledWith(['sprite'], 'frame');
    expect(host.recordItemMutationDiff).toHaveBeenCalledWith(new Map(), sink);
    expect(vi.mocked(host.snapshotItemMutations).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(host.frameService.moveItemsToFrame).mock.invocationCallOrder[0]);
  });
});
