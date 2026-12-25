import { it, vi, expect, describe } from 'vitest';
import { PerfMonitor } from '../../../../src/core/quality/perf-monitor/perf-monitor';
import { PerfMonitorFacade } from '../../../../src/core/quality/perf-monitor/perf-monitor-facade';
import { PerfPhase } from '../../../../src/core/quality/perf-monitor/types';

describe('PerfMonitor lifecycle', () => {
  it('标记只结算一次，并以 READY 度量作为总耗时', () => {
    let now = 10;
    const callback = vi.fn();
    const monitor = new PerfMonitor({ now: () => now });

    monitor.setCallback(callback);
    monitor.mark('ready');
    now = 35;

    expect(monitor.measure('ready', PerfPhase.READY)).toMatchObject({ duration: 25, startTime: 10 });
    expect(monitor.measure('ready', PerfPhase.READY)).toBeUndefined();
    monitor.report();

    expect(callback).toHaveBeenCalledWith(expect.objectContaining({ totalDuration: 25, timestamp: 35 }));
  });

  it('回调晚于采集器安装时仍保留未上报度量', () => {
    let now = 0;
    const callback = vi.fn();
    const monitor = new PerfMonitor({ now: () => now });

    monitor.mark('init');
    now = 5;
    monitor.measure('init', PerfPhase.INIT);
    monitor.report();
    monitor.setCallback(callback);
    monitor.report();

    expect(callback).toHaveBeenCalledOnce();
    expect(callback.mock.calls[0][0].metrics).toHaveLength(1);
  });

  it('上报前先排空当前批次，回调重入不会重复上报', () => {
    let now = 0;
    const monitor = new PerfMonitor({ now: () => now });
    const callback = vi.fn(() => monitor.report());

    monitor.setCallback(callback);
    monitor.mark('method');
    now = 1;
    monitor.measure('method', PerfPhase.METHOD);

    expect(() => monitor.report()).not.toThrow();
    expect(callback).toHaveBeenCalledOnce();
  });

  it('dispose 后旧实例保持失效，Facade 可创建独立新实例', () => {
    const monitor = new PerfMonitor({ now: () => 1 });

    monitor.dispose();
    monitor.mark('late');
    monitor.setCallback(vi.fn());
    expect(monitor.measure('late', PerfPhase.METHOD)).toBeUndefined();

    const facade = new PerfMonitorFacade();

    facade.install();
    const first = facade.monitor;

    facade.dispose();
    facade.enable(vi.fn());
    expect(facade.monitor).toBeDefined();
    expect(facade.monitor).not.toBe(first);
  });
});
