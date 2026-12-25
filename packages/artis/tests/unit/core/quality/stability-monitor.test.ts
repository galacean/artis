import { it, vi, expect, describe, afterEach } from 'vitest';
import { StabilityMonitor } from '../../../../src/core/quality/stability-monitor/stability-monitor';
import { StabilityMonitorFacade } from '../../../../src/core/quality/stability-monitor/stability-monitor-facade';
import { StabilitySignal } from '../../../../src/core/quality/stability-monitor/types';

afterEach(() => {
  vi.useRealTimers();
});

describe('StabilityMonitor sliding window', () => {
  it('达到聚集与错误率阈值后降级，并在窗口过期时自动恢复', () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    let onError: ((info: { errorKey: string; timestamp: number; phase: string }) => void) | undefined;
    const callback = vi.fn();
    const monitor = new StabilityMonitor({
      now: () => Date.now(),
      onError: cb => {
        onError = cb;

        return vi.fn();
      },
    });

    monitor.setCallback(callback);

    for (let index = 0; index < 3; index++) {
      onError?.({ errorKey: 'same', timestamp: Date.now(), phase: 'method' });
    }
    expect(callback.mock.lastCall?.[0]).toMatchObject({
      score: 0.7,
      signals: [StabilitySignal.ERROR_CLUSTER],
    });

    for (let index = 0; index < 7; index++) {
      onError?.({ errorKey: `other-${index}`, timestamp: Date.now(), phase: 'method' });
    }
    expect(callback.mock.lastCall?.[0]).toMatchObject({
      score: 0.4,
      signals: [StabilitySignal.ERROR_RATE, StabilitySignal.ERROR_CLUSTER],
    });

    vi.advanceTimersByTime(60_000);
    expect(callback.mock.lastCall?.[0]).toMatchObject({ score: 1, signals: [], reasons: [] });
    monitor.dispose();
  });

  it('上下文丢失期间保留错误信号且不重复累积原因，恢复后只移除上下文信号', () => {
    let onError: ((info: { errorKey: string; timestamp: number; phase: string }) => void) | undefined;
    const callback = vi.fn();
    const monitor = new StabilityMonitor({
      now: () => 100,
      onError: cb => {
        onError = cb;

        return vi.fn();
      },
    });

    monitor.setCallback(callback);
    for (let index = 0; index < 3; index++) {
      onError?.({ errorKey: 'same', timestamp: 100, phase: 'method' });
    }

    monitor.reportContextLost();
    onError?.({ errorKey: 'same', timestamp: 100, phase: 'method' });
    const lostState = callback.mock.lastCall?.[0];

    expect(lostState.signals).toEqual([StabilitySignal.CONTEXT_LOST, StabilitySignal.ERROR_CLUSTER]);
    expect(lostState.reasons.filter((reason: string) => reason.includes('上下文丢失'))).toHaveLength(1);

    monitor.reportContextRestored();
    expect(callback.mock.lastCall?.[0].signals).toEqual([StabilitySignal.ERROR_CLUSTER]);
    monitor.dispose();
  });

  it('回调与取消订阅异常都不会逃逸，dispose 保持幂等', () => {
    let onError: ((info: { errorKey: string; timestamp: number; phase: string }) => void) | undefined;
    const unsubscribe = vi.fn(() => {
      throw new Error('unsubscribe failed');
    });
    const monitor = new StabilityMonitor({
      now: () => 0,
      onError: cb => {
        onError = cb;

        return unsubscribe;
      },
    });

    monitor.setCallback(() => {
      throw new Error('callback failed');
    });

    expect(() => onError?.({ errorKey: 'same', timestamp: 0, phase: 'method' })).not.toThrow();
    expect(() => monitor.reportContextLost()).not.toThrow();
    expect(() => monitor.dispose()).not.toThrow();
    expect(() => monitor.dispose()).not.toThrow();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });
});

describe('StabilityMonitorFacade cleanup', () => {
  it('一个上下文解绑失败时仍执行其余解绑并可再次启用', () => {
    const secondOff = vi.fn();
    const firstOff = vi.fn(() => {
      throw new Error('first off failed');
    });
    const on = vi.fn()
      .mockReturnValueOnce(firstOff)
      .mockReturnValueOnce(secondOff)
      .mockReturnValue(() => undefined);
    const facade = new StabilityMonitorFacade({
      renderer: { playerAdapter: { on } },
      getErrorMonitor: () => undefined,
    });

    facade.enable(vi.fn());
    expect(() => facade.dispose()).not.toThrow();
    expect(firstOff).toHaveBeenCalledOnce();
    expect(secondOff).toHaveBeenCalledOnce();
    expect(() => facade.enable(vi.fn())).not.toThrow();
  });
});

