import { it, vi, expect, describe } from 'vitest';
import type { ItemCreatePlacedCommandArgs } from '../../../../../src/core/command/commands/item/item-create-placed-command';
import {
  ItemCreatePlacedCommand,
} from '../../../../../src/core/command';
import { ArtisItemType } from '../../../../../src/core/item';
import type { ItemService } from '../../../../../src/core/service';
import type { ItemInitPositionNode, ItemSchema, PlaceableItemSchema } from '../../../../../src/core/types';

type PlaceableFrameSchema = Extract<PlaceableItemSchema, { type: ArtisItemType.FRAME }>

function frameSchema (position?: [number, number]): PlaceableFrameSchema {
  return {
    type: ArtisItemType.FRAME,
    property: {
      width: 200,
      height: 120,
      position,
      children: [],
    },
  };
}

function createFixture (
  schema: PlaceableItemSchema,
  overrides: Partial<ItemCreatePlacedCommandArgs> = {},
) {
  const itemService = {
    assertElementIdUnique: vi.fn(),
    createItemCore: vi.fn((value: ItemSchema) => ({ id: value.id! })),
    removeItem: vi.fn(),
  } as unknown as ItemService;
  let selectedIds = ['old-runtime-id'];
  const getInitPosition = vi.fn((nodes: ItemInitPositionNode[]) => nodes.map(({ id }) => ({ id, position: [300, 400] as [number, number] })));
  const applySelection = vi.fn((ids: string[]) => {
    selectedIds = [...ids];
  });
  const args = {
    schema,
    itemService,
    getInitPosition,
    getSelectedIds: () => [...selectedIds],
    applySelection,
    toSelectionId: (id: string) => `runtime:${id}`,
    ...overrides,
  } as ItemCreatePlacedCommandArgs;

  return { args, itemService, getInitPosition, applySelection, selected: () => selectedIds };
}

describe('ItemCreatePlacedCommand', () => {
  it('默认保留显式 position、生成稳定 ID，并隔离调用方 Schema 修改', () => {
    const schema = frameSchema([10, 20]);
    const fixture = createFixture(schema);
    const command = new ItemCreatePlacedCommand(fixture.args);

    schema.property.width = 999;

    command.execute();
    command.undo();
    command.redo();

    expect(fixture.getInitPosition).not.toHaveBeenCalled();
    expect(command.schema.property).toMatchObject({ width: 200, position: [10, 20] });
    expect(command.schema.id).toBeTruthy();
    const createdSchemas = (fixture.itemService.createItemCore as ReturnType<typeof vi.fn>).mock.calls
      .map(call => call[0] as ItemSchema);

    expect(createdSchemas).toHaveLength(2);
    expect(createdSchemas[0].id).toBe(createdSchemas[1].id);
    expect(createdSchemas[0].property.position).toEqual([10, 20]);
  });

  it('auto 只计算一次位置，redo 使用固化后的最终 Schema', () => {
    const fixture = createFixture(frameSchema(), {
      placement: { mode: 'auto', options: { layout: 'row', shift: 32 } },
    });
    const command = new ItemCreatePlacedCommand(fixture.args);

    command.execute();
    fixture.getInitPosition.mockReturnValue([{ id: command.schema.id!, position: [900, 900] }]);
    command.undo();
    command.redo();

    expect(fixture.getInitPosition).toHaveBeenCalledTimes(1);
    expect(fixture.getInitPosition).toHaveBeenCalledWith(
      [{ id: command.schema.id, nodeSize: { width: 200, height: 120 } }],
      { layout: 'row', shift: 32 },
    );
    expect(command.schema.property.position).toEqual([300, 400]);
    expect(command.serializeReplay()).toMatchObject({
      args: { placement: { mode: 'preserve' }, schema: { property: { position: [300, 400] } } },
      replayable: true,
    });
  });

  it('透传资源创建 completion，并在 undo 时替换为已结算信号', async () => {
    const fixture = createFixture(frameSchema([0, 0]));
    let resolveResource!: () => void;
    const resourcePromise = new Promise<void>(resolve => {
      resolveResource = resolve;
    })

    ; (fixture.itemService.createItemCore as ReturnType<typeof vi.fn>).mockReturnValue({
      id: 'frame-with-resource',
      resourcePromise,
    });
    const command = new ItemCreatePlacedCommand(fixture.args);

    command.execute();
    const createCompletion = command.completion;
    let createSettled = false;

    void createCompletion.then(() => {
      createSettled = true;
    });
    await Promise.resolve();
    expect(createSettled).toBe(false);

    command.undo();
    expect(command.completion).not.toBe(createCompletion);
    await expect(command.completion).resolves.toBeUndefined();
    expect(fixture.itemService.removeItem).toHaveBeenCalledWith('frame-with-resource');

    resolveResource();
    await createCompletion;
    expect(createSettled).toBe(true);
  });

  it('select=true 捕获旧选区，并在 undo/redo 间使用最近真实创建 ID', () => {
    const fixture = createFixture(frameSchema([0, 0]), { select: true });
    const createItemCore = fixture.itemService.createItemCore as ReturnType<typeof vi.fn>;

    createItemCore
      .mockReturnValueOnce({ id: 'created-runtime-1' })
      .mockReturnValueOnce({ id: 'created-runtime-2' });
    const command = new ItemCreatePlacedCommand(fixture.args);

    command.execute();
    expect(fixture.selected()).toEqual(['runtime:created-runtime-1']);
    expect(command.createdIds).toEqual(['created-runtime-1']);

    command.undo();
    expect(fixture.itemService.removeItem).toHaveBeenCalledWith('created-runtime-1');
    expect(fixture.selected()).toEqual(['old-runtime-id']);

    command.redo();
    expect(command.createdId).toBe('created-runtime-2');
    expect(fixture.selected()).toEqual(['runtime:created-runtime-2']);
  });

  it('选区应用失败时回滚已创建元素并恢复旧选区', () => {
    let calls = 0;
    const applySelection = vi.fn((ids: string[]) => {
      calls++;
      if (calls === 1) {
        throw new Error('selection failed');
      }
      expect(ids).toEqual(['old-runtime-id']);
    });
    const fixture = createFixture(frameSchema([0, 0]), { select: true, applySelection });
    const command = new ItemCreatePlacedCommand(fixture.args);

    expect(() => command.execute()).toThrow('selection failed');
    expect(fixture.itemService.removeItem).toHaveBeenCalledWith(command.createdId);
    expect(applySelection).toHaveBeenCalledTimes(2);
  });

  it('preserve 缺少 position、auto 缺少有效尺寸或布局返回非法 position 时抛错', () => {
    expect(() => new ItemCreatePlacedCommand(createFixture(frameSchema(), {
      placement: { mode: 'preserve' },
    }).args)).toThrow('position');

    const noWidth = frameSchema();

    noWidth.property.width = undefined as never;
    expect(() => new ItemCreatePlacedCommand(createFixture(noWidth, {
      placement: { mode: 'auto' },
    }).args)).toThrow('width');

    expect(() => new ItemCreatePlacedCommand(createFixture(frameSchema(), {
      placement: { mode: 'auto' },
      getInitPosition: nodes => [{ id: nodes[0].id, position: [Number.NaN, 1] }],
    }).args)).toThrow('position');
  });
});
