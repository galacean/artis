import { it, vi, expect, describe } from 'vitest';
import { ScreenshotRenderer, ScreenshotService } from '../../../../src/features/screenshot';
import type { ScreenshotServiceOptions } from '../../../../src/features/screenshot/types';
import { CardItem, FrameItem, SpriteItem } from '../../../../src/core';
import type { ArtisItem, IOPlugin } from '../../../../src/core';
import { ItemHierarchyService } from '../../../../src/core/service/item/item-hierarchy-service';
import type { spec } from '../../../../src/shared';

function createScreenshotService (items: ArtisItem[], runWithHostSuspended?: ScreenshotServiceOptions['runWithHostSuspended']) {
  const hierarchy = new ItemHierarchyService({ store: { items } } as ConstructorParameters<typeof ItemHierarchyService>[0]);
  const scene = { compositions: [{ previewSize: [390, 2000] }] } as spec.JSONScene;
  const createSceneByItemIds = vi.fn<IOPlugin['createSceneByItemIds']>().mockReturnValue(scene);
  const rasterize = vi.fn().mockResolvedValue('data:image/png;base64,card');
  const getCurrentScene = vi.fn<ScreenshotServiceOptions['getCurrentScene']>();
  const service = new ScreenshotService({
    item: {
      getArtisItem: id => items.find(item => item.id === id),
      collectItemsWithChildren: ids => hierarchy.collectItemsWithChildren(ids),
    },
    getItemIds: () => items.map(item => item.id),
    getCurrentScene,
    waitForPendingWrites: async () => {},
    getIOPlugin: () => ({ createSceneByItemIds }),
    htmlCard: { rasterize },
    runWithHostSuspended,
  });

  return { service, scene, createSceneByItemIds, rasterize, getCurrentScene };
}

/** Use an actual screenshot queue to replace the WebGL drawing steps that require the browser. */
function mockRender (service: ScreenshotService) {
  const renderer = new ScreenshotRenderer();
  const generateNow = vi.fn().mockResolvedValue('data:image/png;base64,result');

  Object.assign(renderer, { generateNow });
  Object.assign(service, { renderer });

  return generateNow;
}

function createCard () {
  return new CardItem({
    id: 'card-1',
    name: 'Card',
    property: { width: 320, height: 180, cardType: 'character' },
  });
}

describe('ScreenshotService', () => {
  it('选中画板时递归栅格化子 Card，并保留画板 ID 作为 IOPlugin 的裁切目标', async () => {
    const frame = new FrameItem({
      id: 'frame-1',
      name: 'Frame',
      children: ['card-1'],
      property: {
        width: 320,
        height: 180,
        position: [0, 0],
        scale: [1, 1],
        rotation: [0, 0, 0],
        children: ['card-1'],
      },
    });
    const { service, rasterize, createSceneByItemIds } = createScreenshotService([frame, createCard()]);

    await expect(service.createSceneByItemIds('frame-1')).resolves.toBeDefined();
    expect(rasterize).toHaveBeenCalledWith('card-1', {
      width: 320,
      height: 180,
      pixelRatio: 2,
    });
    expect(createSceneByItemIds.mock.calls[0][0]).toEqual(['frame-1']);
  });

  it('先按 Card 尺寸生成快照，再将快照映射交给 IOPlugin', async () => {
    const snapshotUrl = 'data:image/png;base64,card';
    const { service, rasterize, createSceneByItemIds, scene } = createScreenshotService([createCard()]);

    await expect(service.createSceneByItemIds('card-1', { cardPixelRatio: 3 })).resolves.toBe(scene);
    expect(rasterize).toHaveBeenCalledWith('card-1', {
      width: 320,
      height: 180,
      pixelRatio: 3,
    });
    const [ids, options] = createSceneByItemIds.mock.calls[0];

    expect(ids).toEqual(['card-1']);
    expect(options?.itemSnapshotUrls).toEqual(new Map([['card-1', snapshotUrl]]));
  });

  it('将截图专用样式传给卡片栅格化服务', async () => {
    const { service, rasterize } = createScreenshotService([createCard()]);

    await service.createSceneByItemIds('card-1', { cardCaptureStyle: '.editor-overlay { visibility: hidden !important }' });

    expect(rasterize).toHaveBeenCalledWith('card-1', expect.objectContaining({
      captureStyle: '.editor-overlay { visibility: hidden !important }',
    }));
  });

  it('并发截图从宿主暂停到恢复串行执行', async () => {
    const events: string[] = [];
    const runWithHostSuspended = async <T>(operation: () => Promise<T>): Promise<T> => {
      events.push('pause');
      try {
        return await operation();
      } finally {
        events.push('resume');
      }
    };
    const { service } = createScreenshotService([], runWithHostSuspended);

    mockRender(service).mockImplementation(async (scene: { label: string }) => {
      events.push(scene.label);

      return 'data:image/png;base64,result';
    });
    const first = service.generateScene({ label: 'first' } as unknown as spec.JSONScene);
    const second = service.generateScene({ label: 'second' } as unknown as spec.JSONScene);

    await Promise.all([first, second]);
    expect(events).toEqual(['pause', 'first', 'resume', 'pause', 'second', 'resume']);
  });

  it('Card 快照生成失败时停止组装场景', async () => {
    const { service, rasterize, createSceneByItemIds } = createScreenshotService([createCard()]);

    rasterize.mockResolvedValue(undefined);
    await expect(service.createSceneByItemIds('card-1')).resolves.toBeUndefined();
    expect(createSceneByItemIds).not.toHaveBeenCalled();
  });

  it('将封面输出尺寸、适配方式和位置传给渲染器', async () => {
    const { service, scene } = createScreenshotService([createCard()]);
    const generate = mockRender(service).mockResolvedValue('data:image/png;base64,cover');

    await expect(service.generateByItemIds('card-1', {
      size: [1000, 1000],
      fit: 'cover',
      position: 'top',
    })).resolves.toBe('data:image/png;base64,cover');
    expect(generate).toHaveBeenCalledWith(scene, {
      size: [1000, 1000],
      fit: 'cover',
      position: 'top',
    });
  });

  it('dispose 后不再访问已释放的卡片与场景依赖', async () => {
    const { service, rasterize, createSceneByItemIds } = createScreenshotService([createCard()]);

    service.dispose();
    service.dispose();

    await expect(service.createSceneByItemIds('card-1')).rejects.toThrow('Cannot use after dispose');
    expect(rasterize).not.toHaveBeenCalled();
    expect(createSceneByItemIds).not.toHaveBeenCalled();
  });
});

