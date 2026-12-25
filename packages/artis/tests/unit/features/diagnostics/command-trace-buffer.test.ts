import { describe, expect, it, vi } from 'vitest';
import { CommandService, HistoryManager } from '../../../../src/core';
import type { Command } from '../../../../src/core';
import {
  CommandTraceBuffer,
  COMMAND_TRACE_CAPACITY,
} from '../../../../src/features/diagnostics';
import type { CommandLifecycleEvent } from '../../../../src/core/command';

function createCommand (overrides: Partial<Command> = {}): Command {
  return {
    id: overrides.id ?? `command-${Math.random()}`,
    commandId: overrides.commandId ?? 'viewport.zoom',
    execute: overrides.execute ?? vi.fn(),
    undo: overrides.undo ?? vi.fn(),
    redo: overrides.redo ?? vi.fn(),
    ...overrides,
  };
}

describe('CommandTraceBuffer', () => {
  it('记录不可撤销 Command，同时保持 undo/redo 栈为空', () => {
    const history = new HistoryManager();
    const service = new CommandService(history);
    const buffer = new CommandTraceBuffer();

    buffer.attach(service);
    const command = createCommand({ isHistorical: false, replay: { args: { delta: 1 }, replayable: true } });

    service.record(command);

    expect(history.getHistory()).toHaveLength(0);
    expect(buffer.getRecentEntries()).toMatchObject([
      { commandId: 'viewport.zoom', phase: 'execute', status: 'completed', replayable: true, args: { delta: 1 } },
    ]);
    service.dispose();
    buffer.dispose();
  });

  it('记录 execute/undo/redo 生命周期且不会因 push 重复 execute', () => {
    const history = new HistoryManager();
    const service = new CommandService(history);
    const buffer = new CommandTraceBuffer();

    buffer.attach(service);
    const command = createCommand({ replay: { args: { value: 1 }, replayable: true } });

    service.record(command);
    history.undo();
    history.redo();

    expect(buffer.getRecentEntries().map(entry => entry.phase)).toEqual(['execute', 'undo', 'redo']);
    history.undo();
    history.redo();
    expect(buffer.getRecentEntries().map(entry => entry.phase)).toEqual(['execute', 'undo', 'redo', 'undo', 'redo']);
    service.dispose();
    buffer.dispose();
  });

  it('异步 completion 状态由轨迹统一结算并通知投影', async () => {
    let settle!: () => void;
    const completion = new Promise<void>(resolve => { settle = resolve; });
    const history = new HistoryManager();
    const service = new CommandService(history);
    const buffer = new CommandTraceBuffer();

    buffer.attach(service);
    const changes: string[] = [];

    buffer.subscribe(change => {
      if (change.type === 'update' && change.entry.status) {
        changes.push(change.entry.status);
      }
    });
    const command = createCommand({ completion, replay: { args: {}, replayable: false } });

    service.record(command);
    expect(buffer.getRecentEntries()[0]?.status).toBe('pending');
    settle();
    await Promise.resolve();
    expect(buffer.getRecentEntries()[0]?.status).toBe('completed');
    expect(changes).toEqual(['completed']);
    service.dispose();
    buffer.dispose();
  });

  it('批处理逐条记录实际操作，结束时不重复追加代表命令', () => {
    const history = new HistoryManager();
    const service = new CommandService(history);
    const buffer = new CommandTraceBuffer();

    buffer.attach(service);

    service.registerCommand('item.move', () => createCommand({ commandId: 'item.move' }));
    service.beginBatch();
    service.execute('item.move', { x: 1 });
    service.execute('item.move', { x: 2 });
    service.endBatch();
    expect(history.getHistory()).toHaveLength(1);
    expect(buffer.getRecentEntries()).toEqual([
      { commandId: 'item.move', phase: 'execute', args: { x: 1 }, replayable: true, status: 'completed' },
      { commandId: 'item.move', phase: 'execute', args: { x: 2 }, replayable: true, status: 'completed' },
    ]);
    service.dispose();
    buffer.dispose();
  });

  it('多条批处理子命令结束时仍保留 execute 后固化的最终 serializer 参数', () => {
    const history = new HistoryManager();
    const service = new CommandService(history);
    const buffer = new CommandTraceBuffer();

    buffer.attach(service);

    service.registerCommand('scratch.create', (args: { source: string }) => {
      let finalId = '';
      const command = createCommand({ commandId: 'scratch.create' });

      command.execute = () => { finalId = 'created-final-id'; };
      // serializer can provide the final item ID only after execute.
      command.serializeReplay = () => ({ args: { source: args.source, finalId }, replayable: true });
      command.replay = { args: { source: args.source }, replayable: true };

      return command;
    });
    service.beginBatch();
    service.execute('scratch.create', { source: 'a' });
    service.execute('scratch.create', { source: 'b' });
    service.endBatch();

    const entries = buffer.getRecentEntries();

    expect(entries.map(entry => entry.args)).toEqual([
      { source: 'a', finalId: 'created-final-id' },
      { source: 'b', finalId: 'created-final-id' },
    ]);
    expect(entries.every(entry => entry.replayable)).toBe(true);
    service.dispose();
    buffer.dispose();
  });

  it('批处理单条历史命令后跟不可撤销命令时仍按历史命令 runId 刷新 replay', () => {
    const history = new HistoryManager();
    const service = new CommandService(history);
    const buffer = new CommandTraceBuffer();
    let serializeCount = 0;

    buffer.attach(service);
    service.registerCommand('history.finalize', () => createCommand({
      commandId: 'history.finalize',
      serializeReplay: () => ({
        args: { phase: serializeCount++ === 0 ? 'before-history' : 'after-history' },
        replayable: true,
      }),
    }));
    service.registerCommand('runtime-only', () => createCommand({ commandId: 'runtime-only', isHistorical: false }));

    service.beginBatch();
    service.execute('history.finalize', {});
    service.execute('runtime-only', {});
    service.endBatch();

    expect(buffer.getRecentEntries()).toMatchObject([
      { commandId: 'history.finalize', args: { phase: 'after-history' } },
      { commandId: 'runtime-only' },
    ]);
    service.dispose();
    buffer.dispose();
  });

  it('record 发布等价 execute 事件，外部执行命令不会重复记录', () => {
    const history = new HistoryManager();
    const service = new CommandService(history);
    const buffer = new CommandTraceBuffer();

    buffer.attach(service);
    const command = createCommand({
      isHistorical: false,
      commandId: 'gizmo.commit',
      replay: { args: { final: true }, replayable: true },
    });

    service.record(command);

    expect(buffer.getRecentEntries()).toHaveLength(1);
    expect(buffer.getRecentEntries()[0]).toMatchObject({ commandId: 'gizmo.commit', phase: 'execute', status: 'completed' });
    service.dispose();
    buffer.dispose();
  });

  it('正常生命周期使用原始 completion 判断失败，而不是 mutation 归集 Promise', async () => {
    const history = new HistoryManager();
    const service = new CommandService(history);
    const buffer = new CommandTraceBuffer();

    buffer.attach(service);
    let fail!: (error: Error) => void;
    const completion = new Promise<void>((resolve, reject) => { fail = reject; });

    service.registerCommand('async.test', () => createCommand({ commandId: 'async.test', completion }));
    service.execute('async.test', { resourceUrl: 'https://example.com/a.png' });
    expect(buffer.getRecentEntries()[0].status).toBe('pending');
    fail(new Error('resource failed'));
    await Promise.resolve();
    expect(buffer.getRecentEntries()[0]).toMatchObject({ status: 'failed', args: { resourceUrl: 'https://example.com/a.png' } });
    service.dispose();
    buffer.dispose();
  });

  it('同步 execute、undo、redo 抛错也分别留下 failed 条目', () => {
    const history = new HistoryManager();
    const service = new CommandService(history);
    const buffer = new CommandTraceBuffer();

    buffer.attach(service);
    const error = new Error('failed');

    service.registerCommand('sync.fail', () => createCommand({ execute: () => { throw error; } }));
    expect(() => service.execute('sync.fail', { value: 1 })).toThrow(error);
    expect(buffer.getRecentEntries()[0]).toMatchObject({ phase: 'execute', status: 'failed', args: { value: 1 } });
    const command = createCommand({ undo: () => { throw error; }, redo: () => { throw error; } });

    service.record(command);
    expect(() => history.undo()).toThrow(error);
    command.undo = vi.fn();
    history.undo();
    expect(() => history.redo()).toThrow(error);
    expect(buffer.getRecentEntries().map(entry => [entry.phase, entry.status])).toEqual([
      ['execute', 'failed'], ['execute', 'completed'], ['undo', 'failed'], ['undo', 'completed'], ['redo', 'failed'],
    ]);
    service.dispose();
    buffer.dispose();
  });

  it('优先保存 serializer 固化的数据，并隔离原参数、读取副本与订阅者', () => {
    const buffer = new CommandTraceBuffer();
    const args = { schemas: [{ id: 'created-id', image: 'https://example.com/a.png', preview: 'data:image/png;base64,AAAA' }] };
    const changes: unknown[] = [];

    buffer.subscribe(change => {
      if (change.type !== 'clear') {
        change.entry.args.schemas = [];
      }
    });
    buffer.subscribe(change => changes.push(change));
    buffer.recordExternal(createCommand({
      replay: { args: {}, replayable: false },
      serializeReplay: () => ({ args, replayable: true }),
    }));
    const expected = { schemas: [{ id: 'created-id', image: 'https://example.com/a.png', preview: 'data:image/png;base64,AAAA' }] };

    args.schemas[0].id = 'changed';
    const snapshot = buffer.getRecentEntries();

    expect(snapshot[0].args).toEqual(expected);
    expect(changes[0]).toMatchObject({ type: 'append', entry: { args: expected } });
    snapshot[0].args.schemas = [];
    expect(buffer.getRecentEntries()[0].args).toEqual(expected);
    buffer.dispose();
  });

  it('同步执行完成后 serializer 在 execute 之后得到的参数被保留', () => {
    const history = new HistoryManager();
    const service = new CommandService(history);
    const buffer = new CommandTraceBuffer();

    buffer.attach(service);

    service.registerCommand('trace.serializer', () => createCommand({
      commandId: 'trace.serializer',
      serializeReplay: () => ({ args: { itemId: 'created-id' }, replayable: true }),
    }));
    service.execute('trace.serializer', { source: 'upload' });

    expect(buffer.getRecentEntries()[0]).toMatchObject({
      args: { itemId: 'created-id' },
      replayable: true,
      status: 'completed',
    });
    service.dispose();
    buffer.dispose();
  });

  it('历史提交后的 replay 固化会刷新已记录的轨迹条目', () => {
    const history = new HistoryManager();
    const service = new CommandService(history);
    const buffer = new CommandTraceBuffer();
    let serializeCount = 0;

    buffer.attach(service);
    service.registerCommand('trace.finalize', () => createCommand({
      commandId: 'trace.finalize',
      serializeReplay: () => {
        serializeCount++;

        return serializeCount === 1
          ? { args: { phase: 'before-history' }, replayable: true }
          : { args: { phase: 'after-history' }, replayable: true };
      },
    }));

    service.execute('trace.finalize', {});

    expect(buffer.getRecentEntries()[0]).toMatchObject({
      args: { phase: 'after-history' },
      replayable: true,
    });
    expect(serializeCount).toBe(2);
    service.dispose();
    buffer.dispose();
  });

  it('异步结束补齐最终资源参数，同时保存不可重放阶段的已知参数', async () => {
    const buffer = new CommandTraceBuffer();
    let finish!: () => void;
    const completion = new Promise<void>(resolve => { finish = resolve; });
    const command = createCommand({ completion, replay: { args: { kind: 'image' }, replayable: false } });

    buffer.recordExternal(command);
    expect(buffer.getRecentEntries()[0]).toMatchObject({ args: { kind: 'image' }, replayable: false, status: 'pending' });
    command.replay = { args: { kind: 'image', source: { url: 'https://example.com/final.png' } }, replayable: true };
    finish();
    await Promise.resolve();
    expect(buffer.getRecentEntries()[0]).toMatchObject({ args: command.replay.args, replayable: true, status: 'completed' });
    buffer.dispose();
  });

  it('异步状态变化不重新读取被外部修改的原始入参', async () => {
    const buffer = new CommandTraceBuffer();
    const args = { nested: { value: 1 } };
    let finish!: () => void;
    const completion = new Promise<void>(resolve => { finish = resolve; });

    buffer.recordExternal(createCommand({ completion, replay: { args, replayable: true } }));
    args.nested.value = 2;
    finish();
    await Promise.resolve();
    expect(buffer.getRecentEntries()[0]).toMatchObject({ status: 'completed', args: { nested: { value: 1 } } });
    buffer.dispose();
  });

  it('同一实例的旧 completion 不用后续阶段的参数覆盖先前记录', async () => {
    const history = new HistoryManager();
    const service = new CommandService(history);
    const buffer = new CommandTraceBuffer();

    buffer.attach(service);
    let finish!: () => void;
    const completion = new Promise<void>(resolve => { finish = resolve; });
    let value = 1;
    const command = createCommand({
      completion,
      serializeReplay: () => ({ args: { value }, replayable: true }),
      undo: () => { value = 0; command.completion = undefined; },
    });

    service.record(command);
    history.undo();
    finish();
    await Promise.resolve();
    expect(buffer.getRecentEntries().map(entry => [entry.phase, entry.args, entry.status])).toEqual([
      ['execute', { value: 1 }, 'completed'], ['undo', { value: 0 }, 'completed'],
    ]);
    service.dispose();
    buffer.dispose();
  });

  it('recordable 只在入口过滤，不写进轨迹，也不影响不可撤销命令的记录', () => {
    const buffer = new CommandTraceBuffer();

    buffer.recordExternal(createCommand({ recordable: false }));
    expect(buffer.getRecentEntries()).toEqual([]);
    buffer.recordExternal(createCommand({ isHistorical: false }));
    expect(buffer.getRecentEntries()).toEqual([{ commandId: 'viewport.zoom', phase: 'execute', args: {}, replayable: false, status: 'completed' }]);
    buffer.dispose();
  });

  it('命令 params 在轨迹中保留，用于错误诊断投影', () => {
    const buffer = new CommandTraceBuffer();

    buffer.recordExternal(createCommand({ params: { itemId: 'item-9' } }));
    expect(buffer.getRecentEntries()[0].params).toEqual({ itemId: 'item-9' });
    buffer.dispose();
  });
});

