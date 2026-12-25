import { describe, expect, it, vi } from 'vitest';
import type { CommandLifecycleEvent } from '../../../../src/core/command';
import {
  CommandTraceBuffer,
  DEFAULT_FPS_COOLDOWN_MS,
  DEFAULT_FPS_THRESHOLD,
  DEFAULT_LOW_FPS_DURATION_MS,
  FpsMonitor,
  StatsReportService,
} from '../../../../src/features/diagnostics';
import type { StatsFrameSample, StatsProvider } from '../../../../src/features/diagnostics';
import { StatsReportReason } from '../../../../src/core/quality/stats-report';
import type { CommandTraceEntry, CanvasSnapshot } from '../../../../src/core/quality/stats-report';

/**
 * A manual feed provider for samples and accessibility control.
 * @param reason Reason written to unavailableReason after markUnavailable
 * @returns Support for push, markUnavailable, downgrade, and dispose counting in a fake provider.
 */
function createFakeProvider (reason = 'fake-unavailable'): StatsProvider & {
  push (sample: StatsFrameSample): void;
  markUnavailable (): void;
  disposals: number;
} {
  const listeners = new Set<(sample: StatsFrameSample) => void>();
  let latest: StatsFrameSample | undefined;
  let available = true;
  let unavailableReason: string | undefined;
  let disposals = 0;
  const provider: StatsProvider & {
    push (sample: StatsFrameSample): void;
    markUnavailable (): void;
    disposals: number;
  } = {
    get available () {
      return available;
    },
    get unavailableReason () {
      return available ? undefined : unavailableReason;
    },
    async init () { /* The provider is synchronous. */ },
    onSample (listener) {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    getSample () {
      return latest;
    },
    dispose () {
      disposals += 1;
    },
    push (sample: StatsFrameSample) {
      latest = sample;
      for (const listener of listeners) {
        listener(sample);
      }
    },
    markUnavailable () {
      available = false;
      unavailableReason = reason;
    },
    get disposals () {
      return disposals;
    },
  };

  return provider;
}

/**
 * Build a fake CommandService implementing only trace-observation ports.
 * @returns Event source that can be fed, switch states, and count listeners.
 */
function createFakeCommandService () {
  const buffer = new CommandTraceBuffer();
  const listeners = new Set<(event: CommandLifecycleEvent) => void>();
  const source = {
    onCommandLifecycle: vi.fn((listener: (event: CommandLifecycleEvent) => void) => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    }),
    isInInteraction: false,
    /** Feed a record into the trajectory that has already connected via lifecycle events. */
    emitCommand (entry: Pick<CommandTraceEntry, 'commandId' | 'phase' | 'args' | 'replayable'>) {
      const event: CommandLifecycleEvent = {
        runId: listeners.size + 1,
        phase: entry.phase,
        command: {
          id: `cmd-${Math.random()}`,
          commandId: entry.commandId,
          execute: vi.fn(),
          undo: vi.fn(),
          redo: vi.fn(),
          replay: { args: entry.args, replayable: entry.replayable },
        },
        mutations: [],
        completion: Promise.resolve({ mutations: [], deferredMutations: [] }),
      };

      for (const listener of listeners) {
        listener(event);
      }
    },
  };

  buffer.attach(source);

  return { source, buffer, emitCommand: source.emitCommand, listenerCount: () => listeners.size };
}

/** Manually capture a fixed canvas snapshot of the path; handle failure by implementing fallback. */
const ZERO_CANVAS: CanvasSnapshot = {
  cssWidth: 0, cssHeight: 0, drawingBufferWidth: 0, drawingBufferHeight: 0,
  pixelRatio: 0, contextType: 'unknown',
};

