// @vitest-environment jsdom
import { it, vi, expect, describe, beforeEach, afterEach } from 'vitest';
import type { spec, Player, Composition } from '../../../../../src/shared';
import { PlayerAdapter } from '../../../../../src/core/renderer/player';

/** Minimal test composition shape, covering only time/duration fields read by event synchronization. */
interface CompositionStub {
  time: number;
  getDuration: () => number;
  isDestroyed: boolean;
}

/** This is the test form of the private member of the PlayerAdapter class (see src/core/renderer/player/player-adapter.ts for the member list). */
type AdapterInternals = {
  sceneComposition: Composition | CompositionStub | undefined;
  _playing: boolean;
  _time: number;
  _currentScene?: spec.JSONScene;
  disposed: boolean;
  loadGeneration: number;
  player: Player;
  playerContainer: HTMLElement;
  containerWidth: number;
  containerHeight: number;
  playerEventDisposers: (() => void)[];
  cancelScheduledResize?: () => void;
  listeners: Record<string, unknown>;
  getListeners: (event: string) => unknown[];
  off: (event: string, listener: unknown) => void;
  emit: ReturnType<typeof vi.fn>;
  setupPlayerEvents (): void;
  setupManualContextRecovery (): void;
  buildPlayerContainer (): HTMLElement;
  disposePlayerOnly (): void;
}

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T> (): Deferred<T> {
  let resolve = (_value: T): void => {};
  const promise = new Promise<T>(_resolve => {
    resolve = _resolve;
  });

  return { promise, resolve };
}

/**
 * Create a PlayerAdapter that bypasses the rendering initialization and observes business synthesis ownership.
 *
 * @param sceneComposition - The current business synthesis held by the adapter.
 * @param nextComposition - Returns the new business synthesized after the scene loads.
 * @param externalCompositions - Disposal of external synthesis not handled by the Player adapter.
 */
function createAdapter (
  sceneComposition: Composition | undefined,
  nextComposition: Composition,
  externalCompositions: Composition[] = [],
) {
  const getCompositions = vi.fn(() => [nextComposition, ...externalCompositions]);
  const player = {
    loadScene: vi.fn(async () => nextComposition),
    getCompositions,
    pause: vi.fn(),
    dispose: vi.fn(),
  } as unknown as Player;
  const adapter = Object.create(PlayerAdapter.prototype) as PlayerAdapter;
  const internals = adapter as unknown as AdapterInternals;

  internals.player = player;
  internals.sceneComposition = sceneComposition;
  internals._playing = false;
  internals.disposed = false;
  internals.loadGeneration = 0;
  internals.emit = vi.fn();

  return { adapter, internals, player, getCompositions };
}

