/**
 * CommandService unit test for front-end guards (ignoring interaction with command layer rejection)
 *
 * Verify that the guard injected into the `setCommandGuard` is executed during `execute`, `beginInteraction`, or `updateInteraction`.
 * Called by all three entry points before constructing/executing Command; if the guard throws, skip the command and propagate the error.
 * This mechanism in BaseArtis throws an IgnoredInteractionError for elements with names in the ignoredInteractionNames list.
 * Do not write to this, only guard against injection/trigger/clear.
 */
import { it, vi, expect, describe } from 'vitest';
import { CommandService } from '../../../../src/core/command';
import { HistoryManager } from '../../../../src/core/history/history-manager';
import type { Command, CommandFactory } from '../../../../src/core/command/types';
import type { ErrorMonitor } from '../../../../src/core/quality/error-monitor';
import type { AnyArtisErrorInfo } from '../../../../src/core/quality/error-monitor';

/**
 * Create a proxy to observe whether a command is executed.
 * @param commandId Register the command ID.
 * @param marker write the execution flag that is written.
 */
function makeCommand (commandId: string, marker: { ran: boolean }): Command {
  return {
    id: `${commandId}-1`,
    commandId,
    execute: () => {
      marker.ran = true;
    },
    undo: () => { },
    redo: () => { },
  };
}

/** Construct a command service and provide a helper for registering a returnable helper. */
function makeService (): { service: CommandService; register: (commandId: string) => { ran: boolean } } {
  const service = new CommandService(new HistoryManager(100, true));

  return {
    service,
    register: (commandId: string) => {
      const marker = { ran: false };
      const factory = (() => makeCommand(commandId, marker)) as CommandFactory;

      service.registerCommand(commandId, factory);

      return marker;
    },
  };
}

describe('CommandService.setCommandGuard - 执行前置守卫', () => {
  it('守卫抛错时 execute 不执行 Command 并向上抛出', () => {
    const { service, register } = makeService();
    const marker = register('test.transform');

    service.setCommandGuard((commandId, args) => {
      if (commandId === 'test.transform' && (args as { itemId?: string }).itemId === 'X') {
        throw new Error('rejected');
      }
    });

    expect(() => service.execute('test.transform', { itemId: 'X' })).toThrow('rejected');
    expect(marker.ran).toBe(false);
  });

  it('守卫未命中时 execute 正常执行', () => {
    const { service, register } = makeService();
    const marker = register('test.transform');

    service.setCommandGuard(() => { /* Silently proceed */ });

    service.execute('test.transform', { itemId: 'Y' });
    expect(marker.ran).toBe(true);
  });

  it('beginInteraction 入口同样受守卫拦截', () => {
    const { service, register } = makeService();
    const marker = register('test.transform');

    service.setCommandGuard((_commandId, args) => {
      if ((args as { itemId?: string }).itemId === 'X') {
        throw new Error('rejected');
      }
    });

    expect(() => service.beginInteraction('test.transform', { itemId: 'X' })).toThrow('rejected');
    expect(marker.ran).toBe(false);
  });

  it('updateInteraction 入口同样受守卫拦截（交互态中更新被拒）', () => {
    const { service, register } = makeService();

    register('test.transform');
    service.setCommandGuard((_commandId, args) => {
      if ((args as { itemId?: string }).itemId === 'X') {
        throw new Error('rejected');
      }
    });

    service.beginInteraction('test.transform', { itemId: 'Y' });
    expect(() => service.updateInteraction('test.transform', { itemId: 'X' })).toThrow('rejected');
  });

  it('setCommandGuard(undefined) 清除守卫，原被拒命令恢复执行', () => {
    const { service, register } = makeService();
    const marker = register('test.transform');

    service.setCommandGuard(() => {
      throw new Error('rejected');
    });
    expect(() => service.execute('test.transform', { itemId: 'X' })).toThrow('rejected');

    service.setCommandGuard(undefined);
    service.execute('test.transform', { itemId: 'X' });
    expect(marker.ran).toBe(true);
  });

  it('未注入守卫时不影响既有行为', () => {
    const { service, register } = makeService();
    const marker = register('test.transform');

    service.execute('test.transform', { itemId: 'X' });
    expect(marker.ran).toBe(true);
  });
});

/**
 * setEditableGuard is a second preflight guard slot that coexists independently with setCommandGuard.
 * Prevent the `record` action from being triggered at the `execute/beginInteraction/updateInteraction` three entry points; intentionally.
 */