describe('StabilityMonitor FPS_DROP 信号', () => {
  it('fps-drop 触发时并入信号与健康度扣减，恢复后移除', () => {
    const callback = vi.fn();
    const monitor = new StabilityMonitor({ now: () => 100 });

    monitor.setCallback(callback);
    monitor.reportFpsDrop({ fps: 22, threshold: 30, belowThresholdDurationMs: 3200 });
    const dropped = callback.mock.lastCall?.[0];

    expect(dropped.score).toBe(0.7);
    expect(dropped.signals).toEqual([StabilitySignal.FPS_DROP]);
    expect(dropped.reasons[0]).toContain('22');

    monitor.reportFpsRecovered();
    const recovered = callback.mock.lastCall?.[0];

    expect(recovered.score).toBe(1);
    expect(recovered.signals).toEqual([]);
    // Do not trigger the `fps-drop` event again when the `fps-drop` event has not been triggered.
    const calls = callback.mock.calls.length;

    monitor.reportFpsRecovered();
    expect(callback.mock.calls.length).toBe(calls);
    monitor.dispose();
  });
});

describe('StabilityMonitorFacade context 信号', () => {
  /** Assemble a facade that collects events and records signals. */
  function createContextHarness () {
    const listeners: Record<string, () => void> = {};
    const signals: string[] = [];
    const on = vi.fn((event: string, cb: () => void) => {
      listeners[event] = cb;

      return () => undefined;
    });
    const facade = new StabilityMonitorFacade({
      renderer: { playerAdapter: { on } },
      getErrorMonitor: () => undefined,
      onContextSignal: signal => signals.push(signal),
    });

    return { facade, listeners, signals };
  }

  it('contextLost/contextRestored 更新健康度并向组合根转发信号', () => {
    const harness = createContextHarness();
    const callback = vi.fn();

    harness.facade.enable(callback);
    harness.listeners.contextLost();
    const lostState = callback.mock.lastCall?.[0];

    expect(lostState.signals).toEqual([StabilitySignal.CONTEXT_LOST]);
    expect(lostState.recommendedAction).toBe('recreate');

    harness.listeners.contextRestored();
    expect(callback.mock.lastCall?.[0].signals).toEqual([]);
    // The composition root forwards onContextSignal to diagnostic snapshot consumers; the facade no longer holds diagnostic services.
    expect(harness.signals).toEqual(['contextLost', 'contextRestored']);
    harness.facade.dispose();
  });

  it('重复 enable 仅更新回调，不重复订阅 context 事件', () => {
    const harness = createContextHarness();
    const first = vi.fn();
    const second = vi.fn();

    harness.facade.enable(first);
    harness.facade.enable(second);

    // The event is triggered only once per subscription group; the health callback is exclusive to the second `enable` callback.
    harness.listeners.contextLost();
    expect(second.mock.lastCall?.[0].signals).toEqual([StabilitySignal.CONTEXT_LOST]);
    expect(first).not.toHaveBeenCalled();
    harness.facade.dispose();
  });

  it('FPS 信号经公共 reportFpsDrop/reportFpsRecovered 入口进入健康度', () => {
    const harness = createContextHarness();
    const callback = vi.fn();

    harness.facade.enable(callback);
    harness.facade.reportFpsDrop({ fps: 18, threshold: 30, belowThresholdDurationMs: 3_200 });
    expect(callback.mock.lastCall?.[0].signals).toEqual([StabilitySignal.FPS_DROP]);

    harness.facade.reportFpsRecovered();
    expect(callback.mock.lastCall?.[0].signals).toEqual([]);
    harness.facade.dispose();
  });

  it('未启用时 FPS 与 context 入口为空操作', () => {
    const harness = createContextHarness();

    expect(() => harness.facade.reportFpsDrop({ fps: 18, threshold: 30, belowThresholdDurationMs: 3_200 })).not.toThrow();
    expect(() => harness.facade.reportFpsRecovered()).not.toThrow();
    expect(() => harness.facade.reportContextLost()).not.toThrow();
    expect(() => harness.facade.reportContextRestored()).not.toThrow();
    harness.facade.dispose();
  });
});
