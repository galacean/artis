/**
 * AssetManager test for animation resource management unit.
 *
 * Coverage: loadEffectAsset (fetch/parsing/patch endBehavior/cache/state machine/failure),
 * getMainCompositionSize, findLoadedEffectByUrl, purgeUnused(type) by type
 */
import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest';
import { spec } from '../../../../src/shared';
import { AssetType, AssetManager, AssetLoadState } from '../../../../src/core/asset';

/**
 * Construct a minimal scene data that controls the main synthesis behavior and dimensions.
 *
 * @param opts - Main synthesis behavior, preview dimensions, entry synthesis ID, and synthesis quantity.
 */
function makeScene (opts: {
  endBehavior?: spec.EndBehavior;
  previewSize?: [number, number];
  compositionId?: string;
  comps?: number;
} = {}): spec.JSONScene {
  const eb = opts.endBehavior ?? spec.EndBehavior.freeze;
  const ps = opts.previewSize ?? [100, 200];
  const n = opts.comps ?? 1;
  const compositions = [] as spec.CompositionData[];

  for (let i = 0; i < n; i++) {
    compositions.push({ id: `comp-${i}`, endBehavior: eb, previewSize: ps } as unknown as spec.CompositionData);
  }
  const scene = { compositions } as unknown as spec.JSONScene;

  if (opts.compositionId !== undefined) {
    scene.compositionId = opts.compositionId;
  }

  return scene;
}

describe('AssetManager - getMainCompositionSize', () => {
  const am = new AssetManager();

  it('compositionId 命中对应合成尺寸', () => {
    const scene = makeScene({ comps: 2, previewSize: [100, 200], compositionId: 'comp-1' })

    ;(scene.compositions[1] as unknown as { previewSize: [number, number] }).previewSize = [320, 480];
    expect(am.getMainCompositionSize(scene)).toEqual([320, 480]);
  });

  it('无 compositionId 取 compositions[0]', () => {
    expect(am.getMainCompositionSize(makeScene({ previewSize: [300, 600] }))).toEqual([300, 600]);
  });

  it('previewSize 缺失/非法时兜底 [750,1624]', () => {
    expect(am.getMainCompositionSize({ compositions: [{ id: 'c', endBehavior: spec.EndBehavior.restart }] } as unknown as spec.JSONScene)).toEqual([750, 1624]);
    expect(am.getMainCompositionSize({ compositions: [] } as unknown as spec.JSONScene)).toEqual([750, 1624]);
    expect(am.getMainCompositionSize({ compositions: [{ id: 'c', previewSize: [0, 0] }] } as unknown as spec.JSONScene)).toEqual([750, 1624]);
  });
});

describe('AssetManager - image previewUrl', () => {
  it('registerAsset 保存图片预览地址并可按元素读取', () => {
    const am = new AssetManager();
    const id = am.registerAsset('https://cdn/origin', {
      type: AssetType.IMAGE,
      previewUrl: 'https://cdn/origin.webp',
    });

    am.bindAssetToElement(id, 'sprite-1');
    expect(am.getAsset(id)).toMatchObject({
      url: 'https://cdn/origin',
      previewUrl: 'https://cdn/origin.webp',
    });
    expect(am.getAssetsByElementId('sprite-1')[0]).toMatchObject({ previewUrl: 'https://cdn/origin.webp' });
  });
});