describe('CommandService.setEditableGuard - 可编辑守卫（S7）', () => {
  it('execute 前置触发可编辑守卫，抛错则不执行', () => {
    const { service, register } = makeService();
    const marker = register('test.transform');

    service.setEditableGuard((_commandId, args) => {
      if ((args as { itemId?: string }).itemId === 'X') {
        throw new Error('not-editable');
      }
    });

    expect(() => service.execute('test.transform', { itemId: 'X' })).toThrow('not-editable');
    expect(marker.ran).toBe(false);
  });

  it('beginInteraction / updateInteraction 同样受可编辑守卫拦截', () => {
    const { service, register } = makeService();

    register('test.transform');
    service.setEditableGuard((_commandId, args) => {
      if ((args as { itemId?: string }).itemId === 'X') {
        throw new Error('not-editable');
      }
    });

    expect(() => service.beginInteraction('test.transform', { itemId: 'X' })).toThrow('not-editable');
    service.beginInteraction('test.transform', { itemId: 'Y' });
    expect(() => service.updateInteraction('test.transform', { itemId: 'X' })).toThrow('not-editable');
  });

  it('record 故意不触发可编辑守卫（post-execution，守卫无意义且会破坏已发生变更）', () => {
    const { service, register } = makeService();

    register('test.transform');
    let guardCalled = false;

    service.setEditableGuard(() => {
      guardCalled = true;
      throw new Error('not-editable');
    });

    // The `record` method accepts commands that have already been executed, but it may cause the current state to diverge from the historical record.
    const cmd = makeCommand('test.transform', { ran: false });

    expect(() => service.record(cmd)).not.toThrow();
    expect(guardCalled).toBe(false);
  });

  it('setEditableGuard 与 setCommandGuard 独立共存（两守卫都过才执行）', () => {
    const { service, register } = makeService();
    const marker = register('test.transform');
    const calls: string[] = [];

    service.setEditableGuard(() => {
      calls.push('editable');
    });
    service.setCommandGuard(() => {
      calls.push('command');
    });

    service.execute('test.transform', { itemId: 'X' });
    expect(marker.ran).toBe(true);
    expect(calls).toEqual(['editable', 'command']);
  });

  it('setEditableGuard(undefined) 清除可编辑守卫', () => {
    const { service, register } = makeService();
    const marker = register('test.transform');

    service.setEditableGuard(() => {
      throw new Error('not-editable');
    });
    expect(() => service.execute('test.transform', { itemId: 'X' })).toThrow('not-editable');

    service.setEditableGuard(undefined);
    service.execute('test.transform', { itemId: 'X' });
    expect(marker.ran).toBe(true);
  });

  it('批量态 afterExecute 聚合不受守卫影响（守卫仍在各 execute/record 子命令创建时前置）', () => {
    const { service, register } = makeService();
    const marker = register('test.transform');

    service.setEditableGuard((_commandId, args) => {
      if ((args as { itemId?: string }).itemId === 'BLOCK') {
        throw new Error('not-editable');
      }
    });

    service.beginBatch();
    expect(() => service.execute('test.transform', { itemId: 'BLOCK' })).toThrow('not-editable');
    expect(marker.ran).toBe(false);
    service.endBatch();
  });
});

/**
 * IgnoredInteractionError is a business-level "ignore" thrown by the guard.
 * Do not report errors to errorMonitor.report in the catch block of execute/beginInteraction/updateInteraction.
 * Keep legitimate rejection out of error metrics. CommandService duck-types code==='IGNORED_INTERACTION' without importing artis back.
 */
