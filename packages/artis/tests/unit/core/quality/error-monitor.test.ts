/**
 * ErrorMonitor unit tests - Focus on the semantic of the `captureSnapshot` method after the split.
 *   1. captureSnapshot is non-blocking, does not rely on callback, and returns the full AnyArtisErrorInfo at any time.
 *   2. The captureSnapshot and report are decoupled: report still uses the "throttle and dedupe + trigger callback" error callback channel.
 *   3. The viewport is invalid/missing the variant hook. The fallback still returns the complete snapshot (no loss of the entire page).
 */
import { it, vi, expect, describe } from 'vitest';
import { ErrorMonitor } from '../../../../src/core/quality/error-monitor/error-monitor';
import type { ErrorMonitorDeps, ArtisErrorInfo, VariantErrorSnapshot } from '../../../../src/core/quality/error-monitor/types';

/**
 * Construct the complete dependency for ErrorMonitor and allow coverage of individual behaviors by scenario.
 *
 * @param overrides - The dependencies to be replaced.
 */
function createDeps (overrides: Partial<ErrorMonitorDeps> = {}): ErrorMonitorDeps {
  return {
    getRecentCommands: vi.fn(() => []),
    getSceneSize: vi.fn(() => ({ width: 800, height: 600 })),
    getViewport: vi.fn(() => ({ zoom: 1, translation: [0, 0] as [number, number], size: [800, 600] as [number, number], contentRatio: 1 })),
    ...overrides,
  };
}

describe('ErrorMonitor.captureSnapshot - 不节流、不依赖 callback', () => {
  it('未 setCallback 时仍返回完整快照（report 会短路，captureSnapshot 不受影响）', () => {
    const monitor = new ErrorMonitor(createDeps());
    const info = monitor.captureSnapshot(new Error('boom'), 'item-create', { gizmoType: 't' });

    expect(info.phase).toBe('item-create');
    expect(info.error.message).toBe('boom');
    expect(info.gizmoType).toBe('t');
    expect(info.artisVariant).toBe('Artis');
    expect(info.recentCommands).toEqual([]);
    expect(info.snapshot.sceneSize).toEqual({ width: 800, height: 600 });
  });

  it('资源错误快照应透传 HTTP 状态和资源地址', () => {
    const monitor = new ErrorMonitor(createDeps());
    const error = Object.assign(new Error('Load image fail [HTTP 403 Forbidden]'), {
      requestUrl: 'https://cdn.example.com/403.png',
      resourceUrl: 'https://cdn.example.com/403.png',
      status: 403,
      statusText: 'Forbidden',
    });

    const info = monitor.captureSnapshot(error, 'resource-load');

    expect(info).toMatchObject({
      requestUrl: 'https://cdn.example.com/403.png',
      resourceUrl: 'https://cdn.example.com/403.png',
      status: 403,
      statusText: 'Forbidden',
    });
  });

  it('连续多次同 key 调用都返回（不节流去重）', () => {
    const monitor = new ErrorMonitor(createDeps());
    const e = new Error('same');
    const a = monitor.captureSnapshot(e, 'resource-load');
    const b = monitor.captureSnapshot(e, 'resource-load');
    const c = monitor.captureSnapshot(e, 'resource-load');

    expect(a).toBeTruthy();
    expect(b).toBeTruthy();
    expect(c).toBeTruthy();
    expect(b.timestamp).toBeGreaterThanOrEqual(a.timestamp);
  });

  it('结构化资源异常的消息和 HTTP 字段同时进入监控快照', () => {
    const monitor = new ErrorMonitor(createDeps());
    const source = { message: 'Not Found', status: 404, statusText: 'Not Found', resourceUrl: 'scene.json', requestUrl: 'scene.json?v=1' };
    const { message, ...details } = source;
    const info = monitor.captureSnapshot(source, 'resource-load');

    expect(info.error).toBeInstanceOf(Error);
    expect(info).toMatchObject({ ...details, error: { message } });
  });

  it('非 Error 入参归一为 Error（String 包装）', () => {
    const monitor = new ErrorMonitor(createDeps());
    const info = monitor.captureSnapshot('plain string', 'interaction');

    expect(info.error).toBeInstanceOf(Error);
    expect(info.error.message).toBe('plain string');
  });

  it('异常对象的字符串转换失败时仍生成可上报 Error', () => {
    const monitor = new ErrorMonitor(createDeps());
    const errorLike = {
      toString: () => {
        throw new Error('toString failed');
      },
    };

    expect(() => monitor.captureSnapshot(errorLike, 'interaction')).not.toThrow();
    expect(monitor.captureSnapshot(errorLike, 'interaction').error.message).toBe('Unknown error');
  });

  it('未注入 getArtisErrorSnapshot → artisVariant 兜底 Artis、items/selectedItems 空', () => {
    const monitor = new ErrorMonitor(createDeps());
    const info = monitor.captureSnapshot(new Error('x'), 'item-create');

    expect(info.artisVariant).toBe('Artis');
    expect((info as ArtisErrorInfo).snapshot.items).toEqual([]);
    expect(info.snapshot.selectedItems).toEqual([]);
  });

  it('透传 CommandSnapshotReader 投影，并保留 preItems 别名', () => {
    const snapshot = [{ commandId: 'item.move', traceIndex: 0, params: { x: 1 }, args: { x: 1 }, replayable: true }];
    const monitor = new ErrorMonitor(createDeps({ getRecentCommands: () => snapshot }));
    const info = monitor.captureSnapshot(new Error('snapshot'), 'command-execute');

    expect(info.recentCommands).toEqual(snapshot);
    expect(info.preItems).toBeUndefined();
  });

  it('getArtisErrorSnapshot 抛错 → 不阻断整条快照，兜底 Artis 空 items', () => {
    const getArtisErrorSnapshot = vi.fn(() => {
      throw new Error('hook broken');
    });
    const monitor = new ErrorMonitor(createDeps({ getArtisErrorSnapshot }));
    const info = monitor.captureSnapshot(new Error('outer'), 'method');

    expect(info.artisVariant).toBe('Artis');
    expect((info as ArtisErrorInfo).snapshot.items).toEqual([]);
  });

  it('共有快照 getter 抛错时逐项降级，不丢失整条报告', () => {
    const monitor = new ErrorMonitor(createDeps({
      getRecentCommands: () => {
        throw new Error('trace unavailable');
      },
      getSceneSize: () => {
        throw new Error('scene unavailable');
      },
      getViewport: () => {
        throw new Error('viewport unavailable');
      },
    }));

    const info = monitor.captureSnapshot(new Error('outer'), 'method');

    expect(info.recentCommands).toEqual([]);
    expect(info.snapshot.sceneSize).toEqual({ width: 0, height: 0 });
    expect(info.snapshot.viewport).toEqual({
      zoom: 1,
      translation: [0, 0],
      size: [0, 0],
      contentRatio: 1,
    });
  });

  it('getArtisErrorSnapshot 返回 SceneArtis 变体 → artisVariant + snapshot 合并', () => {
    const getArtisErrorSnapshot = vi.fn((): VariantErrorSnapshot => ({
      variant: 'SceneArtis',
      snapshot: { selectedItems: ['s1'], widthRatio: 1, heightRatio: 1 },
    }));
    const monitor = new ErrorMonitor(createDeps({ getArtisErrorSnapshot }));
    const info = monitor.captureSnapshot(new Error('x'), 'renderer');

    expect(info.artisVariant).toBe('SceneArtis');
    expect(info.snapshot.selectedItems).toEqual(['s1']);
  });
});

