/**
 * ItemUngroupCommand Unit Test
 *
 * undo by calling createItemCore to synchronize the true ID of the item back to groupId.
 * redundo delete the ID of the last captured real event.
 */
import { it, vi, expect, describe } from 'vitest';
import { CommandService, ItemUngroupCommand } from '../../../../../src/core/command';
import { HistoryManager } from '../../../../../src/core/history';
import type { ItemService } from '../../../../../src/core/service';
import type { ItemSchema, GroupItemSchema } from '../../../../../src/core/types';
import { ArtisItemType } from '../../../../../src/core/item';
import type { LayoutInfo } from '../../../../../src/shared';

/**
 * undo the command passed to the `createItemCore` when reconstructing:
 * The ID is fixed by snapshots (i.e., the original Group's ID), allowing for safe assertions about the structure.
 */
type IdentifiedGroupSchema = GroupItemSchema & { id: string };

/**
 * Create a controlled Group spy for ItemService with a real ID.
 * @param resolveId Convert the rebuilt schema to the actual ID returned by createItemCore.
 * @param snapshot returns the authoritative snapshot of the getItemSchema method
 */
function createMockItemService (
  resolveId: (schema: IdentifiedGroupSchema) => string = s => s.id,
  snapshot: ItemSchema | null = createGroupSchema(),
) {
  return {
    createItemCore: vi.fn((schema: IdentifiedGroupSchema) => ({ id: resolveId(schema) })),
    removeItem: vi.fn(),
    getItemSchema: vi.fn(() => snapshot ?? undefined),
    getArtisItem: vi.fn(),
    moveItemsToFrame: vi.fn(),
    restoreGroupChildren: vi.fn(),
  };
}

/**
 * Convert the smallest spy object to an ItemService as required by the command constructor.
 * @param mock Current test creates an ItemService spy.
 */
function asItemService (mock: ReturnType<typeof createMockItemService>): ItemService {
  return mock as unknown as ItemService;
}

/** Create a complete Group Schema for deletion and restoration. */
function createGroupSchema (children: string[] = ['a', 'b']): GroupItemSchema {
  return {
    type: ArtisItemType.GROUP,
    id: 'group-1',
    name: '原始编组',
    schemaVersion: 1,
    parentId: 'parent-group',
    duration: 6,
    delay: 1,
    visible: false,
    isLocked: true,
    extension: { nested: { value: 1 } },
    property: {
      children,
      position: [120, 240],
      rotation: [1, 2, 3],
      scale: [2, 3],
      loadingTips: { type: 'text', text: 'group-loading' },
    },
  };
}

