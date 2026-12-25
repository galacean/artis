/**
 * HistoryManager onChange event unit test
 *
 * All of push / pushSession / popSession / clear should trigger the setOnChange callback.
 * Make the UI (the left-bottom undo/redo buttons) respond to events and refresh when "record command", "isolate stack", and "clear" are performed.
 * refresh canUndo / canRedo. undo / redo maintains the existing notification behavior.
 */
import { it, vi, expect, describe, beforeEach } from 'vitest';
import { HistoryManager } from '../../../../src/core/history';
import type { Command } from '../../../../src/core/command';

/**
 * Create a minimal Command fixture that observes all lifecycle methods.
 * @param id Used for both the instance ID prefix and commandId
 */
function createMockCommand (id: string): Command {
  return {
    id: `${id}_1`,
    commandId: id,
    execute: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
  };
}

describe('HistoryManager - onChange 通知', () => {
  let history: HistoryManager;

  beforeEach(() => {
    history = new HistoryManager();
  });

  it('push 触发 onChange({type:"push", command})，canUndo 随之变 true（按钮据此亮起）', () => {
    const onChange = vi.fn();

    history.setOnChange(onChange);

    const cmd = createMockCommand('move.1');

    history.push(cmd);

    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith({ type: 'push', command: cmd });
    expect(history.canUndo()).toBe(true);
  });

  it('连续 push 多次，每次都触发一次 onChange（养栈即亮，非仅首末）', () => {
    const onChange = vi.fn();

    history.setOnChange(onChange);

    history.push(createMockCommand('move.1'));
    history.push(createMockCommand('move.2'));
    history.push(createMockCommand('move.3'));

    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it('pushSession / popSession 触发 onChange({type:"session"})，且仍触发 onSessionChange（向后兼容）', () => {
    const onChange = vi.fn();
    const onSessionChange = vi.fn();

    history.setOnChange(onChange);
    history.setOnSessionChange(onSessionChange);

    history.pushSession();
    expect(onChange).toHaveBeenLastCalledWith({ type: 'session' });
    expect(onSessionChange).toHaveBeenCalledTimes(1);

    history.popSession();
    expect(onChange).toHaveBeenLastCalledWith({ type: 'session' });
    expect(onSessionChange).toHaveBeenCalledTimes(2);
  });

  it('clear 触发 onChange({type:"clear"})，canUndo/canRedo 归零', () => {
    const onChange = vi.fn();

    history.setOnChange(onChange);
    history.push(createMockCommand('move.1'));
    onChange.mockClear();

    history.clear();

    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith({ type: 'clear' });
    expect(history.canUndo()).toBe(false);
    expect(history.canRedo()).toBe(false);
  });

  it('undo / redo 触发 onChange({type:"undo"|"redo", command})', () => {
    const onChange = vi.fn();

    history.setOnChange(onChange);
    const cmd = createMockCommand('move.1');

    history.push(cmd);
    onChange.mockClear();

    history.undo();
    expect(onChange).toHaveBeenLastCalledWith({ type: 'undo', command: cmd });

    history.redo();
    expect(onChange).toHaveBeenLastCalledWith({ type: 'redo', command: cmd });
  });

  it.each(['undo', 'redo'] as const)('%s 仅允许拦截器同步放行一次，跳过时保留游标', phase => {
    const cmd = createMockCommand('move');
    const changed = vi.fn();
    const inner = vi.fn();

    history.push(cmd);
    if (phase === 'redo') { history.undo(); }
    history.addOnChange(changed);
    const start = history.getCurrentIndex();
    let delayed!: () => void;
    const off = history.addCommandExecutionInterceptor((_phase, _command, next) => { delayed = next; });

    expect(history[phase]()).toBeUndefined();
    delayed();
    expect(cmd[phase]).not.toHaveBeenCalled();
    expect(history.getCurrentIndex()).toBe(start);
    expect(changed).not.toHaveBeenCalled();
    off();
    history.addCommandExecutionInterceptor((_phase, _command, next) => { next(); next(); });
    history.addCommandExecutionInterceptor((op, command, next) => { inner(op, command); next(); });
    expect(history[phase]()).toBe(cmd);
    expect(inner).toHaveBeenCalledExactlyOnceWith(phase, cmd);
    expect(cmd[phase]).toHaveBeenCalledOnce();
    expect(changed).toHaveBeenCalledExactlyOnceWith({ type: phase, command: cmd });
    expect(history.getCurrentIndex()).toBe(phase === 'undo' ? -1 : 0);
  });

  it('拦截器在命令成功后抛错，仍通知真实的历史变化', () => {
    const cmd = createMockCommand('move');
    const changed = vi.fn();

    history.push(cmd);
    history.addOnChange(changed);
    history.addCommandExecutionInterceptor((_phase, _command, next) => {
      next();
      throw new Error('after undo');
    });
    expect(() => history.undo()).toThrow('after undo');
    expect(history.canRedo()).toBe(true);
    expect(changed).toHaveBeenCalledExactlyOnceWith({ type: 'undo', command: cmd });
  });

  it('push 后 onChange 触发时机使 UI 能正确判定 canRedo（undo 后 push 覆盖 redo 分支）', () => {
    const onChange = vi.fn();

    history.setOnChange(onChange);
    history.push(createMockCommand('move.1'));
    history.push(createMockCommand('move.2'));
    history.undo(); // Go to 1, canRedo is true.
    expect(history.canRedo()).toBe(true);

    onChange.mockClear();
    history.push(createMockCommand('move.3')); // Cover the redo branch, set canRedo to false.

    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith({ type: 'push', command: expect.any(Object) });
    expect(history.canRedo()).toBe(false);
  });

  it('setOnChange 只替换兼容回调，不清除 addOnChange 订阅', () => {
    const first = vi.fn();
    const replacement = vi.fn();
    const subscriber = vi.fn();

    history.setOnChange(first);
    history.addOnChange(subscriber);
    history.setOnChange(replacement);

    history.push(createMockCommand('move.1'));

    expect(first).not.toHaveBeenCalled();
    expect(replacement).toHaveBeenCalledOnce();
    expect(subscriber).toHaveBeenCalledOnce();
  });

  it('单个 onChange 订阅抛错不会中断历史操作或后续订阅', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const subscriber = vi.fn();

    history.setOnChange(() => {
      throw new Error('listener failed');
    });
    history.addOnChange(subscriber);

    expect(() => history.push(createMockCommand('move.1'))).not.toThrow();
    expect(history.canUndo()).toBe(true);
    expect(subscriber).toHaveBeenCalledOnce();
    expect(consoleError).toHaveBeenCalledWith(
      '[HistoryManager] onChange listener failed:',
      expect.objectContaining({ message: 'listener failed' }),
    );
    consoleError.mockRestore();
  });
});

describe('HistoryManager 构造参数', () => {
  it.each([0, -1, 1.5, NaN, Infinity])('拒绝非法 maxLength=%s', maxLength => {
    expect(() => new HistoryManager(maxLength)).toThrow(RangeError);
  });

  it('接受正整数并严格限制历史长度', () => {
    const history = new HistoryManager(2);

    history.push(createMockCommand('first'));
    history.push(createMockCommand('second'));
    history.push(createMockCommand('third'));

    expect(history.getHistory().map(command => command.commandId)).toEqual(['second', 'third']);
    expect(history.getCurrentIndex()).toBe(1);
  });
});

describe('HistoryManager - undo/redo 错误事件', () => {
  it('undo 异常发 command-undo，且仍向调用方抛出', () => {
    const history = new HistoryManager();
    const original = new Error('undo failed');
    const command = createMockCommand('move.fail');

    vi.mocked(command.undo).mockImplementation(() => {
      throw original;
    });
    const onError = vi.fn();

    history.setErrorEventHandler(onError);
    history.push(command);

    expect(() => history.undo()).toThrow(original);
    expect(onError).toHaveBeenCalledWith(original, 'command-undo', { commandId: 'move.fail' });
  });

  it('redo 异常发 command-redo，且仍向调用方抛出', () => {
    const history = new HistoryManager();
    const original = new Error('redo failed');
    const command = createMockCommand('move.fail');
    const onError = vi.fn();

    history.setErrorEventHandler(onError);
    history.push(command);
    history.undo();
    vi.mocked(command.redo).mockImplementation(() => {
      throw original;
    });

    expect(() => history.redo()).toThrow(original);
    expect(onError).toHaveBeenCalledWith(original, 'command-redo', { commandId: 'move.fail' });
    expect(history.getCurrentIndex()).toBe(-1);
    expect(history.canRedo()).toBe(true);
  });

  it('错误事件内部再次探测失败历史时不递归发事件', () => {
    const history = new HistoryManager();
    const original = new Error('undo failed');
    const command = createMockCommand('move.fail');

    vi.mocked(command.undo).mockImplementation(() => {
      throw original;
    });
    const onError = vi.fn(() => {
      expect(() => history.undo()).toThrow(original);

      return undefined;
    });

    history.setErrorEventHandler(onError);
    history.push(command);

    expect(() => history.undo()).toThrow(original);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
