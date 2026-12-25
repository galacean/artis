/**
 * SceneSwitchCommand unit test
 */
import { it, vi, expect, describe } from 'vitest';
import { SceneSwitchCommand } from '../../../../../src/core/command';

describe('SceneSwitchCommand', () => {
  it('execute: 应切换到目标场景', async () => {
    const applySwitchScene = vi.fn(() => Promise.resolve());
    const command = new SceneSwitchCommand({
      targetIndex: 2,
      previousIndex: 0,
      applySwitchScene,
    });

    command.execute();
    await command.completion;

    expect(applySwitchScene).toHaveBeenCalledWith(2);
    expect(command.deferHistoryUntilCompletion).toBe(true);
  });

  it('undo: 应切回上一个场景', async () => {
    const applySwitchScene = vi.fn(() => Promise.resolve());
    const command = new SceneSwitchCommand({
      targetIndex: 2,
      previousIndex: 0,
      applySwitchScene,
    });

    command.undo();
    await command.completion;

    expect(applySwitchScene).toHaveBeenCalledWith(0);
  });

  it('redo: 应重新切换到目标场景', async () => {
    const applySwitchScene = vi.fn(() => Promise.resolve());
    const command = new SceneSwitchCommand({
      targetIndex: 2,
      previousIndex: 0,
      applySwitchScene,
    });

    command.execute();
    command.undo();
    applySwitchScene.mockClear();
    command.redo();
    await command.completion;

    expect(applySwitchScene).toHaveBeenCalledWith(2);
  });

  it('completion 保留场景加载失败，供命令服务阻止失败事务入史', async () => {
    const error = new Error('scene load failed');
    const command = new SceneSwitchCommand({
      targetIndex: 1,
      previousIndex: 0,
      applySwitchScene: () => Promise.reject(error),
    });

    command.execute();

    await expect(command.completion).rejects.toBe(error);
  });
});