describe('FpsMonitor', () => {
  it('连续低于阈值达 3 秒触发一次 fps-drop，字段来自 stats 原始值', () => {
    const clock = { now: 0 };
    const onFpsDrop = vi.fn();
    const monitor = new FpsMonitor({ now: () => clock.now, isSuspended: () => false, onFpsDrop, onFpsRecovered: vi.fn() });

    expect(monitor.threshold).toBe(DEFAULT_FPS_THRESHOLD);
    for (let second = 0; second < 3; second++) {
      clock.now = second * 1000;
      monitor.handleSample({ fps: 20, jsHeapUsedMb: 1, counts: {} }, clock.now);
    }
    // The last frame within 3 seconds (t=2000) is not less than 3000ms.
    expect(onFpsDrop).not.toHaveBeenCalled();
    clock.now = 3000;
    monitor.handleSample({ fps: 20, jsHeapUsedMb: 1, counts: {} }, clock.now);
    expect(onFpsDrop).toHaveBeenCalledTimes(1);
    expect(onFpsDrop).toHaveBeenCalledWith({
      fps: 20,
      threshold: DEFAULT_FPS_THRESHOLD,
      belowThresholdDurationMs: DEFAULT_LOW_FPS_DURATION_MS,
    });
    // Report the status to avoid duplicate reporting.
    clock.now = 4000;
    monitor.handleSample({ fps: 20, jsHeapUsedMb: 1, counts: {} }, clock.now);
    expect(onFpsDrop).toHaveBeenCalledTimes(1);
    monitor.dispose();
  });

  it('恢复达标持续 1 秒后回到 normal 并通知恢复；冷却期内再次掉帧不重复上报', () => {
    const clock = { now: 0 };
    const onFpsDrop = vi.fn();
    const onFpsRecovered = vi.fn();
    const monitor = new FpsMonitor({ now: () => clock.now, isSuspended: () => false, onFpsDrop, onFpsRecovered });
    const low = { fps: 10, jsHeapUsedMb: 0, counts: {} };
    const ok = { fps: 60, jsHeapUsedMb: 0, counts: {} };

    for (let second = 0; second < 3; second++) {
      clock.now = second * 1_000;
      monitor.handleSample(low, clock.now);
    }
    clock.now = 3_000;
    monitor.handleSample(low, clock.now);
    expect(onFpsDrop).toHaveBeenCalledTimes(1);
    // Do not return to normal after less than 1 second of recovery.
    clock.now = 3500;
    monitor.handleSample(ok, clock.now);
    expect(onFpsRecovered).not.toHaveBeenCalled();
    clock.now = 5000;
    monitor.handleSample(ok, clock.now);
    expect(onFpsRecovered).toHaveBeenCalledTimes(1);
    // Do not report again during the cooldown period if the buffer is full within 3 seconds.
    for (let offset = 0; offset < 5; offset++) {
      clock.now = 5001 + offset * 800;
      monitor.handleSample(low, clock.now);
    }
    expect(onFpsDrop).toHaveBeenCalledTimes(1);
    // After the cooling period (3000 + 60 seconds from the last report), allow another report.
    clock.now = 3000 + DEFAULT_FPS_COOLDOWN_MS;
    for (let offset = 0; offset < 4; offset++) {
      clock.now += offset * 1000;
      monitor.handleSample(low, clock.now);
    }
    expect(onFpsDrop).toHaveBeenCalledTimes(2);
    monitor.dispose();
  });

  it('豁免条件命中或采样无效时重置计时且不触发', () => {
    let suspended = true;
    const onFpsDrop = vi.fn();
    const monitor = new FpsMonitor({ now: () => 0, isSuspended: () => suspended, onFpsDrop, onFpsRecovered: vi.fn() });
    const low = { fps: 10, jsHeapUsedMb: 0, counts: {} };

    for (let second = 0; second <= 5; second++) {
      monitor.handleSample(low, second * 1000);
    }
    expect(onFpsDrop).not.toHaveBeenCalled();
    // Invalid FPS will also reset.
    suspended = false;
    monitor.handleSample({ fps: Number.NaN, jsHeapUsedMb: 0, counts: {} }, 6000);
    monitor.handleSample({ fps: 10, jsHeapUsedMb: 0, counts: {} }, 7000);
    expect(onFpsDrop).not.toHaveBeenCalled();
    monitor.dispose();
  });

  it('暂停期间没有采样，恢复后的低 FPS 不沿用暂停前计时', () => {
    let suspended = false;
    const onFpsDrop = vi.fn();
    const monitor = new FpsMonitor({ now: () => 0, isSuspended: () => suspended, onFpsDrop, onFpsRecovered: vi.fn() });
    const low = { fps: 10, jsHeapUsedMb: 0, counts: {} };

    monitor.handleSample(low, 0);
    suspended = true;
    suspended = false;
    monitor.resetTimers();
    monitor.handleSample(low, 3000);
    expect(onFpsDrop).not.toHaveBeenCalled();
    monitor.handleSample(low, 6000);
    expect(onFpsDrop).toHaveBeenCalledTimes(1);
    monitor.dispose();
  });

  it('间掉帧后重新计时，不把不连续的低帧累计成 3 秒', () => {
    const clock = { now: 0 };
    const onFpsDrop = vi.fn();
    const monitor = new FpsMonitor({ now: () => clock.now, isSuspended: () => false, onFpsDrop, onFpsRecovered: vi.fn() });
    const low = { fps: 10, jsHeapUsedMb: 0, counts: {} };
    const ok = { fps: 60, jsHeapUsedMb: 0, counts: {} };

    clock.now = 0;
    monitor.handleSample(low, 0);
    clock.now = 2000;
    monitor.handleSample(ok, 2000);
    // Low FPS should be reset; less than 3 seconds without a high FPS trigger.
    clock.now = 3000;
    monitor.handleSample(low, 3000);
    monitor.handleSample(low, 4500);
    expect(onFpsDrop).not.toHaveBeenCalled();
    monitor.dispose();
  });
});