describe('AssetManager - loadEffectAsset', () => {
  let am: AssetManager;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    am = new AssetManager();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function setResponse (scene: spec.JSONScene) {
    fetchMock.mockResolvedValue({ ok: true, json: async () => scene });
  }

  it('patch: freeze → restart', async () => {
    setResponse(makeScene({ endBehavior: spec.EndBehavior.freeze }));
    const entry = await am.loadEffectAsset('http://x/e1.json');

    expect((entry.effectData as spec.JSONScene).compositions[0].endBehavior).toBe(spec.EndBehavior.restart);
    expect(entry.state).toBe(AssetLoadState.LOADED);
  });

  it('patch: destroy → restart', async () => {
    setResponse(makeScene({ endBehavior: spec.EndBehavior.destroy }));
    const entry = await am.loadEffectAsset('http://x/e2.json');

    expect((entry.effectData as spec.JSONScene).compositions[0].endBehavior).toBe(spec.EndBehavior.restart);
  });

  it('patch: forward 不动（无限播放保持）', async () => {
    setResponse(makeScene({ endBehavior: spec.EndBehavior.forward }));
    const entry = await am.loadEffectAsset('http://x/e3.json');

    expect((entry.effectData as spec.JSONScene).compositions[0].endBehavior).toBe(spec.EndBehavior.forward);
  });

  it('patch: restart 不动', async () => {
    setResponse(makeScene({ endBehavior: spec.EndBehavior.restart }));
    const entry = await am.loadEffectAsset('http://x/e4.json');

    expect((entry.effectData as spec.JSONScene).compositions[0].endBehavior).toBe(spec.EndBehavior.restart);
  });

  it('缓存: 同 URL 第二次命中不 re-fetch', async () => {
    setResponse(makeScene({ endBehavior: spec.EndBehavior.freeze }));
    await am.loadEffectAsset('http://x/cached.json');
    await am.loadEffectAsset('http://x/cached.json');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('并发: 同 URL 的在途调用共享一次请求与同一条目', async () => {
    let resolveFetch!: (response: { ok: true; json: () => Promise<spec.JSONScene> }) => void;

    fetchMock.mockReturnValue(new Promise(resolve => {
      resolveFetch = resolve;
    }));

    const first = am.loadEffectAsset('http://x/concurrent.json');
    const second = am.loadEffectAsset('http://x/concurrent.json');

    expect(first).toBe(second);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch({ ok: true, json: async () => makeScene() });
    const [firstEntry, secondEntry] = await Promise.all([first, second]);

    expect(firstEntry).toBe(secondEntry);
    expect(am.getAllAssets()).toHaveLength(1);
  });

  it('dispose 取消在途请求并禁止后续加载', async () => {
    let signal: AbortSignal | undefined;

    // eslint-disable-next-line @typescript-eslint/no-misused-promises
    fetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      signal = init?.signal ?? undefined;

      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
      });
    });

    const loading = am.loadEffectAsset('http://x/dispose.json');

    am.dispose();

    expect(signal?.aborted).toBe(true);
    await expect(loading).rejects.toMatchObject({ name: 'AbortError' });
    await expect(am.loadEffectAsset('http://x/after-dispose.json')).rejects.toThrow('after dispose');
    expect(am.getAllAssets()).toEqual([]);
  });

  it('mainCompositionSize 来自主合成 previewSize', async () => {
    setResponse(makeScene({ previewSize: [400, 800] }));
    const entry = await am.loadEffectAsset('http://x/sz.json');

    expect(entry.mainCompositionSize).toEqual([400, 800]);
  });

  it('失败: state=ERROR + 抛 + 不残留条目', async () => {
    fetchMock.mockRejectedValue(new Error('network'));
    await expect(am.loadEffectAsset('http://x/bad.json')).rejects.toThrow('network');
    expect(am.findLoadedEffectByUrl('http://x/bad.json')).toBeUndefined();
    setResponse(makeScene({ endBehavior: spec.EndBehavior.restart }));
    const entry = await am.loadEffectAsset('http://x/bad.json');

    expect(entry.state).toBe(AssetLoadState.LOADED);
  });

  it('response.ok=false 抛', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404 });
    await expect(am.loadEffectAsset('http://x/404.json')).rejects.toThrow();
  });
});

describe('AssetManager - findLoadedEffectByUrl', () => {
  let am: AssetManager;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    am = new AssetManager();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('未加载返回 undefined；加载后命中', async () => {
    expect(am.findLoadedEffectByUrl('http://x/e.json')).toBeUndefined();
    fetchMock.mockResolvedValue({ ok: true, json: async () => makeScene({ endBehavior: spec.EndBehavior.restart }) });
    await am.loadEffectAsset('http://x/e.json');
    expect(am.findLoadedEffectByUrl('http://x/e.json')).toBeDefined();
    expect(am.findLoadedEffectByUrl('http://x/other.json')).toBeUndefined();
  });
});

