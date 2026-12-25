/**
 * Batch state unit testing with CompositeCommand and CommandService
 *
 * Test coverage:
 * 1. CompositeCommand: execute forward / undo backward / redo forward
 * 2. CommandService.beginBatch/endBatch batching:
 *    - 0 child commands create no history entry.
 *    - 1. Subcommands are entered into history without wrapping in Composite.
 *    - Aggregate multiple sub-commands into a CompositeCommand.
 *    - record and execute participate in batch buffering.
 *    - cancelBatch discards the buffer.
 */
import { it, vi, expect, describe, beforeEach } from 'vitest';
import { CommandService, CompositeCommand } from '../../../../../src/core/command';
import type { Command } from '../../../../../src/core/command';
import { HistoryManager } from '../../../../../src/core/history';

/**
 * Create a command replacement that appends lifecycle calls to the shared log.
 * @param id Command ID.
 * @param callLog Log of lifecycle calls.
 */
function createMockCommand (id: string, callLog: string[]): Command {
  return {
    id: `${id}_1`,
    commandId: id,
    execute: vi.fn(() => callLog.push(`${id}:execute`)),
    undo: vi.fn(() => callLog.push(`${id}:undo`)),
    redo: vi.fn(() => callLog.push(`${id}:redo`)),
  };
}

describe('CompositeCommand', () => {
  it('嵌套批次按 player、store、skip 聚合，未声明的命令默认为 player', () => {
    const base = createMockCommand('custom', []);
    const skip: Command = { ...base, syncSource: 'skip' };
    const store: Command = { ...base, syncSource: 'store' };
    const group = (...children: Command[]) => new CompositeCommand({ children });

    expect(group(skip, skip).syncSource).toBe('skip');
    expect(group(group(skip, store), skip).syncSource).toBe('store');
    expect(group(store, group(skip, base)).syncSource).toBe('player');
  });

  it('execute 应正序执行所有子命令', () => {
    const callLog: string[] = [];
    const composite = new CompositeCommand({
      children: [createMockCommand('a', callLog), createMockCommand('b', callLog)],
    });

    composite.execute();

    expect(callLog).toEqual(['a:execute', 'b:execute']);
  });

  it('undo 应逆序撤销所有子命令', () => {
    const callLog: string[] = [];
    const composite = new CompositeCommand({
      children: [createMockCommand('a', callLog), createMockCommand('b', callLog)],
    });

    composite.undo();

    // Reverse the order: b is undone after a.
    expect(callLog).toEqual(['b:undo', 'a:undo']);
  });

  it('redo 应正序重做所有子命令', () => {
    const callLog: string[] = [];
    const composite = new CompositeCommand({
      children: [createMockCommand('a', callLog), createMockCommand('b', callLog)],
    });

    composite.redo();

    expect(callLog).toEqual(['a:redo', 'b:redo']);
  });

  it('size / isEmpty 应正确反映子命令数量', () => {
    const callLog: string[] = [];
    const empty = new CompositeCommand({ children: [] });
    const filled = new CompositeCommand({ children: [createMockCommand('a', callLog)] });

    expect(empty.isEmpty).toBe(true);
    expect(empty.size).toBe(0);
    expect(filled.isEmpty).toBe(false);
    expect(filled.size).toBe(1);
    expect(empty.isHistorical).toBe(false);
  });

  it('应支持自定义 commandId', () => {
    const composite = new CompositeCommand({ children: [], commandId: 'frame.setAutoLayout' });

    expect(composite.commandId).toBe('frame.setAutoLayout');
  });

  it('仅在至少一个子命令可入史时记录', () => {
    const callLog: string[] = [];
    const history = new HistoryManager();
    const service = new CommandService(history);
    const noOp = { ...createMockCommand('noop', callLog), isHistorical: false };
    const transient = { ...createMockCommand('transient', callLog), isHistorical: false };
    const emptyComposite = new CompositeCommand({ children: [noOp, transient] });
    const changedComposite = new CompositeCommand({
      children: [noOp, createMockCommand('changed', callLog)],
    });

    service.record(emptyComposite);
    expect(history.getHistory()).toHaveLength(0);

    service.record(changedComposite);
    expect(history.getHistory()).toEqual([changedComposite]);
  });

  it('child execute 失败时逆序回滚已执行 child', () => {
    const callLog: string[] = [];
    const first = createMockCommand('a', callLog);
    const second = createMockCommand('b', callLog);

    second.execute = vi.fn(() => {
      throw new Error('child failed');
    });
    const composite = new CompositeCommand({ children: [first, second] });

    expect(() => composite.execute()).toThrow('child failed');
    expect(callLog).toEqual(['a:execute', 'a:undo']);
  });

  it('completion 聚合 child，且不再聚合 Command 自报载荷', async () => {
    let resolve!: () => void;
    // eslint-disable-next-line promise/param-names
    const completion = new Promise<void>(done => {
      resolve = done;
    });
    const child = createMockCommand('a', []);

    child.completion = completion;
    const composite = new CompositeCommand({ children: [child] });

    composite.execute();
    const aggregateCompletion = composite.completion;
    let settled = false;

    void aggregateCompletion.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(aggregateCompletion).not.toBe(completion);

    resolve();
    await aggregateCompletion;
    expect(settled).toBe(true);
  });

  it('undo/redo 立即刷新 child completion', async () => {
    let resolveUndo!: () => void;
    const undoCompletion = new Promise<void>(resolve => {
      resolveUndo = resolve;
    });
    const child = createMockCommand('async-child', []);

    child.undo = vi.fn(() => {
      child.completion = undoCompletion;
    });
    child.redo = vi.fn(() => {
      child.completion = Promise.resolve();
    });
    const composite = new CompositeCommand({ children: [child] });

    composite.undo();
    let undoCompleted = false;

    void composite.completion.then(() => {
      undoCompleted = true;
    });
    await Promise.resolve();
    expect(undoCompleted).toBe(false);
    resolveUndo();
    await composite.completion;
    expect(undoCompleted).toBe(true);

    composite.redo();
    await expect(composite.completion).resolves.toBeUndefined();
  });
});

