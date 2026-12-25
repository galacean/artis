import { describe,expect,it,vi } from 'vitest';
import { BaseArtis } from '../../../src/artis/base-artis';
import { ArtisStore } from '../../../src/core/store';

type Deferred = {
  promise: Promise<void>;
  resolve: () => void;
}

function deferred (): Deferred {
  let resolve = () => {};
  // eslint-disable-next-line promise/param-names
  const promise = new Promise<void>(resolvePromise => {
    resolve = resolvePromise;
  });

  return { promise, resolve };
}

function createRunFixture (rendererReady: Promise<void> = Promise.resolve()) {
  const artis = Object.create(BaseArtis.prototype) as BaseArtis;
  const prepareGizmo = vi.fn();
  const loadSceneData = vi.fn(async () => undefined);
  const onReady = vi.fn();

  Object.assign(artis as unknown as { _disposed: boolean; contextLost: boolean; runAttempted: boolean; runInProgress: boolean }, {
    _disposed: false,
    contextLost: false,
    runAttempted: false,
    runInProgress: false,
    lifecycleGeneration: 0,
    pluginSetupCompletion: Promise.resolve(),
    store: new ArtisStore(),
    renderer: { run: vi.fn(() => rendererReady) },
    errorFacade: undefined,
    prepareGizmo,
    loadSceneData,
    onReady,
  });

  return { artis, prepareGizmo, loadSceneData, onReady };
}