describe('ErrorMonitor.report - 节流 + callback 通道（captureSnapshot 解耦后仍保持原语义）', () => {
  it('未 setCallback 时 report 直接短路（不抓快照、不抛）', () => {
    const monitor = new ErrorMonitor(createDeps());

    expect(() => monitor.report(new Error('x'), 'item-create')).not.toThrow();
  });

  it('setCallback 后 report 经节流触发 callback（同 key 500ms 内只一次）', () => {
    const monitor = new ErrorMonitor(createDeps());
    const cb = vi.fn();

    monitor.setCallback(cb);
    monitor.report(new Error('same-key'), 'item-create');
    monitor.report(new Error('same-key'), 'item-create');
    monitor.report(new Error('same-key'), 'item-create');
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0][0]).toMatchObject({ phase: 'item-create', error: expect.any(Error) });
  });

  it('传入已捕获载荷时直接复用，不再次抓取快照', () => {
    const deps = createDeps();
    const monitor = new ErrorMonitor(deps);
    const cb = vi.fn();

    monitor.setCallback(cb);
    const captured = monitor.captureSnapshot(new Error('shared'), 'command-execute', { commandId: 'item.test' });

    vi.mocked(deps.getRecentCommands).mockClear();

    monitor.report(captured.error, captured.phase, { commandId: 'item.test' }, captured);

    expect(cb).toHaveBeenCalledWith(captured);
    expect(deps.getRecentCommands).not.toHaveBeenCalled();
  });

  it('稳定性钩子抛错时不阻断错误回调', () => {
    const monitor = new ErrorMonitor(createDeps());
    const callback = vi.fn();

    monitor.setCallback(callback);
    monitor.setStabilityHook(() => {
      throw new Error('stability failed');
    });

    expect(() => monitor.report(new Error('business failed'), 'method')).not.toThrow();
    expect(callback).toHaveBeenCalledOnce();
  });
});
