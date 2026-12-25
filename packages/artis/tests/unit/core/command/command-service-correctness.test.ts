import { it, vi, expect, describe } from 'vitest';
import { CommandService } from '../../../../src/core/command';
import type { Command, CommandLifecycleEvent } from '../../../../src/core/command';
import { HistoryManager } from '../../../../src/core/history';

type StatefulCommandOptions = {
  value: number;
  state: { value: number };
  calls: string[];
  failAfterMutation?: boolean;
}

type MergeableCommand = Command & {
  readonly group: string;
  readonly target: number;
}

type Deferred = {
  promise: Promise<void>;
  resolve: () => void;
  reject: (reason?: unknown) => void;
}

/** Construct a command that is not mergeable and executes before a snapshot. */
function createStatefulCommand (options: StatefulCommandOptions): Command {
  const previous = options.state.value;

  return {
    id: `state.${options.value}`,
    commandId: 'state.set',
    execute: () => {
      options.calls.push(`execute:${options.value}`);
      options.state.value = options.value;
      if (options.failAfterMutation) {
        throw new Error(`execute ${options.value} failed`);
      }
    },
    undo: () => {
      options.calls.push(`undo:${options.value}`);
      options.state.value = previous;
    },
    redo: () => {
      options.calls.push(`redo:${options.value}`);
      options.state.value = options.value;
    },
  };
}

/** Construct a command that is commutable and preserves the snapshot of the interactive start. */
function createMergeableCommand (
  options: StatefulCommandOptions & { group: string },
): MergeableCommand {
  let previous = options.state.value;
  let target = options.value;
  const seed = options.value;

  return {
    id: `mergeable.${seed}`,
    commandId: 'mergeable.set',
    group: options.group,
    get target () {
      return target;
    },
    execute: () => {
      options.calls.push(`execute:${seed}`);
      previous = options.state.value;
      options.state.value = target;
      if (options.failAfterMutation) {
        throw new Error(`execute ${seed} failed`);
      }
    },
    undo: () => {
      options.calls.push(`undo:${seed}`);
      options.state.value = previous;
    },
    redo: () => {
      options.calls.push(`redo:${seed}->${target}`);
      options.state.value = target;
    },
    merge: other => {
      if (!('group' in other) || !('target' in other)) {
        return false;
      }
      const candidate = other as MergeableCommand;

      options.calls.push(`merge:${seed}->${candidate.target}`);
      if (candidate.group !== options.group) {
        return false;
      }
      target = candidate.target;

      return true;
    },
  };
}

/** Create a Promise that is explicitly rejected by tests. */
function createDeferred (): Deferred {
  let resolve: Deferred['resolve'] = () => {};
  let reject: Deferred['reject'] = () => {};
  const promise = new Promise<void>((_resolve, _reject) => {
    resolve = _resolve;
    reject = _reject;
  });

  return { promise, resolve, reject };
}

