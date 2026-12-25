import { describe, expect, it, vi } from 'vitest';
import { AssetManager } from '../../../src/core/asset';
import { BaseArtis } from '../../../src/artis/base-artis';
import { trackEventSubscriptions } from '../../../src/artis/track-event-subscriptions';
import { EventEmitter } from '../../../src/shared';
import type { ArtisOwnedResources } from '../../../src/artis/types';

declare module '../../../src/core/asset/asset-manager' {
  interface ArtisAssetMap {
    mesh: BaseAssetEntry & { type: 'mesh'; loaded: boolean };
  }
}

/** Construct a lifecycle test replacement that covers BaseArtis.dispose. */
function createDisposableBaseArtis () {
  const dispose = (): ReturnType<typeof vi.fn> => vi.fn();
  const loadingDispose = dispose();
  const viewDispose = dispose();
  const rendererDispose = dispose();
  const bootstrapDispose = dispose();
  const editor2DDispose = dispose();
  const layerDispose = dispose();
  const coreBindingsOff = dispose();
  const selectionBindingsOff = dispose();
  const stateRuntimeOff = dispose();
  const stabilityDispose = dispose();
  const errorDispose = dispose();
  const screenshotDispose = dispose();
  const htmlCardDispose = dispose();
  const assetImportDispose = dispose();
  const assetManagerDispose = dispose();
  const historyDispose = dispose();
  const pluginDispose = vi.fn().mockResolvedValue(undefined);
  const events = new EventEmitter<{ event: [] }>();
  const publicEventsOff = trackEventSubscriptions(events);

  events.on('event', vi.fn());
  const artis = Object.create(BaseArtis.prototype) as BaseArtis;

  Object.assign(artis as unknown as { _ownedResources: ArtisOwnedResources }, {
    _ownedResources: {
      keybinding: { dispose: dispose() },
      gizmoBootstrap: { dispose: bootstrapDispose },
      operations: { dispose: dispose() },
      errorFacade: { dispose: errorDispose },
      perfFacade: { dispose: dispose() },
      stabilityFacade: { dispose: stabilityDispose },
      coreEventBindingsOff: coreBindingsOff,
      selectionBindingsOff: selectionBindingsOff,
      stateRuntimeOff: stateRuntimeOff,
      publicEventsOff,
      gizmoComposition: { dispose: layerDispose },
    },
    _disposed: false,
    lifecycleGeneration: 0,
    pluginSetupCompletion: Promise.resolve(),
    emitBase: vi.fn(),
    loadingTips: { dispose: loadingDispose },
    screenshot: { dispose: screenshotDispose },
    htmlCard: { dispose: htmlCardDispose },
    plugins: { dispose: pluginDispose },
    assetImport: { dispose: assetImportDispose },
    assets: { beginDispose: vi.fn(), dispose: assetManagerDispose, waitForCleanup: vi.fn() },
    history: {
      clear: vi.fn(),
      dispose: historyDispose,
      setErrorEventHandler: vi.fn(),
    },
    command: {
      setCommandGuard: vi.fn(),
      dispose: dispose(),
    },
    item: { releaseCustomItems: vi.fn(), setMutationRecorder: vi.fn(), setPerfMonitor: vi.fn() },
    store: { unbind: vi.fn() },
    editor2D: { dispose: editor2DDispose, getLoadingManager: () => ({}) },
    states: { dispose: dispose() },
    view: { dispose: viewDispose },
    renderer: { dispose: rendererDispose },
    getListeners: events.getListeners,
  });

  return {
    artis,
    loadingDispose,
    viewDispose,
    rendererDispose,
    bootstrapDispose,
    editor2DDispose,
    layerDispose,
    coreBindingsOff,
    selectionBindingsOff,
    stateRuntimeOff,
    stabilityDispose,
    errorDispose,
    screenshotDispose,
    htmlCardDispose,
    assetImportDispose,
    assetManagerDispose,
    historyDispose,
    pluginDispose,
  };
}

