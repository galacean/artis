/**
 * ViewportMoveCommand unit test
 */
import { it, vi, expect, describe } from 'vitest';
import { ViewportMoveCommand } from '../../../../../src/core/command';

describe('ViewportMoveCommand', () => {
  it('execute: 应按 delta 平移视图', () => {
    const applyMove = vi.fn();
    const command = new ViewportMoveCommand({
      deltaX: 100,
      deltaY: -50,
      applyMove,
    });

    command.execute();

    expect(applyMove).toHaveBeenCalledWith(100, -50);
  });

  it('undo: 应为空操作（视口操作无需撤销）', () => {
    const applyMove = vi.fn();
    const command = new ViewportMoveCommand({
      deltaX: 100,
      deltaY: -50,
      applyMove,
    });

    command.undo();

    expect(applyMove).not.toHaveBeenCalled();
  });

  it('redo: 应为空操作（视口操作无需重做）', () => {
    const applyMove = vi.fn();
    const command = new ViewportMoveCommand({
      deltaX: 100,
      deltaY: -50,
      applyMove,
    });

    command.redo();

    expect(applyMove).not.toHaveBeenCalled();
  });
});
