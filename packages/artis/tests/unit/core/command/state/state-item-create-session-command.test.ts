import { it, vi, expect, describe } from 'vitest';
import type { StateItemCreateSessionCommandArgs } from '../../../../../src/core/command/commands/state/state-item-create-session-command';
import { StateItemCreateSessionCommand } from '../../../../../src/core/command';
import type { StateMoveCommand, StateItemCreateCommand } from '../../../../../src/core/command';
import type { StateId } from '../../../../../src/core/state';
import type { BaseArtisEvents } from '../../../../../src/core/types/artis-events';
import { ItemCreateType } from '../../../../../src/shared';

type CommandFixture = {
  command: StateItemCreateSessionCommand;
  createStateCommand: StateItemCreateCommand;
  moveStateCommand: StateMoveCommand;
}

function createHarness () {
  const itemCreatedListeners = new Set<Parameters<StateItemCreateSessionCommandArgs['subscribeItemCreated']>[0]>();
  const stateChangeListeners = new Set<(stateId: StateId) => void>();
  const disposeListeners = new Set<() => void>();
  const scope: StateItemCreateSessionCommandArgs['scope'] = {};

  const createCommand = (options: {
    createType?: ItemCreateType;
    onActivate?: () => void;
  } = {}): CommandFixture => {
    const createStateCommand = {
      execute: vi.fn(() => options.onActivate?.()),
    } as unknown as StateItemCreateCommand;
    const moveStateCommand = {
      execute: vi.fn(),
    } as unknown as StateMoveCommand;
    const command = new StateItemCreateSessionCommand({
      createType: options.createType ?? ItemCreateType.TEXT,
      scope,
      subscribeItemCreated: listener => {
        itemCreatedListeners.add(listener);

        return () => itemCreatedListeners.delete(listener);
      },
      subscribeStateChange: listener => {
        stateChangeListeners.add(listener);

        return () => stateChangeListeners.delete(listener);
      },
      subscribeDispose: listener => {
        disposeListeners.add(listener);

        return () => disposeListeners.delete(listener);
      },
      createStateCommand,
      moveStateCommand,
    });

    return { command, createStateCommand, moveStateCommand };
  };

  return {
    scope,
    createCommand,
    emitCreated: (type: BaseArtisEvents['item.create'][0]['type'], id: string) => {
      for (const listener of [...itemCreatedListeners]) {
        listener({ type, id });
      }
    },
    emitState: (stateId: StateId) => {
      for (const listener of [...stateChangeListeners]) {
        listener(stateId);
      }
    },
    emitDispose: () => {
      for (const listener of [...disposeListeners]) {
        listener();
      }
    },
    listenerCounts: () => ({
      itemCreated: itemCreatedListeners.size,
      stateChange: stateChangeListeners.size,
      dispose: disposeListeners.size,
    }),
  };
}

describe('StateItemCreateSessionCommand', () => {
  it('在激活前完成订阅，并将匹配创建结果与 completion 一并结算', async () => {
    const harness = createHarness();
    const fixture = harness.createCommand({
      onActivate: () => harness.emitCreated(ItemCreateType.TEXT, 'text-1'),
    });

    fixture.command.execute();
    const result = await fixture.command.result;

    await fixture.command.completion;

    expect(result).toEqual({ status: 'created', itemId: 'text-1' });
    expect(fixture.command.createdId).toBe('text-1');
    expect(fixture.command.createdIds).toEqual(['text-1']);
    expect(fixture.moveStateCommand.execute).toHaveBeenCalledOnce();
    expect(harness.listenerCounts()).toEqual({
      itemCreated: 0,
      stateChange: 0,
      dispose: 0,
    });
    expect(harness.scope.active).toBeUndefined();
  });

  it.each([ItemCreateType.FRAME] as const)('忽略不匹配类型 %s，工具切换时以 cancelled 结算并清理监听', async type => {
    const harness = createHarness();
    const fixture = harness.createCommand();

    fixture.command.execute();

    harness.emitCreated(type, 'other-item');
    expect(fixture.moveStateCommand.execute).not.toHaveBeenCalled();
    harness.emitState('move');

    await expect(fixture.command.result).resolves.toEqual({
      status: 'cancelled',
      reason: 'tool-switch',
    });
    await expect(fixture.command.completion).resolves.toBeUndefined();
    expect(fixture.command.createdIds).toEqual([]);
    expect(harness.listenerCounts()).toEqual({
      itemCreated: 0,
      stateChange: 0,
      dispose: 0,
    });
  });

  it('cancel/undo 显式取消并进入 move；redo 可发起新请求', async () => {
    const harness = createHarness();
    const fixture = harness.createCommand();

    fixture.command.execute();
    fixture.command.cancel();

    await expect(fixture.command.result).resolves.toEqual({
      status: 'cancelled',
      reason: 'explicit',
    });
    expect(fixture.moveStateCommand.execute).toHaveBeenCalledTimes(1);

    fixture.command.redo();
    harness.emitCreated(ItemCreateType.TEXT, 'text-2');
    await expect(fixture.command.result).resolves.toEqual({ status: 'created', itemId: 'text-2' });
    expect(fixture.createStateCommand.execute).toHaveBeenCalledTimes(2);
    expect(fixture.moveStateCommand.execute).toHaveBeenCalledTimes(2);
  });

  it('Artis dispose 会让活动 Command 以 dispose 原因结算', async () => {
    const harness = createHarness();
    const fixture = harness.createCommand();

    fixture.command.execute();
    harness.emitDispose();

    await expect(fixture.command.result).resolves.toEqual({
      status: 'cancelled',
      reason: 'dispose',
    });
    await expect(fixture.command.completion).resolves.toBeUndefined();
    expect(fixture.moveStateCommand.execute).not.toHaveBeenCalled();
    expect(harness.scope.active).toBeUndefined();
  });

  it('同一实例的新请求显式取消旧请求，并只保留新 Command 的监听', async () => {
    const harness = createHarness();
    const first = harness.createCommand({ createType: ItemCreateType.TEXT });
    const second = harness.createCommand({ createType: ItemCreateType.FRAME });

    first.command.execute();
    const firstResult = first.command.result;

    second.command.execute();

    await expect(firstResult).resolves.toEqual({
      status: 'cancelled',
      reason: 'explicit',
    });
    expect(first.moveStateCommand.execute).toHaveBeenCalledOnce();
    expect(harness.scope.active).toBe(second.command);
    expect(harness.listenerCounts()).toEqual({
      itemCreated: 1,
      stateChange: 1,
      dispose: 1,
    });

    harness.emitCreated(ItemCreateType.FRAME, 'frame-2');
    await expect(second.command.result).resolves.toEqual({
      status: 'created',
      itemId: 'frame-2',
    });
  });

  it('创建态激活失败仍结算当前请求并释放实例活动槽', async () => {
    const harness = createHarness();
    const error = new Error('activate failed');
    const fixture = harness.createCommand({
      onActivate: () => {
        throw error;
      },
    });

    expect(() => fixture.command.execute()).toThrow(error);

    await expect(fixture.command.result).resolves.toEqual({
      status: 'cancelled',
      reason: 'explicit',
    });
    expect(fixture.moveStateCommand.execute).not.toHaveBeenCalled();
    expect(harness.scope.active).toBeUndefined();
    expect(harness.listenerCounts()).toEqual({
      itemCreated: 0,
      stateChange: 0,
      dispose: 0,
    });
  });
});