describe('CommandService 批量态', () => {
  let history: HistoryManager;
  let service: CommandService;

  beforeEach(() => {
    history = new HistoryManager();
    service = new CommandService(history);
  });

  it('endBatch 无子命令时不入历史', () => {
    service.beginBatch();
    service.endBatch();

    expect(history.canUndo()).toBe(false);
  });

  it('endBatch 单个子命令时直接入历史（不包裹 Composite）', () => {
    const callLog: string[] = [];
    const command = createMockCommand('a', callLog);

    service.beginBatch();
    service.record(command);
    const recorded = service.endBatch('frame.setAutoLayout');

    expect(recorded).toBe(command);
    expect(recorded?.commandId).toBe('a');
    expect(history.canUndo()).toBe(true);
  });

  it('endBatch 多个子命令时聚合为 CompositeCommand', () => {
    const callLog: string[] = [];

    service.beginBatch();
    service.record(createMockCommand('a', callLog));
    service.record(createMockCommand('b', callLog));
    const recorded = service.endBatch('frame.setAutoLayout');

    expect(recorded).toBeInstanceOf(CompositeCommand);
    expect(recorded?.commandId).toBe('frame.setAutoLayout');
    // undo an inverse-reversed command that should have been reversed in order
    history.undo();
    expect(callLog).toEqual(['b:undo', 'a:undo']);
  });

  it('execute 在批量态下也参与缓冲', () => {
    const callLog: string[] = [];

    service.registerCommand('a', () => createMockCommand('a', callLog));
    service.registerCommand('b', () => createMockCommand('b', callLog));

    service.beginBatch();
    service.execute('a', {});
    service.execute('b', {});
    const recorded = service.endBatch('combo');

    // execute immediately
    expect(callLog).toEqual(['a:execute', 'b:execute']);
    expect(recorded).toBeInstanceOf(CompositeCommand);
    // Only one history entry.
    history.undo();
    expect(history.canUndo()).toBe(false);
  });

  it('嵌套批次仅在最外层结束时聚合入史', () => {
    const callLog: string[] = [];

    service.beginBatch();
    service.record(createMockCommand('outer', callLog));
    service.beginBatch();
    service.record(createMockCommand('inner', callLog));

    expect(service.endBatch('inner.batch')).toBeUndefined();
    expect(service.isInBatch).toBe(true);
    expect(history.canUndo()).toBe(false);

    const recorded = service.endBatch('outer.batch');

    expect(recorded).toBeInstanceOf(CompositeCommand);
    expect(recorded?.commandId).toBe('outer.batch');
    expect(service.isInBatch).toBe(false);
    history.undo();
    expect(callLog).toEqual(['inner:undo', 'outer:undo']);
  });

  it('flush 会完整关闭所有嵌套批次', () => {
    service.beginBatch();
    service.beginBatch();
    service.record(createMockCommand('nested', []));

    service.flush();

    expect(service.isInBatch).toBe(false);
    expect(history.canUndo()).toBe(true);
  });

  it('cancelBatch 丢弃缓冲且不入历史', () => {
    const callLog: string[] = [];

    service.beginBatch();
    service.record(createMockCommand('a', callLog));
    service.cancelBatch();

    expect(history.canUndo()).toBe(false);
    expect(service.isInBatch).toBe(false);
  });

  it('批量态外 record 行为不变（直接入历史）', () => {
    const callLog: string[] = [];

    service.record(createMockCommand('a', callLog));

    expect(history.canUndo()).toBe(true);
  });

  it('全为非历史命令时不创建 Composite，但仍集中刷新一次', () => {
    const callLog: string[] = [];
    const afterExecute = vi.fn();

    service.setAfterExecute(afterExecute);
    const first = { ...createMockCommand('viewport.move', callLog), isHistorical: false };
    const second = { ...createMockCommand('video.play', callLog), isHistorical: false };

    service.beginBatch();
    service.record(first);
    service.record(second);
    const recorded = service.endBatch('non-historical');

    expect(recorded).toBeUndefined();
    expect(history.canUndo()).toBe(false);
    expect(afterExecute).toHaveBeenCalledOnce();
    expect(afterExecute).toHaveBeenCalledWith(second);
  });

  it('混合批次只记录历史命令，非历史命令不被 Composite 包裹', () => {
    const callLog: string[] = [];
    const transient = { ...createMockCommand('viewport.move', callLog), isHistorical: false };
    const historical = createMockCommand('item.update', callLog);

    service.beginBatch();
    service.record(transient);
    service.record(historical);
    const recorded = service.endBatch('mixed');

    expect(recorded).toBe(historical);
    history.undo();
    expect(callLog).toEqual(['item.update:undo']);
  });
});
