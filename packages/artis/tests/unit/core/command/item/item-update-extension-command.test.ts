import { it, vi, expect, describe } from 'vitest';
import type { ItemUpdateExtensionCommandArgs } from '../../../../../src/core/command/commands/item/item-update-extension-command';
import {
  ItemUpdateExtensionCommand,
} from '../../../../../src/core/command';
import type { ArtisItem } from '../../../../../src/core/item';
import type { ArtisStore } from '../../../../../src/core/store';
import type { ItemService } from '../../../../../src/core/service';

function createFixture (initial: Record<string, unknown>) {
  let extension = structuredClone(initial);
  const item = {
    id: 'item-1',
    getAllExtension: vi.fn(() => structuredClone(extension)),
    clearExtension: vi.fn(() => {
      extension = {};
    }),
    setExtensions: vi.fn((next: Record<string, unknown>) => {
      extension = { ...extension, ...structuredClone(next) };
    }),
  } as unknown as ArtisItem;
  const store = { items: [item] } as ArtisStore;
  const itemService = {
    recordItemPropertyMutation: vi.fn(),
  } as unknown as ItemService;

  return {
    item,
    itemService,
    store,
    read: () => structuredClone(extension),
    replaceExternally: (next: Record<string, unknown>) => {
      extension = structuredClone(next);
    },
  };
}

describe('ItemUpdateExtensionCommand', () => {
  it('merge 固化完整新旧快照并记录真实 extension mutation', () => {
    const fixture = createFixture({ keep: 1, nested: { old: true } });
    const input = { nested: { next: true }, added: 2 };
    const command = new ItemUpdateExtensionCommand({
      itemId: 'item-1',
      extension: input,
      mode: 'merge',
      store: fixture.store,
      itemService: fixture.itemService,
    });

    input.nested.next = false;
    command.execute();

    expect(fixture.read()).toEqual({ keep: 1, nested: { next: true }, added: 2 });
    expect(fixture.itemService.recordItemPropertyMutation).toHaveBeenCalledWith('item-1', ['extension']);

    fixture.replaceExternally({ unrelated: 'change' });
    command.undo();
    expect(fixture.read()).toEqual({ keep: 1, nested: { old: true } });

    command.redo();
    expect(fixture.read()).toEqual({ keep: 1, nested: { next: true }, added: 2 });
  });

  it('replace 整体替换并将稳定完整快照用于 replay', () => {
    const fixture = createFixture({ removed: true });
    const command = new ItemUpdateExtensionCommand({
      itemId: 'item-1',
      extension: { only: { value: 1 } },
      mode: 'replace',
      store: fixture.store,
      itemService: fixture.itemService,
    });

    command.execute();

    expect(fixture.read()).toEqual({ only: { value: 1 } });
    expect(command.serializeReplay()).toEqual({
      args: {
        itemId: 'item-1',
        extension: { only: { value: 1 } },
        mode: 'replace',
      },
      replayable: true,
    });
  });

  it('完整快照相同时判定 no-op，不修改元素也不声明属性事件', () => {
    const fixture = createFixture({ same: { value: 1 } });
    const command = new ItemUpdateExtensionCommand({
      itemId: 'item-1',
      extension: { same: { value: 1 } },
      mode: 'replace',
      store: fixture.store,
      itemService: fixture.itemService,
    });

    command.execute();

    expect(command.isHistorical).toBe(false);
    expect(fixture.itemService.recordItemPropertyMutation).not.toHaveBeenCalled();
    expect(fixture.item.clearExtension).not.toHaveBeenCalled();
    expect(fixture.item.setExtensions).not.toHaveBeenCalled();
  });

  it('目标不存在、mode 缺失或 extension 非对象时在 mutation 前抛错', () => {
    const missingStore = { items: [] } as unknown as ArtisStore;

    expect(() => new ItemUpdateExtensionCommand({
      itemId: 'missing',
      extension: {},
      mode: 'replace',
      store: missingStore,
      itemService: { recordItemPropertyMutation: vi.fn() } as unknown as ItemService,
    })).toThrow('找不到元素');

    const fixture = createFixture({});
    const make = (override: Partial<ItemUpdateExtensionCommandArgs>) => new ItemUpdateExtensionCommand({
      itemId: 'item-1',
      extension: {},
      mode: 'replace',
      store: fixture.store,
      itemService: fixture.itemService,
      ...override,
    });

    expect(() => make({ mode: undefined })).toThrow('mode');
    expect(() => make({ extension: [] as never })).toThrow('extension');
    expect(fixture.item.clearExtension).not.toHaveBeenCalled();
  });
});
