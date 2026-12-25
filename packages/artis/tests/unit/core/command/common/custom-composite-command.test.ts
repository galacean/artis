/**
 * Customize Composite Command Unit Tests
 *
 * Test goal: create a Command whose execute calls multiple real child Commands to complete
 * Perform a single operation that supports undo/redo for full history restoration.
 *
 * The difference between this file and composite-command.test.ts.
 * - Those tests use mock child commands recording call order without real data changes to verify CompositeCommand ordering;
 * - Here is a custom Command that is instantiated with two real framework Commands.
 *   (Combination of ItemUpdatePropertyCommand and SelectionSetCommand), each sub-command completes a data operation independently.
 *   The outer Command class unifies the execute / undo / redo sequence, ensuring that the store and selection states are fully restored.
 *
 * Arrange the convention (consistent with CompositeCommand):
 * - execute / redo: Sequential driver command (modify attribute first, then select new element)
 * - undo: Undoes the command by restoring the selection before restoring the properties, ensuring correct dependency relationships.
 */
import { it, vi, expect, describe, beforeEach } from 'vitest';
import { SelectionSetCommand, ItemUpdatePropertyCommand } from '../../../../../src/core/command';
import type { Command } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';
import type { ArtisItem, SpriteItem } from '../../../../../src/core/item';

/**
 * Create a sprite test element with an opacity property.
 * @param id Element ID.
 * @param opacity Initial transparency.
 */
function makeSpriteItem (id: string, opacity = 1): Partial<SpriteItem> {
  return {
    id,
    property: {
      position: [0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1],
      width: 100,
      height: 100,
      image: '',
      opacity,
    } as unknown as SpriteItem['property'],
  };
}

/**
 * Build a Store stub containing only the specified items.
 * @param items Store snapshot.
 */