describe('ItemUngroupCommand', () => {
  it('execute: 应删除 Group 并保存 children 信息', () => {
    const itemService = createMockItemService(s => s.id, createGroupSchema(['child-a', 'child-b']));
    const command = new ItemUngroupCommand({
      groupId: 'group-1',
      itemService: asItemService(itemService),
    });

    command.execute();

    expect(itemService.removeItem).toHaveBeenCalledWith('group-1');
  });

  it('undo: 应恢复 Group 元素（同步 createItemCore 重捕 id）', () => {
    const snapshot = createGroupSchema(['child-a', 'child-b']);
    const itemService = createMockItemService(s => s.id, snapshot);
    const command = new ItemUngroupCommand({
      groupId: 'group-1',
      itemService: asItemService(itemService),
    });

    command.execute();
    snapshot.property.children.push('caller-mutated');
    snapshot.extension!.nested = { value: 2 };
    command.undo();

    expect(itemService.createItemCore).toHaveBeenCalledTimes(1);
    const schema = itemService.createItemCore.mock.calls[0][0];

    expect(schema.type).toBe('group');
    expect(schema.id).toBe('group-1');
    expect(schema.property.children).toEqual(['child-a', 'child-b']);
    expect(schema).toMatchObject({
      name: '原始编组',
      parentId: 'parent-group',
      duration: 6,
      delay: 1,
      visible: false,
      isLocked: true,
      extension: { nested: { value: 1 } },
      property: {
        position: [120, 240],
        rotation: [1, 2, 3],
        scale: [2, 3],
        loadingTips: { type: 'text', text: 'group-loading' },
      },
    });
  });

  it('undo: 应捕获 instanceId 基准 id（SceneArtis 风格，≠种子 id）', () => {
    const itemService = createMockItemService(() => 'inst-new', createGroupSchema(['child-a', 'child-b']));
    const command = new ItemUngroupCommand({
      groupId: 'group-1',
      itemService: asItemService(itemService),
    });

    command.execute();
    command.undo();

    // undate the original instanceId to be passed to createItemCore, even though the seed remains the same for the group-1.
    expect(itemService.createItemCore.mock.calls[0][0].id).toBe('group-1');
  });

  it('redo: 应删除 undo 重捕的真实 id', () => {
    const itemService = createMockItemService(() => 'restored-group');
    const command = new ItemUngroupCommand({
      groupId: 'group-1',
      itemService: asItemService(itemService),
    });

    command.execute();
    command.undo();
    itemService.removeItem.mockClear();
    command.redo();

    // redo deletes the true ID of the restored-group (restored-group), not the original group-1.
    expect(itemService.removeItem).toHaveBeenCalledWith('restored-group');
  });

  it('目标不是 Group 时不应执行', () => {
    const itemService = createMockItemService(s => s.id, {
      type: ArtisItemType.SPRITE,
      id: 'sprite-1',
      property: { image: 'test.png', position: [0, 0], width: 100, height: 100 },
    });
    const command = new ItemUngroupCommand({
      groupId: 'sprite-1',
      itemService: asItemService(itemService),
    });

    command.execute();
    command.execute();

    expect(itemService.getItemSchema).toHaveBeenCalledTimes(1);
    expect(itemService.removeItem).not.toHaveBeenCalled();
  });

  it('Group 不存在时应安全返回', () => {
    const itemService = createMockItemService(s => s.id, null);
    const command = new ItemUngroupCommand({
      groupId: 'not-exist',
      itemService: asItemService(itemService),
    });

    const history = new HistoryManager();
    const commandService = new CommandService(history);

    commandService.registerCommand('test.ungroup', () => command);

    expect(() => commandService.execute('test.ungroup', {})).not.toThrow();
    command.execute();
    expect(itemService.getItemSchema).toHaveBeenCalledTimes(1);
    expect(itemService.removeItem).not.toHaveBeenCalled();
    expect(command.isHistorical).toBe(false);
    expect(history.canUndo()).toBe(false);
  });

  it('undo 应把真实重建 ID 放回原 Frame 顺序并恢复 layoutInfos', () => {
    const snapshot = createGroupSchema(['a', 'b']);

    snapshot.parentId = 'frame-1';

    const layoutInfos: Record<string, LayoutInfo> = {
      'group-1': { row: 2, column: 1, position: [80, 90] },
    };
    const frame = {
      id: 'frame-1',
      type: ArtisItemType.FRAME,
      property: {
        children: ['before', 'group-1', 'after'],
        layoutInfos,
      },
    };
    const itemService = createMockItemService(() => 'restored-group', snapshot);
    const items = [snapshot, frame];

    itemService.getArtisItem.mockImplementation((id: string) => items.find(item => item.id === id));
    const command = new ItemUngroupCommand({
      groupId: 'group-1',
      itemService: asItemService(itemService),
    });

    command.execute();
    frame.property.children = ['before', 'a', 'b', 'after'];
    frame.property.layoutInfos = {};
    command.undo();

    expect(itemService.moveItemsToFrame).toHaveBeenCalledWith(['restored-group'], 'frame-1');
    expect(frame.property.children).toEqual(['before', 'restored-group', 'after']);
    expect(frame.property.layoutInfos).toEqual({
      'restored-group': { row: 2, column: 1, position: [80, 90] },
    });
  });
});
