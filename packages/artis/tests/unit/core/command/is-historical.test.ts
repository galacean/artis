/**
 * Command.isHistorical unit test
 *
 * Verify that the Command is not executed by CommandService.execute when `isHistorical=false`.
 * (history.canUndo() is false and getHistory() is empty). Determine if the action is performed at the pushToHistory throat.
 * Use case-driven: Silent resource hot replacement `item.replaceSource` does not meet the core requirement.
 */
import { it, expect, describe } from 'vitest';
import { CommandService } from '../../../../src/core/command';
import type { ItemReplaceSourceCommand, ItemTransformCommand } from '../../../../src/core/command';
import { HistoryManager } from '../../../../src/core/history/history-manager';
import type { Command } from '../../../../src/core/command/types';

/** Create a `CommandService` with an `HistoryManager` fixture that is enabled. */
function makeService (): { service: CommandService; history: HistoryManager } {
  const history = new HistoryManager(100, true);

  return { service: new CommandService(history), history };
}

describe('Command.isHistorical - 不入历史栈', () => {
  it('isHistorical=false 的命令 execute 后不入 History(history.canUndo 仍为 false)', () => {
    const { service, history } = makeService();
    const marker = { ran: false };

    service.registerCommand('item.replaceSource', (() => {
      const cmd: Command = {
        id: 'item.replaceSource-1',
        commandId: 'item.replaceSource',
        isHistorical: false,
        execute: () => {
          marker.ran = true;
        },
        undo: () => { },
        redo: () => { },
      };

      return cmd as ItemReplaceSourceCommand;
    }));

    service.execute('item.replaceSource', { itemId: 'X', newUrl: 'next.png' });

    expect(marker.ran).toBe(true); // "execute is indeed executed."
    expect(history.canUndo()).toBe(false); // but not enter History
    expect(history.getHistory()).toHaveLength(0);
  });

  it('isHistorical 缺省(=true) 的命令 execute 后入 History(history.canUndo 为 true)', () => {
    const { service, history } = makeService();

    service.registerCommand('item.transform', (() => {
      const cmd: Command = {
        id: 'item.transform-1',
        commandId: 'item.transform',
        execute: () => { },
        undo: () => { },
        redo: () => { },
      };

      return cmd as ItemTransformCommand;
    }));

    service.execute('item.transform', { itemId: 'X', newTransform: {} });

    expect(history.canUndo()).toBe(true); // The default value must be retained in history.
    expect(history.getHistory()).toHaveLength(1);
  });
});