describe('PlayerAdapter composition ownership', () => {
  it('loadScene 只替换业务合成并保留外部 overlay', async () => {
    const oldScene = { dispose: vi.fn() } as unknown as Composition;
    const nextScene = { setIndex: vi.fn(), setTime: vi.fn() } as unknown as Composition;
    const overlay = { dispose: vi.fn() } as unknown as Composition;
    const { adapter, internals, player, getCompositions } = createAdapter(oldScene, nextScene, [overlay]);

    await adapter.loadScene({} as spec.JSONScene);

    expect(oldScene.dispose).toHaveBeenCalledOnce();
    expect(overlay.dispose).not.toHaveBeenCalled();
    expect(player.loadScene).toHaveBeenCalledOnce();
    expect(nextScene.setIndex).toHaveBeenCalledWith(0);
    expect(getCompositions).not.toHaveBeenCalled();
    expect(internals.sceneComposition).toBe(nextScene);
    expect(internals._playing).toBe(true);
    expect(internals.emit).toHaveBeenCalledWith('sceneLoaded', nextScene);
  });

  it('switchScene 和 seek 只操作当前业务合成', async () => {
    const oldScene = { dispose: vi.fn(), pause: vi.fn() } as unknown as Composition;
    const nextScene = { setIndex: vi.fn(), setTime: vi.fn() } as unknown as Composition;
    const { adapter, player } = createAdapter(oldScene, nextScene);

    await adapter.switchScene({} as spec.JSONScene);
    adapter.seek(12);

    expect(player.pause).not.toHaveBeenCalled();
    expect(oldScene.pause).not.toHaveBeenCalled();
    expect(oldScene.dispose).toHaveBeenCalledOnce();
    expect(nextScene.setTime).toHaveBeenCalledWith(12);
  });

  it('新场景加载失败时保留旧场景与播放状态', async () => {
    const oldSceneJson = { compositions: [] } as unknown as spec.JSONScene;
    const oldScene = { dispose: vi.fn() } as unknown as Composition;
    const nextScene = { setIndex: vi.fn() } as unknown as Composition;
    const { adapter, internals, player } = createAdapter(oldScene, nextScene);

    internals._currentScene = oldSceneJson;
    internals._playing = true;
    vi.mocked(player.loadScene).mockRejectedValueOnce(new Error('load failed'));

    await expect(adapter.loadScene({} as spec.JSONScene)).rejects.toThrow('load failed');

    expect(internals._currentScene).toBe(oldSceneJson);
    expect(internals.sceneComposition).toBe(oldScene);
    expect(internals._playing).toBe(true);
    expect(oldScene.dispose).not.toHaveBeenCalled();
  });

  it('加载期间 dispose 会取消提交并释放迟到的 composition', async () => {
    const pendingScene = deferred<Composition>();
    const oldScene = { dispose: vi.fn() } as unknown as Composition;
    const nextScene = { dispose: vi.fn(), setIndex: vi.fn() } as unknown as Composition;
    const { adapter, internals, player } = createAdapter(oldScene, nextScene);
    const playerContainer = document.createElement('div');

    document.body.appendChild(playerContainer);
    vi.mocked(player.loadScene).mockReturnValueOnce(pendingScene.promise as never);
    Object.assign(internals, {
      playerContainer,
      playerEventDisposers: [],
      listeners: {},
      getListeners: vi.fn(() => []),
      off: vi.fn(),
    });

    const load = adapter.loadScene({} as spec.JSONScene);

    adapter.dispose();
    pendingScene.resolve(nextScene);

    await expect(load).rejects.toThrow('canceled by dispose');
    expect(nextScene.dispose).toHaveBeenCalledOnce();
    expect(oldScene.dispose).not.toHaveBeenCalled();
    expect(internals.sceneComposition).toBe(oldScene);
  });
});

describe('PlayerAdapter viewport lifecycle', () => {
  it('相同尺寸不重复调度，连续尺寸变化只在下一帧提交最后一次 Player.resize', () => {
    const adapter = Object.create(PlayerAdapter.prototype) as PlayerAdapter;
    const playerContainer = document.createElement('div');
    const resize = vi.fn();
    const tick = vi.fn();
    let flushFrame: FrameRequestCallback | undefined;

    Object.assign(adapter as unknown as AdapterInternals, {
      containerWidth: 800,
      containerHeight: 600,
      playerContainer,
      player: { resize, tick, canvas: document.createElement('canvas') } as unknown as Player,
    });
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      flushFrame = callback;

      return 1;
    }));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    try {
      adapter.resize(800, 600);
      expect(resize).not.toHaveBeenCalled();

      adapter.resize(640, 360);
      adapter.resize(720, 420);
      expect(resize).not.toHaveBeenCalled();
      expect(tick).not.toHaveBeenCalled();
      expect(playerContainer.style.width).toBe('');
      expect(playerContainer.style.height).toBe('');
      expect((adapter as unknown as AdapterInternals).containerWidth).toBe(720);
      expect((adapter as unknown as AdapterInternals).containerHeight).toBe(420);

      flushFrame?.(0);
      flushFrame?.(0);
      expect(resize).toHaveBeenCalledOnce();
      expect(tick).toHaveBeenCalledOnce();
      expect((adapter as unknown as AdapterInternals).cancelScheduledResize).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('update 事件同步当前时间后再发出 progress', () => {
    const adapter = Object.create(PlayerAdapter.prototype) as PlayerAdapter;
    const listeners = new Map<string, () => void>();
    const composition = {
      time: 4.25,
      getDuration: () => 10,
      isDestroyed: false,
    };
    const emit = vi.fn();

    Object.assign(adapter as unknown as AdapterInternals, {
      _playing: true,
      _time: 0,
      sceneComposition: composition,
      playerEventDisposers: [],
      emit,
      player: {
        on: vi.fn((event: string, listener: () => void) => {
          listeners.set(event, listener);

          return vi.fn();
        }),
      } as unknown as Player,
    });

    (adapter as unknown as AdapterInternals).setupPlayerEvents();
    listeners.get('update')?.();

    expect(adapter.time).toBe(4.25);
    expect(emit).toHaveBeenCalledWith('progress', {
      duration: 10,
      time: 4.25,
      end: false,
      paused: false,
    });
  });

  it('为多个实例生成不重复的 DOM id，并提供稳定 data selector', () => {
    const firstAdapter = Object.create(PlayerAdapter.prototype) as PlayerAdapter;
    const secondAdapter = Object.create(PlayerAdapter.prototype) as PlayerAdapter;

    Object.assign(firstAdapter as unknown as AdapterInternals, { containerWidth: 800, containerHeight: 600 });
    Object.assign(secondAdapter as unknown as AdapterInternals, { containerWidth: 800, containerHeight: 600 });

    const first = (firstAdapter as unknown as AdapterInternals).buildPlayerContainer();

    document.body.appendChild(first);
    const second = (secondAdapter as unknown as AdapterInternals).buildPlayerContainer();

    expect(first.id).not.toBe(second.id);
    expect(first.dataset.artisPlayerContainer).toBe('');
    expect(second.dataset.artisPlayerContainer).toBe('');
    first.remove();
  });

  it('一个事件解绑器抛错时仍释放其余监听器和 Player', () => {
    const adapter = Object.create(PlayerAdapter.prototype) as PlayerAdapter;
    const firstError = new Error('listener cleanup failed');
    const nextDisposer = vi.fn();
    const disposePlayer = vi.fn();

    Object.assign(adapter as unknown as AdapterInternals, {
      playerEventDisposers: [
        () => {
          throw firstError;
        },
        nextDisposer,
      ],
      player: { dispose: disposePlayer } as unknown as Player,
    });

    expect(() => (adapter as unknown as AdapterInternals).disposePlayerOnly()).toThrow(firstError);
    expect(nextDisposer).toHaveBeenCalledOnce();
    expect(disposePlayer).toHaveBeenCalledOnce();
  });
});