describe('CommandTraceBuffer 容量与生命周期', () => {
  it('淘汰后按条目引用定位剩余异步记录，不覆盖复用的下标', async () => {
    const buffer = new CommandTraceBuffer(2);
    const updates: unknown[] = [];
    let finishFirst!: () => void;
    let finishSecond!: () => void;
    const first = new Promise<void>(resolve => { finishFirst = resolve; });
    const second = new Promise<void>(resolve => { finishSecond = resolve; });
    const removed = createCommand({ commandId: 'first', completion: first });

    buffer.subscribe(change => { if (change.type === 'update') { updates.push(change); } });
    buffer.recordExternal(removed);
    buffer.recordExternal(createCommand({ commandId: 'second', completion: second }));
    buffer.recordExternal(createCommand({ commandId: 'third' }));
    finishFirst();
    await Promise.resolve();
    expect(updates).toEqual([]);
    expect(buffer.getRecentEntries()[0]).toMatchObject({ commandId: 'second', status: 'pending' });
    finishSecond();
    await Promise.resolve();
    expect(updates).toEqual([{ type: 'update', index: 0, entry: { commandId: 'second', phase: 'execute', args: {}, replayable: false, status: 'completed' } }]);
    buffer.dispose();
  });

  it('默认容量 100：超出后只保留最近条目', () => {
    const buffer = new CommandTraceBuffer();

    expect(COMMAND_TRACE_CAPACITY).toBe(100);
    for (let index = 0; index < 150; index++) {
      buffer.recordExternal(createCommand({ commandId: `cmd-${index}` }));
    }

    const entries = buffer.getRecentEntries();

    expect(entries).toHaveLength(100);
    expect(entries[0].commandId).toBe('cmd-50');
    expect(entries[99].commandId).toBe('cmd-149');
    buffer.dispose();
  });

  it.each([0, -1, 1.5, Number.NaN])('拒绝非法容量 %s', capacity => {
    expect(() => new CommandTraceBuffer(capacity)).toThrow(RangeError);
  });

  it('clear 后旧 completion 不更新新记录', async () => {
    const buffer = new CommandTraceBuffer();
    const updates: unknown[] = [];
    let finish!: () => void;
    const completion = new Promise<void>(resolve => { finish = resolve; });
    const command = createCommand({ completion });

    buffer.recordExternal(command);
    buffer.clear();
    buffer.subscribe(change => { if (change.type === 'update') { updates.push(change); } });
    buffer.recordExternal(createCommand({ commandId: 'new' }));
    finish();
    await Promise.resolve();
    expect(updates).toEqual([]);
    expect(buffer.getRecentEntries()[0]).toMatchObject({ commandId: 'new', status: 'completed' });
    buffer.dispose();
  });

  it('dispose 后拒绝继续记录与订阅，旧 completion 不产生新事件', async () => {
    const buffer = new CommandTraceBuffer();
    const updates: unknown[] = [];
    let finish!: () => void;
    const completion = new Promise<void>(resolve => { finish = resolve; });
    const command = createCommand({ completion });

    buffer.recordExternal(command);
    buffer.dispose();
    buffer.subscribe(change => { if (change.type === 'update') { updates.push(change); } });
    buffer.recordExternal(createCommand({ commandId: 'new' }));
    finish();
    await Promise.resolve();
    expect(updates).toEqual([]);
    expect(buffer.getRecentEntries()).toEqual([]);
    expect(buffer.getInteractionSnapshot()).toEqual({ active: false });
  });
});

