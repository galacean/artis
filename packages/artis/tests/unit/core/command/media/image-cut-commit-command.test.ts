/**
 * ImageCutCommitCommand unit test
 */
import { it, vi, expect, describe } from 'vitest';
import { ImageCutCommitCommand } from '../../../../../src/core/command';

describe('ImageCutCommitCommand', () => {
  it('execute: 应应用新的裁切包围盒', () => {
    const applyBox = vi.fn();
    const newBox = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
    const oldBox = { x: 0, y: 0, width: 1, height: 1 };
    const command = new ImageCutCommitCommand({
      newBox,
      oldBox,
      applyBox,
    });

    command.execute();

    expect(applyBox).toHaveBeenCalledWith(newBox);
  });

  it('undo: 应恢复到旧的裁切包围盒', () => {
    const applyBox = vi.fn();
    const newBox = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
    const oldBox = { x: 0, y: 0, width: 1, height: 1 };
    const command = new ImageCutCommitCommand({
      newBox,
      oldBox,
      applyBox,
    });

    command.execute();
    command.undo();

    expect(applyBox).toHaveBeenCalledWith(oldBox);
  });

  it('redo: 应重新应用新的裁切包围盒', () => {
    const applyBox = vi.fn();
    const newBox = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
    const oldBox = { x: 0, y: 0, width: 1, height: 1 };
    const command = new ImageCutCommitCommand({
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