describe('AssetManager - purgeUnused(type)', () => {
  it('不回收仍在加载中的 effect 条目', async () => {
    const am = new AssetManager();
    let resolveFetch!: (response: { ok: boolean; json: () => Promise<ReturnType<typeof makeScene>> }) => void;
    const fetchPromise = new Promise<{ ok: boolean; json: () => Promise<ReturnType<typeof makeScene>> }>(resolve => {
      resolveFetch = resolve;
    });

    vi.stubGlobal('fetch', vi.fn(() => fetchPromise));
    try {
      const loading = am.loadEffectAsset('http://x/loading.json');

      await vi.waitFor(() => {
        expect(am.getAllAssets()).toHaveLength(1);
      });

      am.purgeUnused(AssetType.EFFECT);
      expect(am.getAllAssets()).toHaveLength(1);

      resolveFetch({ ok: true, json: async () => makeScene({ endBehavior: spec.EndBehavior.restart }) });
      await expect(loading).resolves.toEqual(expect.objectContaining({ state: AssetLoadState.LOADED }));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('仅释放 effect，保留 image（按类型过滤）', async () => {
    const am = new AssetManager();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => makeScene({ endBehavior: spec.EndBehavior.restart }) });

    vi.stubGlobal('fetch', fetchMock);
    try {
      am.registerAsset('http://x/img.png', { type: AssetType.IMAGE });
      await am.loadEffectAsset('http://x/e.json');
      expect(am.getAllAssets().length).toBe(2);

      am.purgeUnused(AssetType.EFFECT);

      const types = am.getAllAssets().map(a => a.type);

      expect(types).toContain('image');
      expect(types).not.toContain('effect');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('effect 仍有引用时不被 purge', async () => {
    const am = new AssetManager();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => makeScene({ endBehavior: spec.EndBehavior.restart }) });

    vi.stubGlobal('fetch', fetchMock);
    try {
      const entry = await am.loadEffectAsset('http://x/e.json');

      am.bindAssetToElement(entry.id, 'elem-1');
      am.purgeUnused(AssetType.EFFECT);
      expect(am.findLoadedEffectByUrl('http://x/e.json')).toBeDefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

declare module '../../../../src/core/asset/asset-manager' {
  interface ArtisAssetMap {
    testAsset: BaseAssetEntry & { type: 'testAsset'; value: number };
  }
}

describe('AssetManager 自定义资源', () => {
  function fixture (load = vi.fn(async () => {}), dispose = vi.fn((_entry: { name: string }): void | Promise<void> => {})) {
    const assets = new AssetManager();

    assets.registerAssetAdapter('testAsset', {
      create: (base, fields) => ({ ...base, ...fields, type: 'testAsset' }),
      load, dispose,
    });

    return { assets, load, dispose, add: (name: string) => assets.registerAsset(name, { type: 'testAsset', value: 0 }) };
  }

  it('同一在途任务只加载一次，失败后重新创建条目，旧快照保持独立', async () => {
    const { assets, add, load, dispose } = fixture();
    const id = add('a');

    load.mockRejectedValueOnce(new Error('load'));
    const task = assets.loadAsset(id);

    expect(assets.loadAsset(id)).toBe(task);
    await expect(task).rejects.toThrow('load');
    const failed = assets.getAsset(id);

    await assets.loadAsset(id);
    assets.bindAssetToElement(id, 'item');
    expect(failed).toMatchObject({ state: 'error', users: [] });
    expect(assets.getAsset(id)).toMatchObject({ state: 'loaded', users: ['item'] });
    expect(load).toHaveBeenCalledTimes(2);
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('整批引用校验后才修改，释放出错也继续回收其他条目', () => {
    const { assets, add, dispose } = fixture();
    const ids = [add('a'), add('b')];
    const remove = { elementId: 'item', assetIds: [] };

    assets.updateBindings([{ elementId: 'item', assetIds: ids }]);
    expect(() => assets.updateBindings([remove, { elementId: 'other', assetIds: ['missing'] }], true)).toThrow();
    expect(assets.getAssetsByElementId('item')).toHaveLength(2);
    dispose.mockImplementationOnce(() => { throw new Error('release'); });
    expect(() => assets.updateBindings([remove], true)).toThrow(AggregateError);
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(assets.getAllAssets()).toEqual([]);
  });

  it.each([true, false])('加载完成时重新确认回收请求，重新绑定为 %s', async rebind => {
    const { assets, add, dispose } = fixture();
    const id = add('a');
    const task = assets.loadAsset(id);

    assets.bindAssetToElement(id, 'item');
    assets.updateBindings([{ elementId: 'item', assetIds: [] }], true);
    if (rebind) { assets.bindAssetToElement(id, 'other'); }
    await task;
    expect(assets.getAllAssets()).toHaveLength(rebind ? 1 : 0);
    expect(dispose).toHaveBeenCalledTimes(rebind ? 0 : 1);
  });

  it('等待异步释放并聚合错误，不接管外部资源', async () => {
    const { assets, add, dispose } = fixture();

    add('a');
    assets.registerAsset('external', { type: 'testAsset', value: 1, ownership: 'external' });
    dispose.mockImplementationOnce(async () => { throw new Error('release'); });
    assets.dispose();
    await expect(assets.waitForCleanup()).rejects.toThrow(AggregateError);
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('忽略取消的加载超时后仍释放迟到的资源', async () => {
    vi.useFakeTimers();
    try {
      let finish!: () => void;
      const { assets, add, dispose } = fixture(vi.fn(() => new Promise<void>(resolve => { finish = resolve; })));
      const loading = assets.loadAsset(add('slow'));

      await Promise.resolve();
      assets.dispose();
      const cleanup = expect(assets.waitForCleanup()).rejects.toThrow('timed out');

      await vi.advanceTimersByTimeAsync(5000);
      await cleanup;
      expect(dispose).not.toHaveBeenCalled();
      finish();
      await expect(loading).rejects.toMatchObject({ name: 'AbortError' });
      expect(dispose).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('拒绝无法按数据字段生成快照的类实例', () => {
    const assets = new AssetManager();

    assets.registerAssetAdapter('testAsset', {
      create: base => Object.assign(new class {
        readonly type = 'testAsset';
        get value () { return 1; }
      }(), base),
      load: vi.fn(), dispose: vi.fn(),
    });
    expect(() => assets.registerAsset('x', { type: 'testAsset', value: 0 })).toThrow(/plain asset/);
  });

  it('推断类型时忽略查询参数和片段', () => {
    const assets = new AssetManager();
    const types = ['test.png?t=1', 'icon.svg#foo', 'clip.mp4?v=1'].map(url => assets.getAsset(assets.registerAsset(url))?.type);

    expect(types).toEqual(['image', 'image', 'video']);
  });
});