/** Create an independent context to explicitly separate native extensions calls from browser asynchronous event dispatch. */
function createContextAdapter (supportsExtension = true, webgl1 = false) {
  const canvas = document.createElement('canvas');
  const listeners = new Map<string, () => void>();
  let contextLost = false;
  const originalLoseContext = vi.fn(() => {
    contextLost = true;
  });
  const extension = {
    loseContext: originalLoseContext,
    restoreContext: vi.fn(),
  };
  const gl = {
    isContextLost: () => contextLost,
    getExtension: vi.fn(() => supportsExtension ? extension : null),
  };

  vi.spyOn(canvas, 'getContext').mockImplementation(((name: string) => {
    if (webgl1 && name === 'webgl2') {
      return null;
    }

    return gl as unknown as WebGLRenderingContext;
  }) as HTMLCanvasElement['getContext']);
  const player = {
    canvas,
    on: vi.fn((name: string, listener: () => void) => {
      listeners.set(name, listener);

      return () => {
        listeners.delete(name);
      };
    }),
    dispose: vi.fn(),
  };
  const adapter = Object.create(PlayerAdapter.prototype) as PlayerAdapter;
  const emit = vi.fn();

  Object.assign(adapter, {
    player,
    playerContainer: document.createElement('div'),
    disposed: false,
    loadGeneration: 0,
    playerEventDisposers: [],
    emit,
    getListeners: () => [],
  });
  const internals = adapter as unknown as {
    setupPlayerEvents: () => void;
    setupManualContextRecovery: () => void;
  };

  internals.setupPlayerEvents();
  internals.setupManualContextRecovery();

  const dispatchLost = (): void => {
    contextLost = true;
    listeners.get('webglcontextlost')?.();
    canvas.dispatchEvent(new Event('webglcontextlost'));
  };
  const dispatchRestored = (): void => {
    contextLost = false;
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    listeners.get('webglcontextrestored')?.();
  };

  return { adapter, canvas, gl, extension, originalLoseContext, player, emit, dispatchLost, dispatchRestored };
}

