/**
 * ImageExpandCommitCommand unit test
 */
import { it, vi, expect, describe } from 'vitest';
import { ImageExpandCommitCommand } from '../../../../../src/core/command';

describe('ImageExpandCommitCommand', () => {
  it('execute: 应应用新的扩图包围盒', () => {
    const applyBox = vi.fn();
    const newBox = { x: -0.1, y: -0.1, width: 1.2, height: 1.2 };
    const oldBox = { x: 0, y: 0, width: 1, height: 1 };
    const command = new ImageExpandCommitCommand({
      newBox,
      oldBox,
      applyBox,
    });

    command.execute();

    expect(applyBox).toHaveBeenCalledWith(newBox);
  });

  it('undo: 应恢复到旧的扩图包围盒', () => {
    const applyBox = vi.fn();
    const newBox = { x: -0.1, y: -0.1, width: 1.2, height: 1.2 };
    const oldBox = { x: 0, y: 0, width: 1, height: 1 };
    const command = new ImageExpandCommitCommand({
      newBox,
      oldBox,
      applyBox,
    });

    command.execute();
    command.undo();

    expect(applyBox).toHaveBeenCalledWith(oldBox);
  });

  it('redo: 应重新应用新的扩图包围盒', () => {
    const applyBox = vi.fn();
    const newBox = { x: -0.1, y: -0.1, width: 1.2, height: 1.2 };
    const oldBox = { x: 0, y: 0, width: 1, height: 1 };
    const command = new ImageExpandCommitCommand({
      newBox,
      oldBox,
      applyBox,
    });

    command.execute();
    command.undo();
    applyBox.mockClear();
    command.redo();

    expect(applyBox).toHaveBeenCalledWith(newBox);
  });
});