describe('CommandTraceBuffer 投影端口', () => {
  let nextRunId = 0;

  /** Build a minimal source implementing only trace-observation ports. */
  function createFakeSource () {
    const listeners = new Set<(event: CommandLifecycleEvent) => void>();
    const afterExecuteListeners = new Set<(command: Command, runId: number) => void>();

    return {
      onCommandLifecycle: vi.fn((listener: (event: CommandLifecycleEvent) => void) => {
        listeners.add(listener);

        return () => listeners.delete(listener);
      }),
      isInInteraction: false,
      interactionCommandId: undefined as string | undefined,
      addAfterExecuteWithRunId: vi.fn((listener: (command: Command, runId: number) => void) => {
        afterExecuteListeners.add(listener);

        return () => afterExecuteListeners.delete(listener);
      }),
      emit (event: CommandLifecycleEvent) {
        for (const listener of listeners) {
          listener(event);
        }
      },
      emitAfterExecute (command: Command, runId: number, replay: { args: Record<string, unknown>; replayable: boolean }) {
        command.replay = replay;
        for (const listener of afterExecuteListeners) {
          listener(command, runId);
        }
      },
      listenerCount: () => listeners.size,
    };
  }

  /**
   * Generate a payload for a lifecycle event.
   * @param overrides Cover `commandId`, `phase`, `replayable`, `completion`, and `args`.
   * @returns The shape of events that the lifecycle listener consumes.
   */
  function lifecycleEvent (overrides: Partial<{
    commandId: string;
    runId: number;
    phase: 'execute' | 'undo' | 'redo';
    replayable: boolean;
    completion: Promise<void> | undefined;
    args: Record<string, unknown>;
    failed: boolean;
  }> = {}): CommandLifecycleEvent {
    const {
      commandId = 'item.test', runId = ++nextRunId, phase = 'execute', replayable = true, completion,
      args = { value: 1 }, failed,
    } = overrides;

    return {
      runId,
      phase,
      command: {
        id: `cmd-${Math.random()}`,
        commandId,
        execute: vi.fn(),
        undo: vi.fn(),
        redo: vi.fn(),
        replay: { args, replayable },
        ...(completion ? { completion } : {}),
      },
      ...(failed ? { failed } : {}),
      ...(completion ? { rawCompletion: completion } : {}),
      mutations: [],
      completion: completion
        ? completion.then(() => ({ mutations: [], deferredMutations: [] }), () => ({ mutations: [], deferredMutations: [] }))
        : Promise.resolve({ mutations: [], deferredMutations: [] }),
    };
  }

  it('按生命周期 runId 刷新同一 Command 的对应轨迹，而不是最新阶段', () => {
    const source = createFakeSource();
    const buffer = new CommandTraceBuffer();
    const first = lifecycleEvent({ args: { phase: 'first' } });
    const second = lifecycleEvent({ args: { phase: 'second' } });

    second.command = first.command;
    buffer.attach(source);
    source.emit(first);
    first.command.replay = { args: { phase: 'second' }, replayable: true };
    source.emit(second);
    source.emitAfterExecute(first.command, first.runId, { args: { phase: 'first-final' }, replayable: true });

    expect(buffer.getRecentEntries().map(entry => entry.args)).toEqual([
      { phase: 'first-final' },
      { phase: 'second' },
    ]);
    buffer.dispose();
  });

  it('交互中 actionType 来自 commandService 或最近记录', () => {
    const source = createFakeSource();
    const buffer = new CommandTraceBuffer();

    buffer.attach(source);

    expect(buffer.getInteractionSnapshot()).toEqual({ active: false });
    source.emit(lifecycleEvent({ commandId: 'transform.move' }));
    source.isInInteraction = true;
    source.interactionCommandId = 'state.move';
    expect(buffer.getInteractionSnapshot()).toEqual({ active: true, actionType: 'state.move' });
    source.interactionCommandId = undefined;
    expect(buffer.getInteractionSnapshot()).toEqual({ active: true, actionType: 'transform.move' });
    source.isInInteraction = false;
    expect(buffer.getInteractionSnapshot().active).toBe(false);
    buffer.dispose();
  });

  it('detach 后不再接收事件，可重新接入新来源', () => {
    const source = createFakeSource();
    const buffer = new CommandTraceBuffer();
    const detach = buffer.attach(source);

    detach();
    source.emit(lifecycleEvent());
    expect(buffer.getRecentEntries()).toEqual([]);
    buffer.attach(source);
    source.emit(lifecycleEvent());
    expect(buffer.getRecentEntries()).toHaveLength(1);
    expect(source.onCommandLifecycle).toHaveBeenCalledTimes(2);
    buffer.dispose();
  });

  it('getRecentCommands 按轨迹时间倒序投影，traceIndex 表示与最新记录的距离', () => {
    const source = createFakeSource();
    const buffer = new CommandTraceBuffer();

    buffer.attach(source);

    source.emit(lifecycleEvent({ commandId: 'item.first', args: { step: 1 } }));
    source.emit(lifecycleEvent({ commandId: 'item.second', args: { step: 2 }, phase: 'undo' }));
    source.emit(lifecycleEvent({ commandId: 'item.third', args: { step: 3 }, replayable: false }));

    const snapshots = buffer.getRecentCommands(2);

    expect([...snapshots]).toEqual([
      { commandId: 'item.third', traceIndex: 0, params: {}, args: { step: 3 }, replayable: false },
      { commandId: 'item.second', traceIndex: 1, params: {}, args: { step: 2 }, replayable: true },
    ]);
    buffer.dispose();
  });

  it('getRecentCommands 保留 params 投影并在条目缺少 params 时降级为空对象', () => {
    const source = createFakeSource();
    const buffer = new CommandTraceBuffer();

    buffer.attach(source);
    const event = lifecycleEvent({ commandId: 'item.updated' });

    event.command.params = { itemId: 'item-42' };
    source.emit(event);

    expect(buffer.getRecentCommands(1)).toEqual([
      { commandId: 'item.updated', traceIndex: 0, params: { itemId: 'item-42' }, args: { value: 1 }, replayable: true },
    ]);
    buffer.dispose();
  });

  it('连续高频命令逐条保留参数，不再按时间窗口合并', () => {
    const source = createFakeSource();
    const buffer = new CommandTraceBuffer();

    buffer.attach(source);
    const deltas = Array.from({ length: 40 }, (_, index) => index % 2 === 0 ? 0.1 : -0.05);

    for (const delta of deltas) {
      source.emit(lifecycleEvent({ commandId: 'viewport.zoom', args: { zoomDelta: delta } }));
    }
    expect(buffer.getRecentEntries().map(entry => entry.args.zoomDelta)).toEqual(deltas);
    expect(buffer.getRecentEntries().every(entry => entry.replayable)).toBe(true);
    buffer.dispose();
  });

  it('返回快照与后续读取相互隔离', () => {
    const source = createFakeSource();
    const buffer = new CommandTraceBuffer();

    buffer.attach(source);
    const args = { imageUrl: 'https://example.com/image.png', nested: { preview: 'data:image/png;base64,AAAA' } };

    source.emit(lifecycleEvent({ args }));
    const snapshot = buffer.getRecentEntries();

    expect(snapshot[0].args).toEqual(args);
    (snapshot[0].args.nested as { preview: string }).preview = 'changed';
    expect(buffer.getRecentEntries()[0].args).toEqual(args);
    buffer.dispose();
  });

  it('dispose 注销来源监听，旧 completion 不再产生轨迹记录', async () => {
    const source = createFakeSource();
    const buffer = new CommandTraceBuffer();

    buffer.attach(source);
    let finish!: () => void;
    const completion = new Promise<void>(resolve => { finish = resolve; });

    source.emit(lifecycleEvent({ completion }));
    buffer.dispose();
    buffer.dispose();
    finish();
    await Promise.resolve();
    expect(source.listenerCount()).toBe(0);
    expect(buffer.size).toBe(0);
    source.emit(lifecycleEvent());
    expect(buffer.getRecentEntries()).toEqual([]);
  });
});