describe('CommandService 正确性边界', () => {
  it.each([true, false])('事务批次仅提交成功子项，部分成功为 %s', async partial => {
    const history = new HistoryManager();
    const service = new CommandService(history);
    const commit = vi.fn();
    const gates = [createDeferred(), createDeferred()];
    const undo = [vi.fn(), vi.fn()];

    service.setAfterExecute(commit);
    service.registerCommand('async.write', (index: number) => ({
      commandId: 'async.write', id: String(index), execute: vi.fn(), undo: undo[index], redo: vi.fn(),
      deferHistoryUntilCompletion: true, completion: gates[index].promise,
    }));
    service.beginBatch();
    service.execute('async.write', 0);
    service.execute('async.write', 1);
    const batch = service.endBatch();

    expect(history.canUndo()).toBe(false);
    gates[0].reject(new Error('failed'));
    await expect(batch?.completion).rejects.toThrow('failed');
    expect(commit).not.toHaveBeenCalled();
    if (partial) { gates[1].resolve(); } else { gates[1].reject(new Error('failed')); }
    await service.waitForPendingWrites();
    expect(history.canUndo()).toBe(partial);
    expect(commit).toHaveBeenCalledTimes(partial ? 1 : 0);
    history.undo();
    expect(undo[0]).not.toHaveBeenCalled();
    expect(undo[1]).toHaveBeenCalledTimes(partial ? 1 : 0);
  });

  it('注册表只管理当前 Command 工厂', () => {
    const service = new CommandService(new HistoryManager());
    const factory = () => createStatefulCommand({ value: 1, state: { value: 0 }, calls: [] });

    service.registerCommand('custom.internal', factory);
    expect(service.getRegisteredCommands()).toEqual(['custom.internal']);
    service.unregisterCommand('custom.internal');
    expect(service.getRegisteredCommands()).toEqual([]);
    service.dispose();
    expect(service.getRegisteredCommands()).toEqual([]);
  });

  it('不可合并的交互更新先撤销旧命令，再执行替代命令', () => {
    const state = { value: 0 };
    const calls: string[] = [];
    const history = new HistoryManager();
    const service = new CommandService(history);
    const lifecycle = vi.fn();

    service.onCommandLifecycle(lifecycle);
    service.registerCommand('state.set', ({ value }: { value: number }) =>
      createStatefulCommand({ value, state, calls }),
    );

    service.beginInteraction('state.set', { value: 1 });
    calls.length = 0;
    service.updateInteraction('state.set', { value: 2 });

    expect(calls).toEqual(['undo:1', 'execute:2']);
    expect(state.value).toBe(2);
    expect(lifecycle.mock.calls.slice(-2).map(call => call[0].phase)).toEqual(['undo', 'execute']);

    service.endInteraction();
    history.undo();
    expect(state.value).toBe(0);
  });

  it('可合并的交互更新保留起点快照并以最终值入史', () => {
    const state = { value: 0 };
    const calls: string[] = [];
    const history = new HistoryManager();
    const service = new CommandService(history);

    service.registerCommand('mergeable.set', ({ value }: { value: number }) =>
      createMergeableCommand({ value, state, calls, group: 'selection' }),
    );

    const first = service.beginInteraction('mergeable.set', { value: 1 });

    calls.length = 0;
    const merged = service.updateInteraction('mergeable.set', { value: 2 });

    expect(merged).toBe(first);
    expect(calls).toEqual(['merge:1->2', 'execute:2']);
    expect(state.value).toBe(2);

    service.endInteraction();
    history.undo();
    expect(state.value).toBe(0);
    history.redo();
    expect(state.value).toBe(2);
    expect(calls.slice(-2)).toEqual(['undo:1', 'redo:1->2']);
  });

  it('已合并候选执行失败时撤销候选和整段交互且不入史', () => {
    const state = { value: 0 };
    const calls: string[] = [];
    const history = new HistoryManager();
    const service = new CommandService(history);

    service.registerCommand('mergeable.set', ({ value, fail }: { value: number; fail?: boolean }) =>
      createMergeableCommand({ value, state, calls, group: 'selection', failAfterMutation: fail }),
    );
    service.beginInteraction('mergeable.set', { value: 1 });
    calls.length = 0;

    expect(() => service.updateInteraction('mergeable.set', { value: 2, fail: true })).toThrow('execute 2 failed');

    expect(calls).toEqual(['merge:1->2', 'execute:2', 'undo:2', 'undo:1']);
    expect(state.value).toBe(0);
    expect(service.isInInteraction).toBe(false);
    expect(history.canUndo()).toBe(false);
  });

  it('替代命令部分执行后失败时回滚候选并恢复原交互状态', () => {
    const state = { value: 0 };
    const calls: string[] = [];
    const history = new HistoryManager();
    const service = new CommandService(history);

    service.registerCommand('state.set', ({ value, fail }: { value: number; fail?: boolean }) =>
      createStatefulCommand({ value, state, calls, failAfterMutation: fail }),
    );
    service.beginInteraction('state.set', { value: 1 });
    calls.length = 0;

    expect(() => service.updateInteraction('state.set', { value: 2, fail: true })).toThrow('execute 2 failed');
    expect(calls).toEqual(['undo:1', 'execute:2', 'undo:2', 'redo:1']);
    expect(state.value).toBe(1);
    expect(service.isInInteraction).toBe(true);

    service.endInteraction();
    history.undo();
    expect(state.value).toBe(0);
  });

  it('恢复起点后的候选构造失败时重新应用原交互状态', () => {
    const state = { value: 0 };
    const calls: string[] = [];
    const history = new HistoryManager();
    const service = new CommandService(history);
    let factoryCalls = 0;

    service.registerCommand('state.set', () => {
      factoryCalls++;
      if (factoryCalls === 2) {
        throw new Error('factory failed');
      }

      return createStatefulCommand({ value: 1, state, calls });
    });
    service.beginInteraction('state.set', {});
    calls.length = 0;

    expect(() => service.updateInteraction('state.set', {})).toThrow('factory failed');

    expect(calls).toEqual(['undo:1', 'redo:1']);
    expect(state.value).toBe(1);
    expect(service.isInInteraction).toBe(true);
    expect(history.canUndo()).toBe(false);
  });

  it('listener 异常彼此隔离且不改变命令执行与入史结果', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const history = new HistoryManager();
    const service = new CommandService(history);
    const lifecycle = vi.fn();
    const afterExecute = vi.fn();

    service.onCommandLifecycle(() => {
      throw new Error('lifecycle failed');
    });
    service.onCommandLifecycle(lifecycle);
    service.setAfterExecute(() => {
      throw new Error('afterExecute failed');
    });
    service.addAfterExecute(afterExecute);
    service.registerCommand('test.execute', () => createStatefulCommand({
      value: 1,
      state: { value: 0 },
      calls: [],
    }));

    expect(() => service.execute('test.execute', {})).not.toThrow();
    expect(history.canUndo()).toBe(true);
    expect(lifecycle).toHaveBeenCalledOnce();
    expect(afterExecute).toHaveBeenCalledOnce();
    expect(consoleError).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });

  it('setAfterExecute 只替换兼容回调，不清除 addAfterExecute 订阅', () => {
    const service = new CommandService(new HistoryManager());
    const first = vi.fn();
    const replacement = vi.fn();
    const subscriber = vi.fn();

    service.setAfterExecute(first);
    service.addAfterExecute(subscriber);
    service.setAfterExecute(replacement);
    service.registerCommand('test.execute', () => createStatefulCommand({
      value: 1,
      state: { value: 0 },
      calls: [],
    }));

    service.execute('test.execute', {});

    expect(first).not.toHaveBeenCalled();
    expect(replacement).toHaveBeenCalledOnce();
    expect(subscriber).toHaveBeenCalledOnce();
  });

  it('dispose 幂等清除注册、守卫、运行态和全部订阅', () => {
    const history = new HistoryManager();
    const service = new CommandService(history);
    const lifecycle = vi.fn();
    const afterExecute = vi.fn();

    service.onCommandLifecycle(lifecycle);
    service.setAfterExecute(afterExecute);
    service.setCommandGuard(() => {
      throw new Error('stale command guard');
    });
    service.setEditableGuard(() => {
      throw new Error('stale editable guard');
    });
    service.registerCommand('state.set', () => createStatefulCommand({
      value: 1,
      state: { value: 0 },
      calls: [],
    }));
    service.beginBatch();

    service.dispose();
    expect(() => service.dispose()).not.toThrow();

    expect(service.getRegisteredCommands()).toEqual([]);
    expect(service.isInInteraction).toBe(false);
    expect(service.isInBatch).toBe(false);

    service.registerCommand('state.set', () => createStatefulCommand({
      value: 1,
      state: { value: 0 },
      calls: [],
    }));
    expect(() => service.execute('state.set', {})).not.toThrow();
    expect(lifecycle).not.toHaveBeenCalled();
    expect(afterExecute).not.toHaveBeenCalled();
  });

  it('异步命令与撤销重做结算时，按阶段报告错误和已提交的变更', async () => {
    const completions = [createDeferred(), createDeferred(), createDeferred()];
    const history = new HistoryManager();
    const service = new CommandService(history);
    const events: CommandLifecycleEvent[] = [];
    const onError = vi.fn();
    const startPhase = (itemId: string, index: number): Promise<void> => {
      const sink = service.captureMutationSink();

      return completions[index].promise.finally(() => sink?.({ type: 'item.property', itemId, propertyKeys: ['image'] }));
    };
    const command: Command = {
      id: 'async.update_1',
      commandId: 'async.update',
      execute () { this.completion = startPhase('execute-item', 0); },
      undo () { this.completion = startPhase('undo-item', 1); },
      redo () { this.completion = startPhase('redo-item', 2); },
    };

    service.setErrorEventHandler(onError);
    service.onCommandLifecycle(event => events.push(event));
    service.registerCommand('async.update', () => command);

    service.execute('async.update', {});
    history.undo();
    history.redo();

    const onIdle = vi.fn();
    const idle = service.waitForIdle().then(onIdle);
    const errors = [new Error('execute failed'), new Error('undo failed'), new Error('redo failed')];

    await Promise.resolve();
    expect(onIdle).not.toHaveBeenCalled();
    completions[1].reject(errors[1]);
    completions[2].reject(errors[2]);
    completions[0].reject(errors[0]);
    await idle;

    expect(onError.mock.calls).toEqual([
      [errors[1], 'command-undo', { commandId: 'async.update' }],
      [errors[2], 'command-redo', { commandId: 'async.update' }],
      [errors[0], 'command-execute', { commandId: 'async.update' }],
    ]);
    expect(events.map(event => event.phase)).toEqual(['execute', 'undo', 'redo']);
    const batches = await Promise.all(events.map(event => event.completion));

    expect(batches.map(batch => batch.deferredMutations)).toEqual(
      ['execute-item', 'undo-item', 'redo-item'].map(itemId => [{ type: 'item.property', itemId, propertyKeys: ['image'] }]),
    );
  });

  it('事务型异步命令仅在 completion 成功后入史，失败或 dispose 后不补写', async () => {
    const history = new HistoryManager();
    const service = new CommandService(history);
    const afterExecute = vi.fn();
    const first = createDeferred();
    const failed = createDeferred();
    const disposed = createDeferred();
    const completions = [first, failed, disposed];
    let index = 0;

    service.setAfterExecute(afterExecute);
    service.registerCommand('async.transaction', () => {
      const completion = completions[index++].promise;

      return {
        id: `async.transaction_${index}`,
        commandId: 'async.transaction',
        deferHistoryUntilCompletion: true,
        completion,
        execute: () => undefined,
        undo: () => undefined,
        redo: () => undefined,
      };
    });

    service.execute('async.transaction', {});
    expect(history.getHistory()).toEqual([]);
    first.resolve();
    await first.promise;
    await Promise.resolve();
    expect(history.getHistory()).toHaveLength(1);
    expect(afterExecute).toHaveBeenCalledOnce();

    service.execute('async.transaction', {});
    failed.reject(new Error('transaction failed'));
    await failed.promise.catch(() => undefined);
    await Promise.resolve();
    expect(history.getHistory()).toHaveLength(1);
    expect(afterExecute).toHaveBeenCalledOnce();

    service.execute('async.transaction', {});
    service.dispose();
    disposed.resolve();
    await disposed.promise;
    await Promise.resolve();
    expect(history.getHistory()).toHaveLength(1);
  });
});