describe('ScreenshotService 批量导出', () => {
  it.each([
    { name: '单个元素导出一张 PNG', input: 'a', groups: [['a']] },
    { name: '多个元素合成一张 PNG', input: ['a', 'b'], groups: [['a', 'b']] },
    { name: '多个元素分别导出', input: [['a'], ['b']], groups: [['a'], ['b']] },
    { name: '多个分组各合成一张 PNG', input: [['a', 'b'], ['c', 'd']], groups: [['a', 'b'], ['c', 'd']] },
    { name: '省略目标时按场景顺序逐元素导出', input: undefined, groups: [['a'], ['b'], ['c'], ['d']] },
  ])('$name', async ({ input, groups }) => {
    const items = ['a', 'b', 'c', 'd'].map(id => new SpriteItem({ id, name: id }));
    const { service, createSceneByItemIds } = createScreenshotService(items);
    const render = mockRender(service);
    const results = await service.generateBatchByItemGroups(input);

    expect(createSceneByItemIds.mock.calls.map(([ids]) => ids)).toEqual(groups);
    expect(render).toHaveBeenCalledTimes(groups.length);
    expect(results).toEqual(groups.map(itemIds => ({ itemIds, ok: true, dataUrl: 'data:image/png;base64,result' })));
  });

  it('空列表不导出，空组、缺失元素和绘制异常保留顺序，后续组继续导出', async () => {
    const { service, createSceneByItemIds } = createScreenshotService([new SpriteItem({ id: 'a', name: 'a' })]);
    const error = new Error('capture');

    mockRender(service).mockRejectedValueOnce(error);

    expect(await service.generateBatchByItemGroups([])).toEqual([]);
    expect(await service.generateBatchByItemGroups([[], ['a', 'missing'], ['a'], ['a']])).toEqual([
      { itemIds: [], ok: false, reason: 'no-image' },
      { itemIds: ['a', 'missing'], ok: false, reason: 'missing-item' },
      { itemIds: ['a'], ok: false, reason: 'capture-failed', error },
      { itemIds: ['a'], ok: true, dataUrl: 'data:image/png;base64,result' },
    ]);
    expect(createSceneByItemIds).toHaveBeenCalledTimes(2);
  });

  it.each(['切换场景', '销毁服务'])('绘制期间%s时中止整批，后续组不再渲染', async action => {
    const { service, scene, getCurrentScene } = createScreenshotService([new SpriteItem({ id: 'a', name: 'a' })]);
    const render = mockRender(service).mockImplementationOnce(async () => {
      if (action === '切换场景') { getCurrentScene.mockReturnValue(scene); } else { service.dispose(); }

      return 'data:image/png;base64,a';
    });

    await expect(service.generateBatchByItemGroups([['a'], ['a']])).rejects.toThrow(
      action === '切换场景' ? 'Active scene changed' : 'Cannot use after dispose',
    );
    expect(render).toHaveBeenCalledTimes(1);
  });
});
