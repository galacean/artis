/**
 * HistoryManager stack isolation (session) unit tests
 *
 * Verify the isolated semantic of History stack for independent functions (Image Cropping / Border Expansion / Precise Text Editing / Masking)
 * 1. pushSession suspends the main stack and provides a clean empty stack.
 * 2. Independent functionality within the undo/redo stack can only operate on the current Command; they cannot revert to the operations performed before entering the main stack.
 * 3. popSession discards the independent feature substack and restores the main stack unchanged, including currentIndex.
 * 4. Nested / Directives scenario (Independent function → Independent function) with separate empty stacks
 * 5. clear synchronously clears the session stack.
 * 6. "Trigger the `onSessionChange` notification when a session is switched."
 */
import { it, vi, expect, describe, beforeEach } from 'vitest';
import { HistoryManager } from '../../../../src/core/history';
import type { Command } from '../../../../src/core/command';

/**
 * Create a minimal `Command` fixture for observable `execute`, `undo`, and `redo` calls.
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

describe('HistoryManager - 栈隔离 session', () => {
  let history: HistoryManager;

  beforeEach(() => {
    history = new HistoryManager();
  });

  it('pushSession 后活动栈为空，且不影响挂起的主栈', () => {
    const move1 = createMockCommand('move.1');
    const move2 = createMockCommand('move.2');

    history.push(move1);
    history.push(move2);
    expect(history.canUndo()).toBe(true);
    expect(history.getHistory()).toHaveLength(2);

    history.pushSession();

    expect(history.inSession).toBe(true);
    expect(history.getHistory()).toHaveLength(0);
    expect(history.canUndo()).toBe(false);
    expect(history.canRedo()).toBe(false);
  });

  it('独立功能子栈内 undo 只撤自己的 Command，撤不到主栈', () => {
    const move1 = createMockCommand('move.1');

    history.push(move1);
    history.pushSession();

    const cut1 = createMockCommand('imageCut.commit');

    history.push(cut1);
    expect(history.canUndo()).toBe(true);

    history.undo();

    expect(cut1.undo).toHaveBeenCalledTimes(1);
    // Do not touch move1 in the main stack.

    expect(move1.undo).not.toHaveBeenCalled();
    // The child stack is empty, unable to undo to the main stack.
    expect(history.canUndo()).toBe(false);
  });

  it('popSession 丢弃子栈并原样还原主栈（含 currentIndex）', () => {
    const move1 = createMockCommand('move.1');
    const move2 = createMockCommand('move.2');

    history.push(move1);
    history.push(move2);
    history.undo(); // currentIndex is set to 0 (move1).
    expect(history.getCurrentIndex()).toBe(0);

    history.pushSession();
    const cut1 = createMockCommand('imageCut.commit');

    history.push(cut1);

    history.popSession();

    expect(history.inSession).toBe(false);
    // Restore the main stack exactly as it was: 2 commands, currentIndex remains 0.
    expect(history.getHistory()).toHaveLength(2);
    expect(history.getCurrentIndex()).toBe(0);
    // After restoring, you can redo the move2 operation.
    expect(history.canRedo()).toBe(true);
    history.redo();

    expect(move2.redo).toHaveBeenCalledTimes(1);
  });

  it('独立功能切回后业务方补的 Command 归属还原后的主栈', () => {
    const move1 = createMockCommand('move.1');

    history.push(move1);

    history.pushSession();
    history.push(createMockCommand('imageCut.commit'));
    history.popSession();

    // simulate rolling back `move` after performing business logic.
    const commit = createMockCommand('sprite.setSource');

    history.push(commit);

    expect(history.getHistory()).toEqual([move1, commit]);
    expect(history.getCurrentIndex()).toBe(1);
  });

  it('独立功能 → 独立功能 直切：pop 再 push，各自独立空栈', () => {
    const move1 = createMockCommand('move.1');

    history.push(move1);

    // The operation sequence is: move → imageCut
    history.pushSession();
    history.push(createMockCommand('imageCut.commit'));

    // imageCut → imageExpand; (pop the stack and restore the move, then push the expanded image onto the stack)
    history.popSession();
    history.pushSession();

    expect(history.getHistory()).toHaveLength(0);
    expect(history.canUndo()).toBe(false);

    // The operation sequence is: imageExpand → move.
    history.popSession();
    expect(history.getHistory()).toEqual([move1]);
    expect(history.inSession).toBe(false);
  });

  it('popSession 无挂起快照时为 no-op', () => {
    const move1 = createMockCommand('move.1');

    history.push(move1);

    history.popSession();

    expect(history.getHistory()).toEqual([move1]);
    expect(history.inSession).toBe(false);
  });

  it('clear 同步清空 session 栈', () => {
    history.push(createMockCommand('move.1'));
    history.pushSession();
    history.push(createMockCommand('imageCut.commit'));

    history.clear();

    expect(history.inSession).toBe(false);
    expect(history.getHistory()).toHaveLength(0);
    expect(history.getCurrentIndex()).toBe(-1);
  });

  it('pushSession / popSession 触发 onSessionChange 通知', () => {
    const onSessionChange = vi.fn();

    history.setOnSessionChange(onSessionChange);

    history.pushSession();
    expect(onSessionChange).toHaveBeenCalledTimes(1);

    history.popSession();
    expect(onSessionChange).toHaveBeenCalledTimes(2);
  });

  it('onSessionChange 抛错不阻断会话切换和历史通知', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onChange = vi.fn();

    history.setOnSessionChange(() => {
      throw new Error('session listener failed');
    });
    history.addOnChange(onChange);

    expect(() => history.pushSession()).not.toThrow();

    expect(history.inSession).toBe(true);
    expect(onChange).toHaveBeenCalledWith({ type: 'session' });
    expect(consoleError).toHaveBeenCalledWith(
      '[HistoryManager] onSessionChange listener failed:',
      expect.objectContaining({ message: 'session listener failed' }),
    );
    consoleError.mockRestore();
  });
});