describe('BaseArtis run lifecycle', () => {
  it('run 开始后只安装一次扩展，并发等待共享初始化任务', async () => {
    const { artis, loadSceneData } = createRunFixture();
    const ready = deferred();
    const setupExtensions = vi.fn(() => ready.promise);

    Object.assign(artis, { optionsSnapshot: { setupExtensions } });
    await artis['waitForPluginSetup']();
    expect(setupExtensions).not.toHaveBeenCalled();
    const run = artis.run();
    const setup = artis['waitForPluginSetup']();

    expect(artis['waitForPluginSetup']()).toBe(setup);
    await Promise.resolve();
    expect(setupExtensions).toHaveBeenCalledExactlyOnceWith(artis);
    expect(loadSceneData).not.toHaveBeenCalled();
    ready.resolve();
    await run;
    expect(loadSceneData).toHaveBeenCalledOnce();
  });

  it('扩展初始化失败时停止加载，同一实例不能重试', async () => {
    const { artis, loadSceneData } = createRunFixture();
    const setupExtensions = vi.fn().mockRejectedValue(new Error('setup failed'));

    Object.assign(artis, { optionsSnapshot: { setupExtensions } });
    await expect(artis.run()).rejects.toThrow('setup failed');
    await expect(artis.run()).rejects.toThrow('只能初始化一次');
    expect(setupExtensions).toHaveBeenCalledOnce();
    expect(loadSceneData).not.toHaveBeenCalled();
  });

  it('等待内置插件时实例已销毁则跳过扩展安装', async () => {
    const { artis } = createRunFixture();
    const plugins = deferred();
    const setupExtensions = vi.fn();

    Object.assign(artis, { optionsSnapshot: { setupExtensions } });
    artis['lifecycleState'].pluginSetupCompletion = plugins.promise;
    const run = artis.run();

    artis['lifecycleState']._disposed = true;
    plugins.resolve();
    await expect(run).rejects.toThrow('dispose 取消');
    expect(setupExtensions).not.toHaveBeenCalled();
  });

  it('拒绝并发与重复 run，避免重复装配监听和场景资源', async () => {
    const rendererReady = deferred();
    const { artis, prepareGizmo, onReady } = createRunFixture(rendererReady.promise);

    const first = artis.run();

    await Promise.resolve();
    await expect(artis.run()).rejects.toThrow('禁止重入');
    rendererReady.resolve();
    await first;

    expect(prepareGizmo).toHaveBeenCalledOnce();
    expect(onReady).toHaveBeenCalledOnce();
    await expect(artis.run()).rejects.toThrow('只能初始化一次');
  });

  it('dispose 使 await 中的旧 run 失效，不再 prepareGizmo/onReady', async () => {
    const rendererReady = deferred();
    const { artis, prepareGizmo, onReady } = createRunFixture(rendererReady.promise);
    const run = artis.run();

    await Promise.resolve();
    (artis as unknown as { lifecycleState: { _disposed: boolean; lifecycleGeneration: number } }).lifecycleState._disposed = true;
    (artis as unknown as { lifecycleState: { _disposed: boolean; lifecycleGeneration: number } }).lifecycleState.lifecycleGeneration++;
    rendererReady.resolve();

    await expect(run).rejects.toThrow('dispose 取消');
    expect(prepareGizmo).not.toHaveBeenCalled();
    expect(onReady).not.toHaveBeenCalled();
  });

  it('同步按输入顺序创建 Item，并行等待资源后只刷新一次', async () => {
    const resources = [deferred(), deferred(), deferred()];
    let resourceIndex = 0;
    const createItemCore = vi.fn((_item: { id: string }, _options: { goto: boolean }) => ({
      id: `item-${resourceIndex}`,
      resourcePromise: resources[resourceIndex++].promise,
    }));
    const gotoEdit = vi.fn();
    const fixture = {
      store: new ArtisStore(),
      item: { createItemCore },
      renderer: { gotoEdit },
      assertRunActive: vi.fn(),
    };

    const loading = (BaseArtis.prototype as unknown as { loadSceneData: (artisData?: unknown, generation?: number) => Promise<void> }).loadSceneData.call(fixture, {
      items: [{ id: 'first' }, { id: 'second' }, { id: 'third' }],
    });

    expect(createItemCore.mock.calls.map(call => call[0].id)).toEqual(['first', 'second', 'third']);
    expect(createItemCore.mock.calls.every(call => !call[1].goto)).toBe(true);
    expect(gotoEdit).not.toHaveBeenCalled();

    resources[2].resolve();
    resources[0].resolve();
    await Promise.resolve();
    expect(gotoEdit).not.toHaveBeenCalled();

    resources[1].resolve();
    await loading;
    expect(gotoEdit).toHaveBeenCalledOnce();
  });

  it('初始化父级在前的快照时，先建立子项再挂接组和画板', async () => {
    const createItemCore = vi.fn((item: { id: string }) => ({ id: item.id }));
    const fixture = { store: new ArtisStore(), item: { createItemCore }, renderer: { gotoEdit: vi.fn() } };
    const items = [
      { id: 'frame', type: 'frame', property: { children: ['group'] } },
      { id: 'group', type: 'group', parentId: 'frame', property: { children: ['sprite'] } },
      { id: 'sprite', type: 'sprite', parentId: 'group', property: {} },
    ];

    await (BaseArtis.prototype as unknown as { loadSceneData: (input: unknown) => Promise<void> }).loadSceneData.call(fixture, { items });
    expect(createItemCore.mock.calls.map(([item]) => item.id)).toEqual(['sprite', 'group', 'frame']);
    expect(items.map(item => item.id)).toEqual(['frame', 'group', 'sprite']);
  });

  it('初始化资源完成前实例被 dispose 时不刷新已销毁的 Player', async () => {
    const resource = deferred();
    const gotoEdit = vi.fn();
    const assertRunActive = vi.fn(() => {
      throw new Error('[Artis] 初始化已被 dispose 取消');
    });
    const fixture = {
      store: new ArtisStore(),
      item: {
        createItemCore: vi.fn(() => ({ resourcePromise: resource.promise })),
      },
      renderer: { gotoEdit },
      assertRunActive,
    };

    const loading = (BaseArtis.prototype as unknown as { loadSceneData: (artisData?: unknown, generation?: number) => Promise<void> }).loadSceneData.call(fixture, { items: [{}] }, 4);

    resource.resolve();

    await expect(loading).rejects.toThrow('dispose 取消');
    expect(assertRunActive).toHaveBeenCalledWith(4);
    expect(gotoEdit).not.toHaveBeenCalled();
  });
});