describe('PlayerAdapter manual context recovery', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([false, true])('手动丢失等待 DOM 事件结束后恢复，WebGL1=%s', webgl1 => {
    const { adapter, gl, extension, originalLoseContext, emit, dispatchLost, dispatchRestored } = createContextAdapter(true, webgl1);

    extension.loseContext();
    vi.runAllTimers();
    expect(extension.restoreContext).not.toHaveBeenCalled();
    expect(originalLoseContext.mock.contexts[0]).toBe(extension);

    dispatchLost();
    expect(emit).toHaveBeenCalledWith('contextLost');
    expect(extension.restoreContext).not.toHaveBeenCalled();
    vi.runAllTimers();

    expect(extension.restoreContext).toHaveBeenCalledOnce();
    expect(gl.isContextLost()).toBe(true);
    expect(emit).not.toHaveBeenCalledWith('contextRestored');

    dispatchRestored();
    expect(gl.isContextLost()).toBe(false);
    expect(emit).toHaveBeenCalledWith('contextRestored');
    adapter.dispose();
  });

  it.each([false, true])('真实丢失不请求扩展恢复，即使丢失后又调用 loseContext=%s', callExtension => {
    const { adapter, extension, emit, dispatchLost } = createContextAdapter();

    dispatchLost();
    if (callExtension) {
      extension.loseContext();
      dispatchLost();
    }
    vi.runAllTimers();

    expect(emit).toHaveBeenCalledWith('contextLost');
    expect(extension.restoreContext).not.toHaveBeenCalled();
    adapter.dispose();
  });

  it('重复丢失只安排一次恢复，并支持后续多轮丢失恢复', () => {
    const { adapter, extension, dispatchLost, dispatchRestored } = createContextAdapter();

    for (let cycle = 1; cycle <= 2; cycle++) {
      extension.loseContext();
      dispatchLost();
      extension.loseContext();
      dispatchLost();
      vi.runAllTimers();
      expect(extension.restoreContext).toHaveBeenCalledTimes(cycle);
      dispatchRestored();
    }
    dispatchLost();
    vi.runAllTimers();
    expect(extension.restoreContext).toHaveBeenCalledTimes(2);
    adapter.dispose();
  });

  it('上下文已被外部恢复时取消待执行的自动恢复', () => {
    const { adapter, extension, dispatchLost, dispatchRestored } = createContextAdapter();

    extension.loseContext();
    dispatchLost();
    extension.restoreContext();
    dispatchRestored();
    vi.runAllTimers();

    expect(extension.restoreContext).toHaveBeenCalledOnce();
    adapter.dispose();
  });

  it.each([false, true])('dispose 撤销包装和恢复任务，DOM lost 已派发=%s', lostDispatched => {
    const { adapter, extension, originalLoseContext, player, dispatchLost } = createContextAdapter();
    const wrappedLoseContext = extension.loseContext;

    wrappedLoseContext();
    if (lostDispatched) {
      dispatchLost();
    }
    player.dispose.mockImplementation(() => {
      expect(extension.loseContext).toBe(originalLoseContext);
      extension.loseContext();
    });

    adapter.dispose();
    dispatchLost();
    wrappedLoseContext();
    vi.runAllTimers();

    expect(player.dispose).toHaveBeenCalledOnce();
    expect(originalLoseContext).toHaveBeenCalledTimes(2);
    expect(extension.restoreContext).not.toHaveBeenCalled();
  });

  it('扩展不可用时仍转发丢失和恢复事件', () => {
    const { adapter, extension, emit, dispatchLost, dispatchRestored } = createContextAdapter(false);

    dispatchLost();
    dispatchRestored();
    vi.runAllTimers();

    expect(emit).toHaveBeenCalledWith('contextLost');
    expect(emit).toHaveBeenCalledWith('contextRestored');
    expect(extension.restoreContext).not.toHaveBeenCalled();
    adapter.dispose();
  });

  it('原生调用抛错时不遗留手动丢失标记', () => {
    const { adapter, extension, originalLoseContext, dispatchLost } = createContextAdapter();

    originalLoseContext.mockImplementationOnce(() => {
      throw new Error('lose failed');
    });

    expect(() => extension.loseContext()).toThrow('lose failed');
    dispatchLost();
    vi.runAllTimers();

    expect(extension.restoreContext).not.toHaveBeenCalled();
    adapter.dispose();
  });

  it('各实例的恢复任务独立，dispose 不覆盖后来安装的扩展包装', () => {
    const first = createContextAdapter();
    const second = createContextAdapter();
    const laterWrapper = vi.fn(first.extension.loseContext);

    first.extension.loseContext = laterWrapper;

    first.extension.loseContext();
    first.dispatchLost();
    second.extension.loseContext();
    second.dispatchLost();
    first.adapter.dispose();
    vi.runAllTimers();

    expect(first.extension.loseContext).toBe(laterWrapper);
    expect(first.extension.restoreContext).not.toHaveBeenCalled();
    expect(second.extension.restoreContext).toHaveBeenCalledOnce();
    second.adapter.dispose();
  });
});
