/**
 * Unit test for SpriteTextEditCommitCommand
 */
import { it, vi, expect, describe } from 'vitest';
import { SpriteTextEditCommitCommand } from '../../../../../src/core/command';

describe('SpriteTextEditCommitCommand', () => {
  it('execute: 应应用新的 SpriteText 信息', () => {
    const applyTextInfo = vi.fn();
    const newTextInfo = { text: 'New Text', fontSize: 36, fontFamily: 'Arial', color: [0, 0, 0, 1] as [number, number, number, number] };
    const oldTextInfo = { text: 'Old Text', fontSize: 24, fontFamily: 'Helvetica', color: [1, 1, 1, 1] as [number, number, number, number] };
    const command = new SpriteTextEditCommitCommand({
      itemId: 'sprite-text-1',
      newTextInfo,
      oldTextInfo,
      applyTextInfo,
    });

    command.execute();

    expect(applyTextInfo).toHaveBeenCalledWith('sprite-text-1', newTextInfo);
  });

  it('undo: 应恢复到旧的 SpriteText 信息', () => {
    const applyTextInfo = vi.fn();
    const newTextInfo = { text: 'New Text', fontSize: 36, fontFamily: 'Arial', color: [0, 0, 0, 1] as [number, number, number, number] };
    const oldTextInfo = { text: 'Old Text', fontSize: 24, fontFamily: 'Helvetica', color: [1, 1, 1, 1] as [number, number, number, number] };
    const command = new SpriteTextEditCommitCommand({
      itemId: 'sprite-text-1',
      newTextInfo,
      oldTextInfo,
      applyTextInfo,
    });

    command.execute();
    command.undo();

    expect(applyTextInfo).toHaveBeenCalledWith('sprite-text-1', oldTextInfo);
  });

  it('redo: 应重新应用新的 SpriteText 信息', () => {
    const applyTextInfo = vi.fn();
    const newTextInfo = { text: 'New Text', fontSize: 36, fontFamily: 'Arial', color: [0, 0, 0, 1] as [number, number, number, number] };
    const oldTextInfo = { text: 'Old Text', fontSize: 24, fontFamily: 'Helvetica', color: [1, 1, 1, 1] as [number, number, number, number] };
    const command = new SpriteTextEditCommitCommand({
      itemId: 'sprite-text-1',
      newTextInfo,
      oldTextInfo,
      applyTextInfo,
    });

    command.execute();
    command.undo();
    applyTextInfo.mockClear();
    command.redo();

    expect(applyTextInfo).toHaveBeenCalledWith('sprite-text-1', newTextInfo);
  });
});
