import { it, vi, expect, describe } from 'vitest';
import { ErrorMonitorFacade } from '../../../../src/core/quality/error-monitor/error-monitor-facade';
import type { ErrorMonitorContext } from '../../../../src/core/quality/error-monitor/error-monitor-facade';

/** Create an observable injection, rendering, and method wrapping error monitoring context. */
function createHarness () {
  const commandSetMonitor = vi.fn();
  const historySetMonitor = vi.fn();
  const editor2DSetMonitor = vi.fn();
  const renderOff = vi.fn();
  const playerOn = vi.fn(() => renderOff);
  const syncMethod = vi.fn(() => {
    throw new Error('sync failed');
  });
  const asyncMethod = vi.fn(async () => {
    throw new Error('async failed');
  });
  const target = {
    setBackground: syncMethod,
    setScreenShotEnabled: asyncMethod,
  };
  const context = {
    historyManager: {
      setErrorMonitor: historySetMonitor,
    },
    commandService: { setErrorMonitor: commandSetMonitor },
    commandTrace: { getRecentCommands: vi.fn(() => []) },
    viewService: {
      size: { x: 800, y: 600 },
      zoom: 1,
      translation: { x: 0, y: 0 },
      contentRatio: 1,
    },
    container: { offsetWidth: 800, offsetHeight: 600 },
    renderer: { playerAdapter: { player: { on: playerOn } } },
    editor2D: { setErrorMonitor: editor2DSetMonitor },
    target,
  } as unknown as ErrorMonitorContext;

  return {
    context,
    target,
    syncMethod,
    asyncMethod,
    commandSetMonitor,
    historySetMonitor,
    editor2DSetMonitor,
    playerOn,
    renderOff,
  };
}

describe('ErrorMonitorFacade lifecycle', () => {
  it('同步与异步方法异常都会上报，同时保持原始抛错行为', async () => {
    const harness = createHarness();
    const callback = vi.fn();
    const facade = new ErrorMonitorFacade(harness.context);

    facade.enable(callback);

    expect(() => harness.target.setBackground()).toThrow('sync failed');
    await expect(harness.target.setScreenShotEnabled()).rejects.toThrow('async failed');

    expect(callback).toHaveBeenCalledTimes(2);
    expect(callback.mock.calls.map(call => call[0].methodName)).toEqual([
      'setBackground',
      'setScreenShotEnabled',
    ]);
  });

  it('渲染监听只绑定一次，dispose 完整解绑注入并恢复原方法', () => {
    const harness = createHarness();
    const callback = vi.fn();
    const facade = new ErrorMonitorFacade(harness.context);

    facade.enable(callback);
    facade.tryBindRendererErrorListener();

    expect(harness.playerOn).toHaveBeenCalledOnce();
    expect(harness.target.setBackground).not.toBe(harness.syncMethod);

    facade.dispose();

    expect(harness.renderOff).toHaveBeenCalledOnce();
    expect(harness.commandSetMonitor).toHaveBeenLastCalledWith(undefined);
    expect(harness.historySetMonitor).toHaveBeenLastCalledWith(undefined);
    expect(harness.editor2DSetMonitor).toHaveBeenLastCalledWith(undefined);
    expect(harness.target.setBackground).toBe(harness.syncMethod);
  });

  it('dispose 后重新 enable 使用新监控器，不保留旧回调闭包', () => {
    const harness = createHarness();
    const firstCallback = vi.fn();
    const secondCallback = vi.fn();
    const facade = new ErrorMonitorFacade(harness.context);

    facade.enable(firstCallback);
    facade.dispose();
    facade.enable(secondCallback);

    expect(() => harness.target.setBackground()).toThrow('sync failed');
    expect(firstCallback).not.toHaveBeenCalled();
    expect(secondCallback).toHaveBeenCalledOnce();
    expect(harness.playerOn).toHaveBeenCalledTimes(2);
  });
});
