import { describe, expect, it, vi } from 'vitest';
import { CommandService } from '../../../../src/core/command';
import type { Command } from '../../../../src/core/command';
import { HistoryManager } from '../../../../src/core/history';

type StepArgs = { value: number; fail?: boolean; failUndo?: boolean; failRedo?: boolean }

/** Use the mock factory parameters and invalid ID to validate runtime transaction behavior. */
type RuntimePlanService = Omit<CommandService, 'executePlan'> & {
  executePlan(steps: readonly { commandId: string; args: unknown }[]): ReturnType<CommandService['executePlan']>;
}

function setup () {
  const state = { value: 0 };
  const calls: string[] = [];
  const history = new HistoryManager();
  const service: RuntimePlanService = new CommandService(history);
  const afterExecute = vi.fn();

  service.setAfterExecute(afterExecute);
  for (const registeredId of ['transform.move', 'item.reorder']) {
    const commandId: string = registeredId;

    service.registerCommand(commandId, (args: StepArgs) => {
      const previous = state.value;
      const command: Command = {
        id: `${commandId}-${args.value}`,
        commandId,
        syncSource: commandId === 'transform.move' ? 'store' : 'skip',
        execute: () => {
          calls.push(`execute:${args.value}`);
          state.value = args.value;
          if (args.fail) {
            throw new Error('step failed');
          }
        },
        undo: () => {
          calls.push(`undo:${args.value}`);
          if (args.failUndo) {
            throw new Error('undo failed');
          }
          state.value = previous;
        },
        redo: () => {
          calls.push(`redo:${args.value}`);
          state.value = args.value;
          if (args.failRedo) {
            throw new Error('redo failed');
          }
        },
      };

      return command;
    });
  }

  return { service, history, state, calls, afterExecute };
}

describe('CommandService.executePlan', () => {
  it('runs sequentially and records one undoable history entry', () => {
    const { service, history, state, calls, afterExecute } = setup();
    const plan = service.executePlan([
      { commandId: 'transform.move', args: { value: 1 } },
      { commandId: 'item.reorder', args: { value: 2 } },
    ]);

    expect(state.value).toBe(2);
    expect(calls).toEqual(['execute:1', 'execute:2']);
    expect(plan.children).toHaveLength(2);
    expect(afterExecute).toHaveBeenCalledTimes(1);
    expect(afterExecute).toHaveBeenCalledWith(expect.objectContaining({ syncSource: 'store' }));
    expect(history.canUndo()).toBe(true);
    history.undo();
    expect(state.value).toBe(0);
    expect(calls.slice(-2)).toEqual(['undo:2', 'undo:1']);
    expect(history.canUndo()).toBe(false);
    history.redo();
    expect(state.value).toBe(2);
  });

  it('rolls back a partially applied child and its predecessors without history', () => {
    const { service, history, state, calls, afterExecute } = setup();

    expect(() => service.executePlan([
      { commandId: 'transform.move', args: { value: 1 } },
      { commandId: 'item.reorder', args: { value: 2, fail: true } },
    ])).toThrow('step failed');
    expect(calls).toEqual(['execute:1', 'execute:2', 'undo:2', 'undo:1']);
    expect(state.value).toBe(0);
    expect(history.canUndo()).toBe(false);
    expect(afterExecute).not.toHaveBeenCalled();
  });

  it('recovers an interrupted undo without moving the history pointer', () => {
    const { service, history, state, calls } = setup();

    service.executePlan([
      { commandId: 'transform.move', args: { value: 1, failUndo: true } },
      { commandId: 'item.reorder', args: { value: 2 } },
    ]);
    expect(() => history.undo()).toThrow('undo failed');
    expect(state.value).toBe(2);
    expect(history.canUndo()).toBe(true);
    expect(history.canRedo()).toBe(false);
    expect(calls.slice(-4)).toEqual(['undo:2', 'undo:1', 'redo:1', 'redo:2']);
  });

  it('rolls back an interrupted redo without moving the history pointer', () => {
    const { service, history, state } = setup();

    service.executePlan([
      { commandId: 'transform.move', args: { value: 1 } },
      { commandId: 'item.reorder', args: { value: 2, failRedo: true } },
    ]);
    history.undo();
    expect(() => history.redo()).toThrow('redo failed');
    expect(state.value).toBe(0);
    expect(history.canUndo()).toBe(false);
    expect(history.canRedo()).toBe(true);
  });

  it('rolls back when a later guard rejects and reports rollback failure explicitly', () => {
    const { service, state, history } = setup();

    service.setCommandGuard((_id, args) => {
      if ((args as StepArgs).value === 2) {
        throw new Error('guard rejected');
      }
    });
    expect(() => service.executePlan([
      { commandId: 'transform.move', args: { value: 1 } },
      { commandId: 'item.reorder', args: { value: 2 } },
    ])).toThrow('guard rejected');
    expect(state.value).toBe(0);
    expect(history.canUndo()).toBe(false);

    expect(() => service.executePlan([
      { commandId: 'transform.move', args: { value: 1, failUndo: true } },
      { commandId: 'item.reorder', args: { value: 2 } },
    ])).toThrow(AggregateError);
    expect(state.value).toBe(1);
    expect(history.canUndo()).toBe(false);
  });

  it('exposes only registered atomic commands and rejects unsupported plans', () => {
    const { service } = setup();

    expect(service.getAtomicPlanCommands()).toEqual(['transform.move', 'item.reorder']);
    expect(() => service.executePlan([
      { commandId: 'transform.move', args: { value: 1 } },
      { commandId: 'asset.import', args: {} },
    ])).toThrow('registered synchronous commands');
  });

  it('exposes newly supported synchronous structural commands when registered', () => {
    const { service, state } = setup();

    for (const commandId of ['item.group', 'item.ungroup', 'frame.moveOut', 'frame.layoutMode']) {
      service.registerCommand(commandId, (args: StepArgs) => ({
        id: `${commandId}-${args.value}`,
        commandId,
        execute: () => {
          state.value = args.value;
        },
        undo: () => {
          state.value = 0;
        },
        redo: () => {
          state.value = args.value;
        },
      }));
    }
    expect(service.getAtomicPlanCommands()).toEqual([
      'transform.move', 'item.reorder', 'item.group', 'item.ungroup', 'frame.moveOut', 'frame.layoutMode',
    ]);
    service.executePlan([
      { commandId: 'item.group', args: { value: 1 } },
      { commandId: 'frame.layoutMode', args: { value: 2 } },
    ]);
    expect(state.value).toBe(2);
  });
});
