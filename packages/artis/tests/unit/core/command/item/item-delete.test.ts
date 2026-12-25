import { it, vi, expect, describe } from 'vitest';
import { CommandService, ItemDeleteCommand } from '../../../../../src/core/command';
import { HistoryManager } from '../../../../../src/core/history';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';
import { ArtisItemType } from '../../../../../src/core/item';
import type { ItemSchema, FrameItemSchema } from '../../../../../src/core/types';
import { FrameLayoutMode } from '../../../../../src/shared';

function spriteSchema (id: string, parentId?: string): ItemSchema {
  return {
    type: ArtisItemType.SPRITE,
    id,
    parentId,
    extension: { source: 'test' },
    property: {
      image: `${id}.png`,
      width: 100,
      height: 80,
      position: [10, 20],
      scale: [1, 1],
    },
  };
}

function frameSchema (id: string, children: string[]): FrameItemSchema {
  return {
    type: ArtisItemType.FRAME,
    id,
    property: {
      width: 300,
      height: 200,
      position: [0, 0],
      children,
    },
  };
}

function groupSchema (id: string, children: string[]): ItemSchema {
  return {
    type: ArtisItemType.GROUP,
    id,
    property: {
      position: [0, 0],
      children,
    },
  };
}

function effectsSchema (id: string, children: string[] = []): ItemSchema {
  const schema: ItemSchema = {
    type: ArtisItemType.EFFECTS,
    id,
    property: {
      effects: `${id}.ge`,
      width: 300,
      height: 200,
      position: [0, 0],
      scale: [1, 1],
    },
  };

  if (children.length > 0) {
    (schema.property as { children?: string[] }).children = children;
  }

  return schema;
}

function itemFromSchema (schema: ItemSchema) {
  const snapshot = structuredClone(schema);

  return {
    ...structuredClone(schema),
    id: schema.id!,
    toSchema: vi.fn(() => structuredClone(snapshot)),
  };
}

function harness (schemas: ItemSchema[], restoreId?: (schema: ItemSchema) => string) {
  const rawItems = schemas.map(itemFromSchema);
  const store = { items: rawItems } as unknown as ArtisStore;
  let removeCount = 0;
  const service = {
    assertElementIdUnique: vi.fn(),
    getArtisItem: vi.fn((id: string) => store.items.find(item => item.id === id)),
    getItemSchema: vi.fn((id: string, withParent = true) => {
      return store.items.find(item => item.id === id)?.toSchema(withParent);
    }),
    moveItemsToFrame: vi.fn(),
    restoreGroupChildren: vi.fn(),
    recordItemPropertyMutation: vi.fn(),
    removeItem: vi.fn((id: string) => {
      removeCount += 1;
      const index = store.items.findIndex(item => item.id === id);

      if (index >= 0) {
        store.items.splice(index, 1);
      }
    }),
    createItemCore: vi.fn((schema: ItemSchema) => {
      const id = restoreId?.(schema) ?? schema.id!;

      store.items.push(itemFromSchema({ ...structuredClone(schema), id }) as never);

      return { id };
    }),
  };

  return { store, rawItems, service: service as unknown as ItemService, rawService: service, get removeCount () {
    return removeCount;
  } };
}

