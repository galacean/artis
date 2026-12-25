/**
 * Unit tests for SelectionSetCommand and undoable selection changes.
 *
 * Coverage:
 * 1. SelectionSetCommand: execute, undo, redo - Correct zone switching
 * 2. merge: Combine selections into a single line, preserving old and new.
 * 3. endaction timing: read the old value from the authoritative selection source before writing the new selection,
 *    so temporary UI state cannot contaminate the undo baseline.
 * 4. Identical selections create no Command, avoiding meaningless history.
 */
import { it, vi, expect, describe } from 'vitest';
import { SelectionSetCommand } from '../../../../../src/core/command';

describe('SelectionSetCommand', () => {
  it('execute / undo / redo 正确切换选区', () => {
    const applied: string[][] = [];
    const command = new SelectionSetCommand({
      newSelectedIds: ['b'],
      oldSelectedIds: ['a'],
      applySelection: ids => {
        applied.push([...ids]);
      },
    });

    command.execute();
    expect(applied.at(-1)).toEqual(['b']);

    command.undo();
    expect(applied.at(-1)).toEqual(['a']);

    command.redo();
    expect(applied.at(-1)).toEqual(['b']);
  });

  it('merge 连续选中：保留最初 old，更新为最新 new', () => {
    const applied: string[][] = [];
    /**
     * Take a full snapshot of the selected area for the command application.
     * @param ids The ID of the selected item in the current command.
     */
    const apply = (ids: string[]) => {
      applied.push([...ids]);
    };

    const first = new SelectionSetCommand({ newSelectedIds: ['b'], oldSelectedIds: ['a'], applySelection: apply });
    const second = new SelectionSetCommand({ newSelectedIds: ['c'], oldSelectedIds: ['b'], applySelection: apply });

    expect(first.merge(second)).toBe(true);

    first.execute();
    expect(applied.at(-1)).toEqual(['c']);
    first.undo();
    expect(applied.at(-1)).toEqual(['a']);
  });

  it('merge 非同类 Command 返回 false', () => {
    const command = new SelectionSetCommand({ newSelectedIds: ['b'], oldSelectedIds: ['a'], applySelection: () => {} });
    const other = { id: 'x', commandId: 'other', execute: () => {}, undo: () => {}, redo: () => {} };

    expect(command.merge(other)).toBe(false);
  });
});

describe('选区 endaction 取值时序（修复点回归）', () => {
  /**
   * Read the old authoritative selection before committing the new selection to verify that live UI state cannot contaminate undo baselines.
   * @param authoritativeSelectedIds Container that can be updated by command callbacks.
   * @param newIds The ID selected by the user for the final interaction is the one.
   * @param record Collect history of generated commands callbacks.
   */
  function simulateEndaction (
    authoritativeSelectedIds: { value: string[] },
    newIds: string[],
    record: (cmd: SelectionSetCommand) => void,
  ): void {
    // Read the old value before writing the new selection to obtain a stable undo baseline.
    const oldIds = [...authoritativeSelectedIds.value];

    authoritativeSelectedIds.value = [...newIds];

    const isSame = oldIds.length === newIds.length && oldIds.every(id => newIds.includes(id));

    if (isSame) {
      return;
    }
    record(new SelectionSetCommand({
      newSelectedIds: [...newIds],
      oldSelectedIds: [...oldIds],
      applySelection: ids => {
        authoritativeSelectedIds.value = [...ids];
      },
    }));
  }

  it('点选切换选区：undo 能回到上一次选区（旧值取自权威源，非脏值）', () => {
    const selected = { value: ['a'] };
    const record = vi.fn();

    simulateEndaction(selected, ['b'], record);

    expect(record).toHaveBeenCalledTimes(1);
    const command = record.mock.calls[0][0] as SelectionSetCommand;

    expect(selected.value).toEqual(['b']);

    command.undo();
    expect(selected.value).toEqual(['a']);
  });

  it('框选只在结束记录一次：多次 action 同步后单次 endaction 仅一条 Command', () => {
    const selected = { value: [] as string[] };
    const record = vi.fn();

    // During marquee dragging, synchronize temporary UI only; record history once on completion.
    selected.value = ['a'];
    selected.value = ['a', 'b'];
    selected.value = ['a', 'b', 'c'];
    // The authoritative source maintains a snapshot before the drag, serving as the baseline for undo operations.
    const beforeFrameSelect = { value: [] as string[] };

    simulateEndaction(beforeFrameSelect, ['a', 'b', 'c'], record);

    expect(record).toHaveBeenCalledTimes(1);
  });

  it('相同选区不产生 Command', () => {
    const selected = { value: ['a', 'b'] };
    const record = vi.fn();

    simulateEndaction(selected, ['b', 'a'], record); // The order does not matter, but the collection is the same.

    expect(record).not.toHaveBeenCalled();
  });

  it('undo 后再次选中：旧值仍取自权威源，不会因本地基线过期而错乱', () => {
    const selected = { value: ['a'] };
    const records: SelectionSetCommand[] = [];
    /**
     * Save the selection in the order of generation, so that explicit undo can be triggered by use cases.
     * @param cmd The command generated during the current interaction for the selection area.
     */
    const record = (cmd: SelectionSetCommand) => {
      records.push(cmd);
    };

    simulateEndaction(selected, ['b'], record); // a -> b
    records[0].undo(); // Go back to `a` (synchronized from the authoritative source to `a`).
    expect(selected.value).toEqual(['a']);

    simulateEndaction(selected, ['c'], record); // Select again with the old value being a (the authoritative source), not the expired b.

    expect(records[1].undo).toBeDefined();
    records[1].undo();
    expect(selected.value).toEqual(['a']);
  });
});