describe('CommandService - errorMonitor 上报过滤（IgnoredInteractionError 不上报）', () => {
  /** Construct an error that ignores business errors with a stable error code. */
  const makeIgnoredError = (): Error => {
    const err = new Error('ignored by guard')

    ;(err as Error & { code: string }).code = 'IGNORED_INTERACTION';

    return err;
  };
  /**
   * Construct a replacement for error monitoring by creating a collection object.
   * @param reports Report container.
   */
  const makeMonitor = (reports: unknown[]) =>
    ({ report: (e: unknown) => reports.push(e) }) as unknown as ErrorMonitor;

  it('普通异常上报 errorMonitor（execute）', () => {
    const { service, register } = makeService();

    register('test.transform');
    const reports: unknown[] = [];

    service.setErrorMonitor(makeMonitor(reports));
    service.setCommandGuard(() => {
      throw new Error('boom');
    });

    expect(() => service.execute('test.transform', { itemId: 'X' })).toThrow('boom');
    expect(reports).toHaveLength(1);
  });

  it('IgnoredInteractionError 不上报 errorMonitor（execute）', () => {
    const { service, register } = makeService();

    register('test.transform');
    const reports: unknown[] = [];

    service.setErrorMonitor(makeMonitor(reports));
    service.setCommandGuard(() => {
      throw makeIgnoredError();
    });

    expect(() => service.execute('test.transform', { itemId: 'X' })).toThrow('ignored by guard');
    expect(reports).toHaveLength(0);
  });

  it('IgnoredInteractionError 不上报（beginInteraction / updateInteraction）', () => {
    const { service, register } = makeService();

    register('test.transform');
    const reports: unknown[] = [];

    service.setErrorMonitor(makeMonitor(reports));
    service.setCommandGuard((_id, args) => {
      if ((args as { itemId?: string }).itemId === 'X') {
        throw makeIgnoredError();
      }
    });

    expect(() => service.beginInteraction('test.transform', { itemId: 'X' })).toThrow('ignored by guard');
    service.beginInteraction('test.transform', { itemId: 'Y' });
    expect(() => service.updateInteraction('test.transform', { itemId: 'X' })).toThrow('ignored by guard');
    expect(reports).toHaveLength(0);
  });

  it('editableGuard 抛 IgnoredInteractionError 同样不上报', () => {
    const { service, register } = makeService();

    register('test.transform');
    const reports: unknown[] = [];

    service.setErrorMonitor(makeMonitor(reports));
    service.setEditableGuard(() => {
      throw makeIgnoredError();
    });

    expect(() => service.execute('test.transform', { itemId: 'X' })).toThrow('ignored by guard');
    expect(reports).toHaveLength(0);
  });
});

describe('CommandService - artis.error 事件出口', () => {
  it('Command.execute 异常会发事件并继续抛出原异常', () => {
    const service = new CommandService(new HistoryManager());
    const original = new Error('command failed');

    service.registerCommand('test.fail', () => ({
      id: 'test.fail_1',
      commandId: 'test.fail',
      execute: () => {
        throw original;
      },
      undo: () => {},
      redo: () => {},
    }));
    const onError = vi.fn();

    service.setErrorEventHandler(onError);

    expect(() => service.execute('test.fail', {})).toThrow(original);
    expect(onError).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith(original, 'command-execute', { commandId: 'test.fail' });
  });

  it('未注册 Command 同样发事件，不再绕过统一错误通道', () => {
    const service = new CommandService(new HistoryManager());
    const onError = vi.fn();

    service.setErrorEventHandler(onError);

    expect(() => service.execute('missing.command', {})).toThrow('not registered');
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('not registered') }),
      'command-execute',
      { commandId: 'missing.command' },
    );
  });

  it('事件载荷传给 ErrorMonitor 复用，不重复抓取快照', () => {
    const service = new CommandService(new HistoryManager());
    const original = new Error('shared snapshot');
    const capturedInfo = { phase: 'command-execute' } as unknown as AnyArtisErrorInfo;
    const report = vi.fn();

    service.setErrorEventHandler(() => capturedInfo);
    service.setErrorMonitor({ report });
    service.setCommandGuard(() => {
      throw original;
    });
    service.registerCommand('test.fail', () => makeCommand('test.fail', { ran: false }));

    expect(() => service.execute('test.fail', {})).toThrow(original);
    expect(report).toHaveBeenCalledWith(
      original,
      'command-execute',
      { commandId: 'test.fail' },
      capturedInfo,
    );
  });

  it('IgnoredInteractionError 既不上报监控，也不触发 artis.error', () => {
    const { service, register } = makeService();

    register('test.transform');
    const onError = vi.fn();

    service.setErrorEventHandler(onError);
    service.setCommandGuard(() => {
      const error = new Error('ignored')

      ;(error as Error & { code: string }).code = 'IGNORED_INTERACTION';
      throw error;
    });

    expect(() => service.execute('test.transform', {})).toThrow('ignored');
    expect(onError).not.toHaveBeenCalled();
  });

  it('取消交互时 undo 失败发 command-undo，并保证交互态收尾', () => {
    const service = new CommandService(new HistoryManager());
    const original = new Error('undo failed');

    service.registerCommand('test.interaction', () => ({
      id: 'test.interaction_1',
      commandId: 'test.interaction',
      execute: () => {},
      undo: () => {
        throw original;
      },
      redo: () => {},
    }));
    const onError = vi.fn();

    service.setErrorEventHandler(onError);
    service.beginInteraction('test.interaction', {});

    expect(() => service.cancelInteraction()).toThrow(original);
    expect(onError).toHaveBeenCalledWith(original, 'command-undo', { commandId: 'test.interaction' });
    expect(service.isInInteraction).toBe(false);
  });
});
