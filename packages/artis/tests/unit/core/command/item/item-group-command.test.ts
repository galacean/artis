/**
 * ItemGroupCommand Unit Test
 *
 * execute/redo must update subsequent undo anchors with the real ID returned by createItemCore.
 */
import { it, vi, expect, describe } from 'vitest';
import { Box2 } from '../../../../../src/shared/gizmo';
import { ItemGroupCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { GroupItemSchema } from '../../../../../src/core/types';

/**
 * The command is frozen after the Group Schema is passed to `createItemCore`.
 * The `id` and position are fixed when the structure is created, allowing for safe assertions and mocking of the `service`.
 */
type CompleteGroupSchema = GroupItemSchema & {
  id: string;
  property: GroupItemSchema['property'] & { position: [number, number] };
}

/** Assert the minimum replacement element for the hierarchy restore: Frame must carry the order of child elements and the layoutInfos snapshot. */
interface TestHierarchyItem {
  id: string;
  type: string;
  parentId?: string;
  property: { children?: string[]; layoutInfos?: Record<string, unknown> };
}

/**
 * Create a Group command ItemService spy with a controlled real Group ID.
 * @param resolveId Map the Group Schema to the actual ID returned by createItemCore.
 */
function createMockItemService (resolveId: (schema: CompleteGroupSchema) => string = s => s.id) {
  return {
    createItemCore: vi.fn((schema: CompleteGroupSchema) => ({ id: resolveId(schema) })),
    removeItem: vi.fn(),
    getArtisItem: vi.fn(),
    moveItemsToFrame: vi.fn(),
    restoreGroupChildren: vi.fn(),
    // The empty bounding box ensures that position calculations stabilize by reverting to the default center of the Group.
    getPixelBox: vi.fn(() => new Box2()),
  };
}

/**
 * Convert the smallest spy object to an ItemService as required by the command constructor.
 * @param mock Current test creates an ItemService spy.
 */
function asItemService (mock: ReturnType<typeof createMockItemService>): ItemService {
  return mock as unknown as ItemService;
}

describe('ItemGroupCommand', () => {
  it('preserves an explicit group name across execute, undo, and redo', () => {
    const itemService = createMockItemService();
    const command = new ItemGroupCommand({
      childrenIds: ['a', 'b'],
      name: '商品信息组',
      itemService: asItemService(itemService),
    });

    command.execute();
    command.undo();
    command.redo();

    expect(itemService.createItemCore.mock.calls.map(([schema]) => schema.name)).toEqual(['商品信息组', '商品信息组']);
  });

  it('execute: 应创建 Group 元素并捕获真实 id', () => {
    const itemService = createMockItemService();
    const command = new ItemGroupCommand({
      childrenIds: ['a', 'b', 'c'],
      itemService: asItemService(itemService),
    });

    command.execute();

    expect(itemService.createItemCore).toHaveBeenCalledTimes(1);
    const schema = itemService.createItemCore.mock.calls[0][0];

    expect(schema.type).toBe('group');
    expect(schema.property.children).toEqual(['a', 'b', 'c']);
    expect(schema.id).toBeTruthy();
    expect(command.groupId).toBe(itemService.createItemCore.mock.results[0].value.id);
  });

  it('undo: 应删除 execute 捕获的真实 id', () => {
    const itemService = createMockItemService();
    const command = new ItemGroupCommand({
      childrenIds: ['a', 'b'],
      itemService: asItemService(itemService),
    });

    command.execute();
    const groupId = itemService.createItemCore.mock.results[0].value.id;

    command.undo();

    expect(itemService.removeItem).toHaveBeenCalledWith(groupId);
  });

  it('undo: 应捕获 instanceId 基准 id（SceneArtis 风格，≠种子 id）', () => {
    const itemService = createMockItemService(() => 'inst-group');
    const command = new ItemGroupCommand({
      childrenIds: ['a', 'b'],
      itemService: asItemService(itemService),
    });

    command.execute();
    command.undo();

    // undo the deletion of `createItemCore` which returns the true `instanceId` (instanceId), not the `generateGUID` seed.
    expect(itemService.removeItem).toHaveBeenCalledWith('inst-group');
  });

  it('redo: 应重捕真实 id 重建 Group（SceneArtis 风格 id 变化）', () => {
    let seq = 0;
    const itemService = createMockItemService(() => `inst-${++seq}`);
    const command = new ItemGroupCommand({
      childrenIds: ['a', 'b'],
      itemService: asItemService(itemService),
    });

    command.execute();
    const idAfterExecute = itemService.createItemCore.mock.results[0].value.id;

    itemService.createItemCore.mockClear();
    command.redo();
    const redoSchema = itemService.createItemCore.mock.calls[0][0];
    const idAfterRedo = itemService.createItemCore.mock.results[0].value.id;

    expect(itemService.createItemCore).toHaveBeenCalledTimes(1);
    expect(redoSchema.type).toBe('group');
    expect(command.groupId).toBe(idAfterRedo);
    // Reuse the previous real id as the seed, but capture a different new real id due to SceneArtis instanceId drift.
    expect(idAfterRedo).not.toBe(idAfterExecute);
  });

  it('execute 首次生成的完整 schema 应冻结，redo 不重新采样且隔离 service 修改', () => {
    const childrenIds = ['a', 'b'];
    const itemService = createMockItemService();
    const receivedSchemas: CompleteGroupSchema[] = [];

    itemService.createItemCore.mockImplementation((schema: CompleteGroupSchema) => {
      const id = schema.id;

      receivedSchemas.push(structuredClone(schema));
      schema.name = 'service-mutated';
      schema.property.position[0] = 999;
      schema.property.children.push('service-mutated');

      return { id };
    });
    const command = new ItemGroupCommand({
      childrenIds,
      itemService: asItemService(itemService),
    });

    command.execute();
    childrenIds.push('caller-mutated');
    itemService.createItemCore.mockClear();
    command.redo();
    const [firstSchema, redoSchema] = receivedSchemas;

    expect(redoSchema.id).toBe(firstSchema.id);
    expect(redoSchema.name).toBe(firstSchema.name);
    expect(redoSchema.property.position).toEqual(firstSchema.property.position);
    expect(redoSchema.property.children).toEqual(['a', 'b']);
  });

  it('空 childrenIds 时也应创建 Group', () => {
    const itemService = createMockItemService();
    const command = new ItemGroupCommand({
      childrenIds: [],
      itemService: asItemService(itemService),
    });

    command.execute();

    expect(itemService.createItemCore).toHaveBeenCalledTimes(1);
    const schema = itemService.createItemCore.mock.calls[0][0];

    expect(schema.property.children).toEqual([]);
  });

  it('undo 应把子元素放回原 Frame 顺序并恢复 layoutInfos', () => {
    const childA: TestHierarchyItem = { id: 'a', type: 'sprite', parentId: 'frame-1', property: {} };
    const childB: TestHierarchyItem = { id: 'b', type: 'sprite', parentId: 'frame-1', property: {} };
    const frame: TestHierarchyItem = {
      id: 'frame-1',
      type: 'frame',
      property: {
        children: ['before', 'a', 'b', 'after'],
        layoutInfos: {
          a: { row: 1, column: 0, position: [10, 20] },
          b: { row: 1, column: 1, position: [30, 20] },
        },
      },
    };
    const items = [childA, childB, frame];
    const itemService = createMockItemService();

    itemService.getArtisItem.mockImplementation((id: string) => items.find(item => item.id === id));
    const command = new ItemGroupCommand({
      childrenIds: ['a', 'b'],
      itemService: asItemService(itemService),
    });

    command.execute();
    frame.property.children = ['before', 'after'];
    frame.property.layoutInfos = {};
    command.undo();

    expect(itemService.moveItemsToFrame).toHaveBeenCalledWith(['a', 'b'], 'frame-1');
    expect(frame.property.children).toEqual(['before', 'a', 'b', 'after']);
    expect(frame.property.layoutInfos).toEqual({
      a: { row: 1, column: 0, position: [10, 20] },
      b: { row: 1, column: 1, position: [30, 20] },
    });
  });
});
