import { describe, expect, it, vi } from 'vitest';
import { ItemDuplicateCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import { ArtisItemType } from '../../../../../src/core/item';
import type { FrameItemSchema, ItemSchema, SpriteItemSchema } from '../../../../../src/core/types';

function makeSprite (id: string, position: [number, number] = [0, 0]): SpriteItemSchema {
  return {
    type: ArtisItemType.SPRITE,
    id,
    property: { position, width: 100, height: 100, image: `test://${id}` },
  };
}

function createMockItemService (schemas: ItemSchema[]) {
  const items = new Map<string, { id: string; parentId?: string }>();

  return {
    createItemCore: vi.fn((schema: ItemSchema) => {
      items.set(schema.id!, { id: schema.id! });

      return { id: schema.id! };
    }),
    removeItem: vi.fn(),
    getItemSchemasWithDescendants: vi.fn(() => structuredClone(schemas)),
    getArtisItem: vi.fn((id: string) => items.get(id)),
    moveItemsToFrame: vi.fn((childIds: string[], frameId: string) => {
      for (const childId of childIds) {
        const child = items.get(childId);

        if (child) {
          child.parentId = frameId;
        }
      }
    }),
    toVfxItemId: vi.fn((id: string) => `vfx:${id}`),
  };
}

function asItemService (mock: object): ItemService {
  return mock as unknown as ItemService;
}

describe('ItemDuplicateCommand', () => {
  it('复制元素时应用偏移并选择新元素', () => {
    const itemService = createMockItemService([makeSprite('source', [10, 20])]);
    const applySelection = vi.fn();
    const command = new ItemDuplicateCommand({
      itemIds: ['source'],
      placement: { type: 'offset', delta: [30, 40] },
      itemService: asItemService(itemService),
      getSelectedIds: () => ['previous'],
      applySelection,
    });

    command.execute();

    const created = itemService.createItemCore.mock.calls[0][0];

    expect(created.id).not.toBe('source');
    expect(created.property.position).toEqual([40, 60]);
    expect(applySelection).toHaveBeenCalledWith([`vfx:${created.id}`]);
    expect(command.result.createdIds).toEqual([created.id]);
    expect(command.result.idMap.source).toBe(created.id);
  });

  it('undo 恢复选区，redo 使用固化的复制快照', () => {
    const itemService = createMockItemService([makeSprite('source', [10, 20])]);
    const applySelection = vi.fn();
    const command = new ItemDuplicateCommand({
      itemIds: ['source'],
      placement: { type: 'offset', delta: [30, 40] },
      itemService: asItemService(itemService),
      getSelectedIds: () => ['previous'],
      applySelection,
    });

    command.execute();
    const createdId = command.result.createdIds[0];

    command.undo();
    expect(itemService.removeItem).toHaveBeenCalledWith(createdId);
    expect(applySelection).toHaveBeenLastCalledWith(['previous']);

    itemService.createItemCore.mockClear();
    itemService.getItemSchemasWithDescendants.mockClear();
    command.redo();
    expect(itemService.getItemSchemasWithDescendants).not.toHaveBeenCalled();
    expect(itemService.createItemCore.mock.calls[0][0]).toMatchObject({
      id: createdId,
      property: { position: [40, 60] },
    });
  });

  it('可用 replay schema 重建且不自动选择', () => {
    const schema = makeSprite('copy', [1, 2]);
    const itemService = createMockItemService([]);
    const applySelection = vi.fn();
    const command = new ItemDuplicateCommand({
      schemas: [schema],
      selectCreated: false,
      itemService: asItemService(itemService),
      getSelectedIds: () => [],
      applySelection,
    });

    command.execute();

    expect(itemService.createItemCore).toHaveBeenCalledWith(schema);
    expect(applySelection).not.toHaveBeenCalled();
    expect(command.serializeReplay()).toEqual({
      args: { schemas: [schema], selectCreated: false },
      replayable: true,
    });
  });

  it('资源完成后补挂复制画板的直属子元素', async () => {
    const sourceChild = makeSprite('child', [10, 20]);
    const sourceFrame: FrameItemSchema = {
      type: ArtisItemType.FRAME,
      id: 'frame',
      property: {
        position: [0, 0],
        width: 300,
        height: 200,
        scale: [1, 1],
        rotation: [0, 0, 0],
        children: ['child'],
      },
    };
    const itemService = createMockItemService([sourceChild, sourceFrame]);
    const command = new ItemDuplicateCommand({
      itemIds: ['frame'],
      itemService: asItemService(itemService),
      getSelectedIds: () => [],
      applySelection: vi.fn(),
    });

    command.execute();
    await command.completion;

    const frameId = command.result.idMap.frame;
    const childId = command.result.idMap.child;

    expect(itemService.moveItemsToFrame).toHaveBeenCalledWith([childId], frameId);
    expect(itemService.getArtisItem(childId)?.parentId).toBe(frameId);
  });

  it('复制画板时将文字或图片子元素与画板一起偏移', () => {
    const sourceChild = makeSprite('child', [110, 120]);
    const sourceFrame: FrameItemSchema = {
      type: ArtisItemType.FRAME,
      id: 'frame',
      property: {
        position: [100, 100],
        width: 300,
        height: 200,
        scale: [1, 1],
        rotation: [0, 0, 0],
        children: ['child'],
      },
    };
    const itemService = createMockItemService([sourceChild, sourceFrame]);
    const command = new ItemDuplicateCommand({
      itemIds: ['frame'],
      placement: { type: 'offset', delta: [200, 200] },
      itemService: asItemService(itemService),
      getSelectedIds: () => [],
      applySelection: vi.fn(),
    });

    command.execute();

    const createdSchemas = itemService.createItemCore.mock.calls.map(([schema]) => schema);

    expect(createdSchemas).toEqual(expect.arrayContaining([
      expect.objectContaining({
        property: expect.objectContaining({ position: [300, 300] }),
      }),
      expect.objectContaining({
        property: expect.objectContaining({ position: [310, 320] }),
      }),
    ]));
  });

  it('没有 itemIds 或 replay schema 时拒绝创建命令', () => {
    const itemService = createMockItemService([]);

    expect(() => new ItemDuplicateCommand({
      itemService: asItemService(itemService),
      getSelectedIds: () => [],
      applySelection: vi.fn(),
    })).toThrow('至少需要一个 itemId');
  });
});
