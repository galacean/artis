/**
 * VideoPlayCommand unit tests
 */
import { it, vi, expect, describe } from 'vitest';
import { VideoPlayCommand } from '../../../../../src/core/command';

describe('VideoPlayCommand', () => {
  it('声明为非历史命令', () => {
    const command = new VideoPlayCommand({ itemId: 'video-1', applyPlay: vi.fn() });

    expect(command.isHistorical).toBe(false);
  });

  it('execute: 应触发指定视频元素的播放', () => {
    const applyPlay = vi.fn();
    const command = new VideoPlayCommand({
      itemId: 'video-1',
      applyPlay,
    });

    command.execute();

    expect(applyPlay).toHaveBeenCalledWith('video-1');
  });

  it('undo: 应为空操作（播放行为无需撤销）', () => {
    const applyPlay = vi.fn();
    const command = new VideoPlayCommand({
      itemId: 'video-1',
      applyPlay,
    });

    command.undo();

    expect(applyPlay).not.toHaveBeenCalled();
  });

  it('redo: 应为空操作（播放行为无需重做）', () => {
    const applyPlay = vi.fn();
    const command = new VideoPlayCommand({
      itemId: 'video-1',
      applyPlay,
    });

    command.redo();

    expect(applyPlay).not.toHaveBeenCalled();
  });
});
