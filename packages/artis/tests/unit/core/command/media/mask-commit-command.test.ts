/**
 * MaskCommitCommand unit test
 */
import { it, vi, expect, describe } from 'vitest';
import { MaskCommitCommand } from '../../../../../src/core/command';

describe('MaskCommitCommand', () => {
  it('execute: 应应用新的 mask 笔画和贴图', () => {
    const applyMask = vi.fn();
    const newLines = [{ points: [[0, 0], [10, 10]] as [number, number][], brushSize: 5, isEraser: false }];
    const oldLines = [{ points: [[0, 0]] as [number, number][], brushSize: 5, isEraser: false }];
    const command = new MaskCommitCommand({
      newLines,
      oldLines,
      newTextureSnapshot: 'new-base64',
      oldTextureSnapshot: 'old-base64',
      applyMask,
    });

    command.execute();

    expect(applyMask).toHaveBeenCalledWith(newLines, 'new-base64');
  });

  it('undo: 应恢复到旧的 mask 笔画和贴图', () => {
    const applyMask = vi.fn();
    const newLines = [{ points: [[0, 0], [10, 10]] as [number, number][], brushSize: 5, isEraser: false }];
    const oldLines = [{ points: [[0, 0]] as [number, number][], brushSize: 5, isEraser: false }];
    const command = new MaskCommitCommand({
      newLines,
      oldLines,
      newTextureSnapshot: 'new-base64',
      oldTextureSnapshot: 'old-base64',
      applyMask,
    });

    command.execute();
    command.undo();

    expect(applyMask).toHaveBeenCalledWith(oldLines, 'old-base64');
  });

  it('redo: 应重新应用新的 mask 笔画和贴图', () => {
    const applyMask = vi.fn();
    const newLines = [{ points: [[0, 0], [10, 10]] as [number, number][], brushSize: 5, isEraser: false }];
    const oldLines = [{ points: [[0, 0]] as [number, number][], brushSize: 5, isEraser: false }];
    const command = new MaskCommitCommand({
      newLines,
      oldLines,
      newTextureSnapshot: 'new-base64',
      oldTextureSnapshot: 'old-base64',
      applyMask,
    });

    command.execute();
    command.undo();
    applyMask.mockClear();
    command.redo();

    expect(applyMask).toHaveBeenCalledWith(newLines, 'new-base64');
  });
});