function createMockStore (items: Partial<ArtisItem>[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/** Construct an ItemService placeholder that satisfies the attribute command signature. */
function createMockItemService (): ItemService {
  return {
    updateCustomItem: vi.fn(() => false),
    recordItemPropertyMutation: vi.fn(),
  } as unknown as ItemService;
}

/** Arrange the test command to include both transparency update and selection update. */
class SetOpacityAndSelectCommand implements Command {
  readonly id: string;
  readonly commandId = 'custom.setOpacityAndSelect';

  private updateOpacity: ItemUpdatePropertyCommand;
  private setSelection: SelectionSetCommand;

  /**
   * Save an instance of a one-time subcommand for composite operations.
   * @param args Execute commands in the order of their dependencies.
   */
  constructor (args: {
    /** Create a new real command with transparency changes (external new). */
    updateOpacity: ItemUpdatePropertyCommand;
    /** Create a new real command for the selection toggle (external new). */
    setSelection: SelectionSetCommand;
  }) {
    this.id = `custom.setOpacityAndSelect_${Date.now()}`;
    this.updateOpacity = args.updateOpacity;
    this.setSelection = args.setSelection;
  }

  /** Execute in ascending order: first modify the attribute, then select. */
  execute (): void {
    this.updateOpacity.execute();
    this.setSelection.execute();
  }

  /** Reverse the operation: restore selection first, then restore properties. */
  undo (): void {
    this.setSelection.undo();
    this.updateOpacity.undo();
  }

  /** Redo in forward order: update properties first, then select. */
  redo (): void {
    this.updateOpacity.redo();
    this.setSelection.redo();
  }
}

describe('自定义复合 Command（内部调用多个子 Command 完成操作 + undo/redo）', () => {
  let store: ArtisStore;
  let itemService: ItemService;
  let selectedIds: string[];
  /**
   * Set the replacement to a specified ID collection.
   * @param ids New district ID.
   */
  const applySelection = (ids: string[]) => {
    selectedIds = [...ids];
  };

  beforeEach(() => {
    store = createMockStore([makeSpriteItem('item-1', 1)]);
    itemService = createMockItemService();
    selectedIds = ['other'];
  });

  /**
   * Construct a subcommand with independent snapshots for a compound operation.
   * @param itemId Modify and select the element by ID.
   * @param newOpacity Set the transparency.
   * @param oldSelectedIds Take a snapshot of the selected area before proceeding.
   */
  function buildChildren (itemId: string, newOpacity: number, oldSelectedIds: string[]) {
    const updateOpacity = new ItemUpdatePropertyCommand({
      itemId,
      property: { opacity: newOpacity },
      store,
      itemService,
    });
    const setSelection = new SelectionSetCommand({
      newSelectedIds: [itemId],
      oldSelectedIds,
      applySelection,
    });

    return { updateOpacity, setSelection };
  }

  it('execute 正序驱动两个子命令：改透明度 + 选中', () => {
    const { updateOpacity, setSelection } = buildChildren('item-1', 0.5, selectedIds);
    const command = new SetOpacityAndSelectCommand({ updateOpacity, setSelection });

    command.execute();

    const item = store.items.find(i => i.id === 'item-1')!;

    expect((item.property as unknown as { opacity: number }).opacity).toBe(0.5);
    expect(selectedIds).toEqual(['item-1']);
  });

  it('undo 逆序还原：先恢复选区，再恢复透明度，整体回到初始状态', () => {
    const { updateOpacity, setSelection } = buildChildren('item-1', 0.5, ['other']);
    const command = new SetOpacityAndSelectCommand({ updateOpacity, setSelection });

    command.execute();
    command.undo();

    expect(selectedIds).toEqual(['other']);
    const item = store.items.find(i => i.id === 'item-1')!;

    expect((item.property as unknown as { opacity: number }).opacity).toBe(1);
  });

  it('redo 再次正序应用：属性与选区重新落到新值', () => {
    const { updateOpacity, setSelection } = buildChildren('item-1', 0.3, ['other']);
    const command = new SetOpacityAndSelectCommand({ updateOpacity, setSelection });

    command.execute();
    command.undo();
    command.redo();

    const item = store.items.find(i => i.id === 'item-1')!;

    expect((item.property as unknown as { opacity: number }).opacity).toBe(0.3);
    expect(selectedIds).toEqual(['item-1']);
  });

  it('undo 顺序正确：先 setSelection.undo 再 updateOpacity.undo（验证逆序编排）', () => {
    const calls: string[] = [];
    const { updateOpacity, setSelection } = buildChildren('item-1', 0.5, ['other']);
    const command = new SetOpacityAndSelectCommand({ updateOpacity, setSelection });

    command.execute();

    const undoSelection = vi.spyOn((command as unknown as { setSelection: { undo: () => void } }).setSelection, 'undo').mockImplementation(() => calls.push('selection:undo'));
    const undoOpacity = vi.spyOn((command as unknown as { updateOpacity: { undo: () => void } }).updateOpacity, 'undo').mockImplementation(() => calls.push('opacity:undo'));

    command.undo();

    expect(calls).toEqual(['selection:undo', 'opacity:undo']);
    undoSelection.mockRestore();
    undoOpacity.mockRestore();
  });

  it('execute/redo 顺序正确：先 updateOpacity 再 setSelection（验证正序编排）', () => {
    const calls: string[] = [];
    const { updateOpacity, setSelection } = buildChildren('item-1', 0.5, ['other']);
    const command = new SetOpacityAndSelectCommand({ updateOpacity, setSelection });

    const execOpacity = vi.spyOn((command as unknown as { updateOpacity: { execute: () => void } }).updateOpacity, 'execute').mockImplementation(() => calls.push('opacity:execute'));
    const execSelection = vi.spyOn((command as unknown as { setSelection: { execute: () => void } }).setSelection, 'execute').mockImplementation(() => calls.push('selection:execute'));
    const redoOpacity = vi.spyOn((command as unknown as { updateOpacity: { redo: () => void } }).updateOpacity, 'redo').mockImplementation(() => calls.push('opacity:redo'));
    const redoSelection = vi.spyOn((command as unknown as { setSelection: { redo: () => void } }).setSelection, 'redo').mockImplementation(() => calls.push('selection:redo'));

    command.execute();
    command.redo();

    expect(calls).toEqual([
      'opacity:execute', 'selection:execute',
      'opacity:redo', 'selection:redo',
    ]);
    execOpacity.mockRestore();
    execSelection.mockRestore();
    redoOpacity.mockRestore();
    redoSelection.mockRestore();
  });
});