describe('ItemDeleteCommand', () => {
  it('去重并记录实际删除与缺失 ID', () => {
    const h = harness([spriteSchema('a'), spriteSchema('b')]);
    const command = new ItemDeleteCommand({ itemIds: ['a', 'a', 'missing', 'b'], itemService: h.service, store: h.store });

    command.execute();

    expect(h.rawService.removeItem).toHaveBeenCalledTimes(2);
    expect(command.deletedIds).toEqual(['a', 'b']);
    expect(command.missingIds).toEqual(['missing']);
    expect(command.isHistorical).toBe(true);
  });

  it('全缺失时固定为 no-op，不重复采样且不进入 History', () => {
    const h = harness([]);
    const command = new ItemDeleteCommand({ itemIds: ['missing'], itemService: h.service, store: h.store });
    const history = new HistoryManager();
    const service = new CommandService(history);

    service.registerCommand('test.delete', () => command);

    service.execute('test.delete', {});
    command.execute();

    expect(h.rawService.getItemSchema).toHaveBeenCalledOnce();
    expect(h.rawService.removeItem).not.toHaveBeenCalled();
    expect(command.isHistorical).toBe(false);
    expect(history.canUndo()).toBe(false);
  });

  it('在任何删除前捕获全部完整 Schema，并按子元素优先删除', () => {
    const h = harness([frameSchema('frame', ['child']), spriteSchema('child', 'frame')]);
    const callOrder: string[] = [];

    for (const item of h.rawItems) {
      item.toSchema.mockImplementation(() => {
        callOrder.push(`snapshot:${item.id}`);

        return item.id === 'frame' ? frameSchema('frame', ['child']) : spriteSchema('child', 'frame');
      });
    }
    vi.mocked(h.service.removeItem).mockImplementation(id => {
      callOrder.push(`remove:${id}`);
      const index = h.store.items.findIndex(item => item.id === id);

      if (index >= 0) {
        h.store.items.splice(index, 1);
      }
    });

    const command = new ItemDeleteCommand({ itemIds: ['frame', 'child'], itemService: h.service, store: h.store });

    command.execute();

    expect(callOrder).toEqual([
      'snapshot:frame',
      'snapshot:child',
      'remove:child',
      'remove:frame',
    ]);
  });

  it('undo 恢复完整 Schema，redo 使用恢复后的真实 ID', () => {
    const h = harness([spriteSchema('a')], () => 'restored-a');
    const command = new ItemDeleteCommand({ itemIds: ['a'], itemService: h.service, store: h.store });

    command.execute();
    command.undo();

    const restoredSchema = h.rawService.createItemCore.mock.calls[0][0];

    expect(restoredSchema).toMatchObject({
      id: 'a',
      extension: { source: 'test' },
      property: { image: 'a.png', position: [10, 20] },
    });

    command.redo();
    expect(h.rawService.removeItem).toHaveBeenLastCalledWith('restored-a');
  });

  it('首次权威快照与调用方后续修改隔离', () => {
    const snapshot: FrameItemSchema = {
      type: ArtisItemType.FRAME,
      id: 'frame',
      schemaVersion: 1,
      duration: 8,
      delay: 2,
      visible: false,
      isLocked: true,
      extension: { nested: { source: 'fixture' } },
      property: {
        width: 300,
        height: 200,
        position: [0, 0],
        loadingTips: { type: 'text', text: 'loading' },
        layoutMode: FrameLayoutMode.AUTO,
        children: ['child'],
        layoutInfos: { child: { row: 1, column: 2, position: [30, 40] } },
      },
    };
    const h = harness([snapshot]);

    h.rawService.getItemSchema.mockImplementation(() => snapshot);
    const command = new ItemDeleteCommand({ itemIds: ['frame'], itemService: h.service, store: h.store });

    command.execute();
    snapshot.extension!.nested = { source: 'caller-mutated' };
    snapshot.property.layoutInfos!.child.position = [999, 999];
    command.undo();

    expect(h.rawService.createItemCore.mock.calls[0][0]).toMatchObject({
      schemaVersion: 1,
      duration: 8,
      delay: 2,
      visible: false,
      isLocked: true,
      extension: { nested: { source: 'fixture' } },
      property: {
        loadingTips: { type: 'text', text: 'loading' },
        layoutMode: FrameLayoutMode.AUTO,
        layoutInfos: { child: { row: 1, column: 2, position: [30, 40] } },
      },
    });
  });

  it('只删除 Frame 子元素时，undo 重连父级并恢复 children 顺序', () => {
    const h = harness([
      frameSchema('frame', ['before', 'child', 'after']),
      spriteSchema('before', 'frame'),
      spriteSchema('child', 'frame'),
      spriteSchema('after', 'frame'),
    ]);
    const command = new ItemDeleteCommand({ itemIds: ['child'], itemService: h.service, store: h.store });

    command.execute();
    command.undo();

    expect(h.rawService.moveItemsToFrame).toHaveBeenCalledWith(['child'], 'frame');
    const frame = h.store.items.find(item => item.id === 'frame')!;

    expect((frame.property as { children: string[] }).children).toEqual(['before', 'child', 'after']);
  });

  it('undo 用真实重建 ID 恢复 Frame 顺序与 layoutInfos', () => {
    const frame = frameSchema('frame', ['before', 'child', 'after']);

    frame.property.layoutInfos = {
      child: { row: 2, column: 3, position: [40, 50] },
    };
    const h = harness([
      frame,
      spriteSchema('before', 'frame'),
      spriteSchema('child', 'frame'),
      spriteSchema('after', 'frame'),
    ], schema => schema.id === 'child' ? 'restored-child' : schema.id!);
    const command = new ItemDeleteCommand({ itemIds: ['child'], itemService: h.service, store: h.store });

    command.execute();
    command.undo();

    expect(h.rawService.moveItemsToFrame).toHaveBeenCalledWith(['restored-child'], 'frame');
    const restoredFrame = h.store.items.find(item => item.id === 'frame')!;

    expect((restoredFrame.property as { children: string[] }).children)
      .toEqual(['before', 'restored-child', 'after']);
    expect((restoredFrame.property as FrameItemSchema['property']).layoutInfos).toEqual({
      'restored-child': { row: 2, column: 3, position: [40, 50] },
    });
  });

  it('只删除 Frame 容器时，undo 将全部存活子元素重新挂回', () => {
    const h = harness([
      frameSchema('frame', ['first', 'second']),
      spriteSchema('first', 'frame'),
      spriteSchema('second', 'frame'),
    ]);
    const command = new ItemDeleteCommand({ itemIds: ['frame'], itemService: h.service, store: h.store });

    command.execute();
    expect(command.deletedIds).toEqual(['first', 'second', 'frame']);
    expect(h.store.items).toHaveLength(0);
    command.undo();

    expect(h.rawService.moveItemsToFrame).toHaveBeenCalledWith(['first', 'second'], 'frame');
  });

  it('只删除 Group 容器时，undo 将全部存活子元素按原顺序重新挂回', () => {
    const h = harness([
      groupSchema('group', ['first', 'second']),
      spriteSchema('first', 'group'),
      spriteSchema('second', 'group'),
    ]);
    const command = new ItemDeleteCommand({ itemIds: ['group'], itemService: h.service, store: h.store });

    command.execute();
    expect(command.deletedIds).toEqual(['first', 'second', 'group']);
    expect(h.store.items).toHaveLength(0);
    command.undo();

    expect(h.rawService.restoreGroupChildren).toHaveBeenCalledWith(
      'group',
      ['first', 'second'],
      ['first', 'second'],
    );
  });

  it('删除 Effects 容器时递归删除其子元素，并可整体恢复', () => {
    const h = harness([
      effectsSchema('effect', ['child']),
      spriteSchema('child', 'effect'),
    ]);
    const command = new ItemDeleteCommand({ itemIds: ['effect'], itemService: h.service, store: h.store });

    command.execute();

    expect(command.deletedIds).toEqual(['child', 'effect']);
    expect(h.store.items).toHaveLength(0);
    command.undo();
    expect(h.store.items.map(item => item.id)).toEqual(['child', 'effect']);
  });

  it('删除嵌套编组时按所有层级的子元素优先删除', () => {
    const h = harness([
      groupSchema('outer', ['inner']),
      groupSchema('inner', ['leaf']),
      spriteSchema('leaf', 'inner'),
    ]);
    const command = new ItemDeleteCommand({ itemIds: ['outer'], itemService: h.service, store: h.store });

    command.execute();

    expect(command.deletedIds).toEqual(['leaf', 'inner', 'outer']);
    expect(h.store.items).toHaveLength(0);
  });

  it('Effect 恢复资源任务进入 completion', async () => {
    const h = harness([effectsSchema('effect')]);
    const originalCreate = h.rawService.createItemCore.getMockImplementation()!;
    let resolveResource!: () => void;
    const resourcePromise = new Promise<void>(resolve => {
      resolveResource = resolve;
    });

    h.rawService.createItemCore.mockImplementation((schema: ItemSchema) => ({
      ...originalCreate(schema),
      resourcePromise,
    }));
    const command = new ItemDeleteCommand({ itemIds: ['effect'], itemService: h.service, store: h.store });

    command.execute();
    command.undo();

    let completed = false;

    void command.completion.then(() => {
      completed = true;
    });
    await Promise.resolve();
    expect(completed).toBe(false);
    resolveResource();
    await command.completion;
    expect(completed).toBe(true);
  });

  it('删除、undo、redo 都为受影响的存活父元素记录准确 children mutation', () => {
    const h = harness([
      frameSchema('frame', ['before', 'child', 'after']),
      spriteSchema('before', 'frame'),
      spriteSchema('child', 'frame'),
      spriteSchema('after', 'frame'),
    ]);
    const frame = h.rawItems.find(item => item.id === 'frame')!;

    frame.toSchema.mockImplementation(() => frameSchema(
      'frame',
      [...(frame.property as { children: string[] }).children],
    ));
    h.rawService.removeItem.mockImplementation((id: string) => {
      const children = (frame.property as { children: string[] }).children;
      const childIndex = children.indexOf(id);

      if (childIndex >= 0) {
        children.splice(childIndex, 1);
      }
      const itemIndex = h.store.items.findIndex(item => item.id === id);

      if (itemIndex >= 0) {
        h.store.items.splice(itemIndex, 1);
      }
    });
    const command = new ItemDeleteCommand({ itemIds: ['child'], itemService: h.service, store: h.store });

    command.execute();
    expect(h.rawService.recordItemPropertyMutation).toHaveBeenLastCalledWith('frame', ['children']);

    command.undo();
    expect(h.rawService.recordItemPropertyMutation).toHaveBeenLastCalledWith('frame', ['children']);

    command.redo();
    expect(h.rawService.recordItemPropertyMutation).toHaveBeenLastCalledWith('frame', ['children']);
    expect(h.rawService.recordItemPropertyMutation).toHaveBeenCalledTimes(3);
  });

  it('中途删除失败时恢复已经删除的元素并继续抛出原异常', () => {
    const h = harness([spriteSchema('a'), spriteSchema('b')]);
    const originalRemove = h.rawService.removeItem.getMockImplementation()!;

    h.rawService.removeItem.mockImplementation((id: string) => {
      if (id === 'b') {
        throw new Error('remove failed');
      }
      originalRemove(id);
    });
    const command = new ItemDeleteCommand({ itemIds: ['a', 'b'], itemService: h.service, store: h.store });

    expect(() => command.execute()).toThrow('remove failed');
    expect(h.rawService.createItemCore).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
  });

  it('replay 只包含首次实际删除的规范化 ID', () => {
    const h = harness([spriteSchema('a')]);
    const command = new ItemDeleteCommand({ itemIds: ['missing', 'a', 'a'], itemService: h.service, store: h.store });

    command.execute();

    expect(command.serializeReplay()).toEqual({ args: { itemIds: ['a'] }, replayable: true });
  });
});
