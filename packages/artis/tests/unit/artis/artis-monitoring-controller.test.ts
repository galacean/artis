import { describe, expect, test, vi } from 'vitest';

import { ArtisMonitoringController } from '../../../src/artis/artis-monitoring-controller';

describe('ArtisMonitoringController', () => {
  test('enables already-installed monitors and reconnects stability error hooks', () => {
    const errorEnable = vi.fn();
    const attachError = vi.fn();
    const stabilityEnable = vi.fn();
    const perfEnable = vi.fn();
    const setPerfMonitor = vi.fn();
    const errorFacade = { enable: errorEnable, monitor: {} };
    const stabilityFacade = { enable: stabilityEnable, attachError };
    const perfFacade = { enable: perfEnable, monitor: { report: vi.fn() } };
    const host = {
      resources: { errorFacade, stabilityFacade, perfFacade },
      instance: { item: { setPerfMonitor } },
      captureErrorSnapshot: vi.fn(),
    } as never;
    const controller = new ArtisMonitoringController(host);
    const errorCallback = vi.fn();
    const stabilityCallback = vi.fn();
    const perfCallback = vi.fn();

    controller.enableErrorMonitor(errorCallback);
    controller.enableStabilityMonitor(stabilityCallback);
    controller.enablePerfMonitor(perfCallback);

    expect(errorEnable).toHaveBeenCalledWith(errorCallback);
    expect(stabilityEnable).toHaveBeenCalledWith(stabilityCallback);
    expect(attachError).toHaveBeenCalled();
    expect(perfEnable).toHaveBeenCalledWith(perfCallback);
    expect(setPerfMonitor).toHaveBeenCalledWith(perfFacade.monitor);
  });

  test('installs performance monitoring only when enabled by options', () => {
    const install = vi.fn();
    const host = {
      resources: { perfFacade: { install } },
      instance: {},
      captureErrorSnapshot: vi.fn(),
    } as never;
    const controller = new ArtisMonitoringController(host);

    controller.installPerfFacade({ perf: false });
    expect(install).not.toHaveBeenCalled();
    controller.installPerfFacade({ perf: true });
    expect(install).toHaveBeenCalledTimes(1);
  });

  /** Assemble the complete assembly of stability/FPS: Real StabilityFacade + Fake Diagnostic Service with Render Event. */
  test('enableStabilityMonitor 将 FPS/报文选项交给诊断服务并转发 context 信号', () => {
    const enableAutoCollection = vi.fn();
    const reportContextLost = vi.fn();
    const reportContextRestored = vi.fn();
    const rendererListeners: Record<string, () => void> = {};
    const host = {
      resources: {
        statsReportService: {
          enableAutoCollection,
          disableAutoCollection: vi.fn(),
          reportContextLost,
          reportContextRestored,
        },
      },
      instance: {
        disposed: false,
        renderer: {
          playerAdapter: {
            on: vi.fn((event: string, cb: () => void) => {
              rendererListeners[event] = cb;

              return () => undefined;
            }),
          },
        },
      },
      captureErrorSnapshot: vi.fn(),
    } as never;
    const controller = new ArtisMonitoringController(host);
    const onStatsReport = vi.fn();
    const healthCallback = vi.fn();

    controller.enableStabilityMonitor(healthCallback, {
      fpsThreshold: 24,
      lowFpsDurationMs: 2_000,
      onStatsReport,
    });

    // The rate configuration and message callback are delegated to the diagnostic service, while the health check callback is left for the facade.
    expect(enableAutoCollection).toHaveBeenCalledTimes(1);
    const config = enableAutoCollection.mock.calls[0][0];

    expect(config.fpsThreshold).toBe(24);
    expect(config.lowFpsDurationMs).toBe(2_000);
    expect(config.onStatsReport).toBe(onStatsReport);
    expect(config.onFpsDrop).toBeTypeOf('function');
    expect(config.onFpsRecovered).toBeTypeOf('function');

    // Merge the FPS hook into the health FPS_DROP signal.
    config.onFpsDrop({ fps: 18, threshold: 24, belowThresholdDurationMs: 3_200 });
    const dropped = healthCallback.mock.lastCall?.[0];

    expect(dropped.signals).toContain('fps-drop');
    config.onFpsRecovered();
    expect(healthCallback.mock.lastCall?.[0].signals).toEqual([]);

    // The context signal is subscribed to once by the health face, and then forwarded to trigger the Context Lost message.
    rendererListeners.contextLost();
    expect(reportContextLost).toHaveBeenCalledTimes(1);
    expect(healthCallback.mock.lastCall?.[0].signals).toContain('context-lost');
    rendererListeners.contextRestored();
    expect(reportContextRestored).toHaveBeenCalledTimes(1);
  });

  test('显式传入不含 onStatsReport 的 options 时关闭已开启的自动采集', () => {
    const enableAutoCollection = vi.fn();
    const disableAutoCollection = vi.fn();
    const host = {
      resources: {
        statsReportService: {
          enableAutoCollection,
          disableAutoCollection,
        },
      },
      instance: {
        disposed: false,
        renderer: { playerAdapter: { on: vi.fn(() => () => undefined) } },
      },
      captureErrorSnapshot: vi.fn(),
    } as never;
    const controller = new ArtisMonitoringController(host);

    controller.enableStabilityMonitor(vi.fn());
    expect(enableAutoCollection).not.toHaveBeenCalled();
    expect(disableAutoCollection).not.toHaveBeenCalled();

    controller.enableStabilityMonitor(vi.fn(), {});
    expect(disableAutoCollection).toHaveBeenCalledTimes(1);
  });

  test('enableErrorMonitor 未装配轨迹时使用空命令投影，不阻断错误监控', () => {
    const host = {
      resources: {},
      instance: {
        history: { setErrorMonitor: vi.fn() },
        command: { setErrorMonitor: vi.fn() },
        view: { size: { x: 800, y: 600 }, zoom: 1, translation: { x: 0, y: 0 }, contentRatio: 1 },
        container: { offsetWidth: 800, offsetHeight: 600 },
        renderer: { playerAdapter: { player: undefined } },
        editor2D: { setErrorMonitor: vi.fn() },
        target: {},
      },
      captureErrorSnapshot: vi.fn(),
    } as never;
    const controller = new ArtisMonitoringController(host);

    expect(() => controller.enableErrorMonitor(vi.fn())).not.toThrow();

    const facade = (host as unknown as {
      resources: { errorFacade: { enable: (cb: unknown) => void } };
    }).resources.errorFacade;

    expect(facade).toBeTruthy();
    expect(() => facade.enable(vi.fn())).not.toThrow();
  });
});