describe('BaseArtis dispose lifecycle', () => {
  it('取消加载后等待迟到的自有资源释放，再销毁 Renderer', async () => {
    const { artis, rendererDispose } = createDisposableBaseArtis();
    const assets = new AssetManager();
    const release = vi.fn();
    const aborted = vi.fn();
    let finish!: () => void;
    const loading = new Promise<void>(resolve => { finish = resolve; });

    Object.assign(artis, { assets });
    assets.registerAssetAdapter('mesh', {
      create: (base, fields) => ({ ...base, ...fields, type: 'mesh' }),
      load: async (entry, signal) => {
        signal.addEventListener('abort', aborted);
        expect(Reflect.set(entry, 'id', 'other')).toBe(false);
        await loading;
        entry.loaded = true;
      },
      dispose: entry => release(entry.id, entry.loaded),
    });
    const id = assets.registerAsset('mesh.bin', { type: 'mesh', loaded: false });
    const task = assets.loadAsset(id);

    await Promise.resolve();
    const disposal = artis.disposeAsync();

    expect(aborted).toHaveBeenCalledOnce();
    expect(assets.isDisposed).toBe(true);
    await vi.waitFor(() => expect(assets.getAsset(id)).toBeUndefined());
    expect(rendererDispose).not.toHaveBeenCalled();
    finish();
    await expect(task).rejects.toMatchObject({ name: 'AbortError' });
    await disposal;
    expect(release).toHaveBeenCalledExactlyOnceWith(id, true);
    expect(release).toHaveBeenCalledBefore(rendererDispose);
  });

  it('立即关闭提示，等待插件退出后按顺序释放资源，且重复调用安全', async () => {
    const {
      artis,
      loadingDispose,
      viewDispose,
      rendererDispose,
      bootstrapDispose,
      editor2DDispose,
      layerDispose,
      coreBindingsOff,
      selectionBindingsOff,
      stateRuntimeOff,
      stabilityDispose,
      errorDispose,
      assetManagerDispose,
      historyDispose,
      pluginDispose,
    } = createDisposableBaseArtis();

    artis.dispose();
    expect(loadingDispose).toHaveBeenCalledOnce();
    artis.dispose();
    await artis.disposeAsync();

    expect(viewDispose).toHaveBeenCalledOnce();
    expect(rendererDispose).toHaveBeenCalledOnce();
    expect(coreBindingsOff).toHaveBeenCalledOnce();
    expect(selectionBindingsOff).toHaveBeenCalledOnce();
    expect(stateRuntimeOff).toHaveBeenCalledOnce();
    expect(stabilityDispose).toHaveBeenCalledOnce();
    expect(errorDispose).toHaveBeenCalledOnce();
    expect(bootstrapDispose).toHaveBeenCalledOnce();
    expect(layerDispose).toHaveBeenCalledOnce();
    expect(editor2DDispose).not.toHaveBeenCalled();
    expect(coreBindingsOff.mock.invocationCallOrder[0]).toBeLessThan(layerDispose.mock.invocationCallOrder[0]);
    expect(stabilityDispose.mock.invocationCallOrder[0]).toBeLessThan(errorDispose.mock.invocationCallOrder[0]);
    expect(bootstrapDispose.mock.invocationCallOrder[0]).toBeLessThan(layerDispose.mock.invocationCallOrder[0]);
    expect(layerDispose.mock.invocationCallOrder[0]).toBeLessThan(rendererDispose.mock.invocationCallOrder[0]);
    expect(loadingDispose.mock.invocationCallOrder[0]).toBeLessThan(pluginDispose.mock.invocationCallOrder[0]);
    expect(viewDispose.mock.invocationCallOrder[0]).toBeLessThan(rendererDispose.mock.invocationCallOrder[0]);
    expect(pluginDispose.mock.invocationCallOrder[0]).toBeLessThan(assetManagerDispose.mock.invocationCallOrder[0]);
    expect(historyDispose).toHaveBeenCalledOnce();
    expect((artis as unknown as { getListeners: (event: string) => unknown[] }).getListeners('event')).toEqual([]);
  });

  it('单个清理器失败时仍执行全部后续释放，并在 disposeAsync 聚合错误', async () => {
    const {
      artis,
      screenshotDispose,
      htmlCardDispose,
      assetImportDispose,
      rendererDispose,
      pluginDispose,
    } = createDisposableBaseArtis();

    screenshotDispose.mockImplementation(() => {
      throw new Error('screenshot failed');
    });
    pluginDispose.mockRejectedValueOnce(new Error('plugin failed'));

    await expect(artis.disposeAsync()).rejects.toBeInstanceOf(AggregateError);

    expect(htmlCardDispose).toHaveBeenCalledOnce();
    expect(assetImportDispose).toHaveBeenCalledOnce();
    expect(rendererDispose).toHaveBeenCalledOnce();
    expect((artis as unknown as { getListeners: (event: string) => unknown[] }).getListeners('event')).toEqual([]);
  });
});