describe('StatsReportService 报文采集', () => {
  /**
   * Assemble a complete service test assembly that uses a fake provider and diagnostic trajectory.
   * @param options When providerUnavailable is true, markUnavailable is preset to a degraded state.
   * @returns service, fake provider, source of trace, clock, and message buffer
   */
  function createHarness (options: { providerUnavailable?: boolean } = {}) {
    const provider = createFakeProvider('provider-missing');
    const trace = createFakeCommandService();
    const clock = { now: 1_000 };
    const canvas = {
      cssWidth: 800, cssHeight: 600,
      drawingBufferWidth: 1600, drawingBufferHeight: 1200,
      pixelRatio: 2, contextType: 'webgl2' as const,
    };
    const elements = { items: [{ id: 'item-1' }], selectedIds: ['item-1'] };
    const reports: unknown[] = [];
    let reportSeq = 0;
    const service = new StatsReportService({
      now: () => clock.now,
      createReportId: () => `report-${++reportSeq}`,
      isReady: () => true,
      isSuspended: () => false,
      createStatsProvider: () => {
        if (options.providerUnavailable) {
          provider.markUnavailable();
        }

        return provider;
      },
      commandTrace: trace.buffer,
      getCanvasSnapshot: () => canvas,
      captureElements: () => elements,
    });

    service.enableAutoCollection({
      onStatsReport: report => reports.push(report),
      onFpsDrop: vi.fn(),
      onFpsRecovered: vi.fn(),
    });
    service.tryStart();

    return { service, provider, trace, clock, canvas, elements, reports };
  }

  /**
   * Wait for the provider's init microtask chain to complete before the service connects to the sample.
   * @returns Two-frame micro-task settlement complete
   */
  async function flushProviderStart () {
    await Promise.resolve();
    await Promise.resolve();
  }

  it('启用监控之前执行的命令仍进入轨迹与报文', async () => {
    const provider = createFakeProvider();
    const trace = createFakeCommandService();

    trace.emitCommand({ commandId: 'item.before-enable', phase: 'execute', args: { value: 1 }, replayable: true });

    const service = new StatsReportService({
      now: () => 0,
      createReportId: () => 'late-report',
      isReady: () => true,
      isSuspended: () => false,
      createStatsProvider: () => provider,
      commandTrace: trace.buffer,
      getCanvasSnapshot: () => ZERO_CANVAS,
      captureElements: () => ({ items: [], selectedIds: [] }),
    });
    const report = await service.collectStatsReport();

    expect((report.commands as unknown as { commandId: string }[]).map(entry => entry.commandId))
      .toEqual(['item.before-enable']);
    service.dispose();
  });

  it('stats FPS 值透传进 fps-drop 报文，Artis 不二次计算', async () => {
    const harness = createHarness();

    await flushProviderStart();
    harness.clock.now = 1_000;
    harness.trace.emitCommand({ commandId: 'item.move', phase: 'execute', args: { value: 1 }, replayable: true });
    for (let second = 0; second <= 3; second++) {
      harness.clock.now = 1_000 + second * 1_000;
      harness.provider.push({ fps: 22, jsHeapUsedMb: 128, counts: { drawCall: 3, textures: 5 } });
    }
    await flushProviderStart();

    expect(harness.reports).toHaveLength(1);
    const report = harness.reports[0] as Record<string, Record<string, unknown>>;

    expect(report.meta?.reason).toBe(StatsReportReason.FPS_DROP);
    // vitest does not follow the Rollup injection chain, reverting to the version `unknown` as per design.
    // The true version is ensured by the __VERSION__ injected by the product publisher (scripts/rollup-config-helper.js).
    expect(report.meta?.artisVersion).toBe('unknown');
    expect(report.fps).toMatchObject({ value: 22, threshold: DEFAULT_FPS_THRESHOLD, belowThresholdDurationMs: DEFAULT_LOW_FPS_DURATION_MS });
    expect(report.gpu).toMatchObject({ available: true, jsHeapUsedMb: 128 });
    expect((report.gpu as unknown as { available: true; counts: { drawCall?: number } }).counts.drawCall).toBe(3);
    expect(report.canvas).toEqual(harness.canvas);
    expect(report.elements).toEqual(harness.elements);
    expect((report.commands as unknown as { commandId: string }[]).map(entry => entry.commandId)).toEqual(['item.move']);
    harness.service.dispose();
  });

  it('手动 collect 与自动路径产物结构一致，且不触发自动报文', async () => {
    const harness = createHarness();

    await flushProviderStart();
    harness.provider.push({ fps: 55, jsHeapUsedMb: 64, counts: { drawCall: 1 } });
    harness.trace.emitCommand({
      commandId: 'item.import',
      phase: 'execute',
      args: {
        resourceUrl: 'https://example.com/image.png',
        safeLabel: 'scene-item',
        nested: { preview: 'data:image/png;base64,AAAA', value: 1 },
      },
      replayable: true,
    });
    Object.assign(harness.elements.items[0], {
      image: 'https://example.com/image.png',
      safeLabel: 'scene-item',
    });
    harness.clock.now = 2_000;
    const manual = await harness.service.collectStatsReport();

    expect(manual.meta.reason).toBe(StatsReportReason.MANUAL);
    expect(manual.meta.artisVersion).toBe('unknown');
    expect(manual.fps).toEqual({ value: 55 });
    expect(manual.elements.items[0]).toEqual({ id: 'item-1', safeLabel: 'scene-item' });
    expect(manual.commands[0]).toMatchObject({
      commandId: 'item.import',
      args: { safeLabel: 'scene-item', nested: { value: 1 } },
      replayable: false,
    });
    expect(manual.commands[0].args).not.toHaveProperty('resourceUrl');
    expect((manual.commands[0].args.nested as Record<string, unknown>)).not.toHaveProperty('preview');
    expect(manual.interaction).toMatchObject({ active: false });
    // Do not trigger the automatic callback when manually collecting data.
    expect(harness.reports).toHaveLength(0);
    // The message is a pure JSON data: no wall clock time field and runtime object.
    expect(JSON.parse(JSON.stringify(manual))).toEqual(manual);
    harness.service.dispose();
  });

  it('未开启自动采集时，手动 collect 仍会惰性启动 provider', async () => {
    const provider = createFakeProvider();
    const trace = createFakeCommandService();
    let createCount = 0;
    const service = new StatsReportService({
      now: () => 0,
      createReportId: () => 'manual-report',
      isReady: () => true,
      isSuspended: () => false,
      createStatsProvider: () => {
        createCount++;

        return provider;
      },
      commandTrace: trace.buffer,
      getCanvasSnapshot: () => ZERO_CANVAS,
      captureElements: () => ({ items: [], selectedIds: [] }),
    });

    provider.push({ fps: 48, jsHeapUsedMb: 0, counts: { drawCall: 2 } });
    const report = await service.collectStatsReport();

    expect(createCount).toBe(1);
    expect(report.fps).toEqual({ value: 48 });
    expect(report.gpu.available).toBe(true);
    service.dispose();
  });

  it('provider 初始化完成但不可用时释放适配层，后续触发可成功重建', async () => {
    const firstProvider = createFakeProvider('global-not-ready');
    const secondProvider = createFakeProvider();
    const trace = createFakeCommandService();
    const reports: unknown[] = [];
    const clock = { now: 1_000 };
    let statsGlobalReady = false;
    const service = new StatsReportService({
      now: () => clock.now,
      createReportId: () => `report-${reports.length}`,
      isReady: () => true,
      isSuspended: () => false,
      createStatsProvider: () => {
        // The global `ge.statsPlugin` is not available during the first simulation of UMD host; it is re-usable after the provider is available.
        if (statsGlobalReady) {
          return secondProvider;
        }
        firstProvider.markUnavailable();

        return firstProvider;
      },
      commandTrace: trace.buffer,
      getCanvasSnapshot: () => ZERO_CANVAS,
      captureElements: () => ({ items: [], selectedIds: [] }),
    });

    service.enableAutoCollection({ onStatsReport: report => reports.push(report) });
    service.tryStart();
    await flushProviderStart();

    // Dispose of unavailable adapters; started must not block rebuilding later in this session.
    expect(firstProvider.disposals).toBe(1);

    statsGlobalReady = true;
    service.tryStart();
    await flushProviderStart();

    // The provider is now properly driving the FPS state machine and producing automatic messages.
    for (let second = 0; second <= 3; second++) {
      clock.now = 1_000 + second * 1_000;
      secondProvider.push({ fps: 20, jsHeapUsedMb: 0, counts: {} });
    }
    await flushProviderStart();
    expect(reports).toHaveLength(1);
    service.dispose();
  });

  it('disableAutoCollection 停止自动报文，重新开启后按新回调恢复采集', async () => {
    const harness = createHarness();

    await flushProviderStart();
    for (let second = 0; second <= 3; second++) {
      harness.clock.now = 1_000 + second * 1_000;
      harness.provider.push({ fps: 20, jsHeapUsedMb: 0, counts: {} });
    }
    await flushProviderStart();
    expect(harness.reports).toHaveLength(1);

    harness.service.disableAutoCollection();
    // After disabling, the old callback receives no more automatic reports even if FPS keeps dropping.
    for (let second = 0; second <= 3; second++) {
      harness.clock.now = 10_000 + second * 1_000;
      harness.provider.push({ fps: 5, jsHeapUsedMb: 0, counts: {} });
    }
    await flushProviderStart();
    expect(harness.reports).toHaveLength(1);

    const revivedReports: unknown[] = [];

    // Re-enable the new callback; both the provider and the sample subscription are reused (with startProvider returning an idempotent result).
    // Do not create stats compositions for the same Player.
    harness.service.enableAutoCollection({ onStatsReport: report => revivedReports.push(report) });

    for (let second = 0; second <= 3; second++) {
      harness.clock.now = 20_000 + second * 1_000;
      harness.provider.push({ fps: 10, jsHeapUsedMb: 0, counts: {} });
    }
    await flushProviderStart();
    // The old callback receives no reports; the new callback receives the first fps-drop after reenabling.
    expect(harness.reports).toHaveLength(1);
    expect(revivedReports).toHaveLength(1);
    harness.service.dispose();
  });

  it('provider 失效但保留旧样本时，报文不继续标记为可用', async () => {
    const harness = createHarness();

    await flushProviderStart();
    harness.provider.push({ fps: 48, jsHeapUsedMb: 0, counts: { drawCall: 2 } });
    harness.provider.markUnavailable();
    const report = await harness.service.collectStatsReport();

    expect(report.fps).toBeUndefined();
    expect(report.gpu).toEqual({ available: false, unavailableReason: 'provider-missing' });
    harness.service.dispose();
  });

  it('Context Lost 只触发一次报文，GPU 标记不可用，恢复后可再次触发', async () => {
    const harness = createHarness();

    await flushProviderStart();
    harness.provider.push({ fps: 55, jsHeapUsedMb: 64, counts: {} });
    harness.service.reportContextLost();
    harness.service.reportContextLost();
    await flushProviderStart();

    expect(harness.reports).toHaveLength(1);
    const lost = harness.reports[0] as Record<string, Record<string, unknown>>;

    expect(lost.meta?.reason).toBe(StatsReportReason.WEBGL_CONTEXT_LOST);
    expect(lost.gpu).toEqual({ available: false, unavailableReason: 'webgl-context-lost' });
    // Retain the last valid FPS value from the stats during the loss period.
    expect(lost.fps).toEqual({ value: 55 });
    harness.service.reportContextRestored();
    harness.service.reportContextLost();
    await flushProviderStart();
    expect(harness.reports).toHaveLength(2);
    harness.service.dispose();
  });

  it('插件不可用时主流程可运行并返回没有 stats 数据的部分报文', async () => {
    const harness = createHarness({ providerUnavailable: true });

    await flushProviderStart();
    const manual = await harness.service.collectStatsReport();

    // The stats provider should be isolated from the collector: missing fields should not affect the rest of the structure.
    expect(manual.fps).toBeUndefined();
    expect(manual.gpu).toMatchObject({ available: false, unavailableReason: 'provider-missing' });
    // The system is not monitoring automatically: no automatic messages are generated.
    expect(harness.reports).toHaveLength(0);
    harness.service.dispose();
  });

  it('元素采集失败时返回明确的采集错误，不静默截断', async () => {
    const provider = createFakeProvider();
    const trace = createFakeCommandService();
    const service = new StatsReportService({
      now: () => 0,
      createReportId: () => 'report-x',
      isReady: () => true,
      isSuspended: () => false,
      createStatsProvider: () => provider,
      commandTrace: trace.buffer,
      getCanvasSnapshot: () => ZERO_CANVAS,
      captureElements: () => {
        throw new Error('serialize failed');
      },
    });

    await expect(service.collectStatsReport()).rejects.toThrow('stats report elements capture failed');
    service.dispose();
  });

  it('自动快照采集失败后重新武装，后续低帧窗口可以再次上报', async () => {
    const provider = createFakeProvider();
    const trace = createFakeCommandService();
    const reports: unknown[] = [];
    const clock = { now: 0 };
    let captureCount = 0;
    const service = new StatsReportService({
      now: () => clock.now,
      createReportId: () => `report-${reports.length}`,
      isReady: () => true,
      isSuspended: () => false,
      createStatsProvider: () => provider,
      commandTrace: trace.buffer,
      getCanvasSnapshot: () => ZERO_CANVAS,
      captureElements: () => {
        captureCount++;
        if (captureCount === 1) {
          throw new Error('first capture failed');
        }

        return { items: [], selectedIds: [] };
      },
    });

    service.enableAutoCollection({ onStatsReport: report => reports.push(report) });
    await flushProviderStart();
    for (const atMs of [0, 1_000, 2_000, 3_000]) {
      clock.now = atMs;
      provider.push({ fps: 10, jsHeapUsedMb: 0, counts: {} });
    }
    await flushProviderStart();
    expect(reports).toHaveLength(0);

    for (const atMs of [4_000, 5_000, 6_000, 7_000]) {
      clock.now = atMs;
      provider.push({ fps: 10, jsHeapUsedMb: 0, counts: {} });
    }
    await flushProviderStart();
    expect(reports).toHaveLength(1);
    service.dispose();
  });

  it('dispose 释放 provider；命令轨迹由实例持有，不随诊断服务释放清空', async () => {
    const harness = createHarness();

    await flushProviderStart();
    harness.trace.emitCommand({ commandId: 'item.keep', phase: 'execute', args: {}, replayable: true });
    harness.service.dispose();
    harness.service.dispose();
    // The provider releases the lock for non-atomic operations, ensuring that the same operation is not executed more than once.
    expect(harness.provider.disposals).toBe(1);
    // The instance lifecycle management for the trace follows: the entry remains valid even after the service is released, and the source subscription remains effective.
    expect(harness.trace.listenerCount()).toBe(1);
    expect((harness.trace.buffer.getRecentEntries()[0] as { commandId?: string }).commandId).toBe('item.keep');
    // Stop automatic callback dispatch after dispose.
    harness.service.reportContextLost();
    expect(harness.reports).toHaveLength(0);
    harness.trace.buffer.dispose();
  });
});
