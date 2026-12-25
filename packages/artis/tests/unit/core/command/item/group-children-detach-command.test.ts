import { it, vi, expect, describe } from 'vitest';
import { GroupChildrenDetachCommand } from '../../../../../src/core/command';
import { GroupItem } from '../../../../../src/core/item';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';

/** Create a Group, Store, and a spy that has stable children and a parent-child relationship. */
function setup () {
  const group = new GroupItem({
    id: 'group',
    name: 'group',
    isCoreEditable: true,
    children: ['one', 'two', 'three'],
    property: {
      position: [0, 0],
      width: 100,
      height: 100,
      scale: [1, 1],
      rotation: [0, 0, 0],
    },
  });
  const store = { items: [group] } as unknown as ArtisStore;
  const itemService = {
    detachGroupChildrenToRoot: vi.fn((_groupId: string, itemIds: readonly string[]) => {
      group.property.children = group.property.children.filter(id => !itemIds.includes(id));
    }),
    restoreGroupChildren: vi.fn((_groupId: string, children: readonly string[]) => {
      group.property.children = [...children];
    }),
  } as unknown as ItemService;

  return { group, store, itemService };
}

describe('GroupChildrenDetachCommand', () => {
  it('detaches selected direct children and restores the original order on undo', () => {
    const context = setup();
    const command = new GroupChildrenDetachCommand({
      groupId: 'group',
      itemIds: ['two'],
      itemService: context.itemService,
      store: context.store,
    });

    command.execute();
    expect(context.group.property.children).toEqual(['one', 'three']);

    command.undo();
    expect(context.itemService.restoreGroupChildren).toHaveBeenCalledWith(
      'group',
      ['one', 'two', 'three'],
      ['two'],
    );
    expect(context.group.property.children).toEqual(['one', 'two', 'three']);
  });

  it('redo repeats the same detach without replacing the original snapshot', () => {
    const context = setup();
    const command = new GroupChildrenDetachCommand({
      groupId: 'group',
      itemIds: ['two'],
      itemService: context.itemService,
      store: context.store,
    });

    command.execute();
    command.undo();
    command.redo();

    expect(context.itemService.detachGroupChildrenToRoot).toHaveBeenCalledTimes(2);
    expect(context.group.property.children).toEqual(['one', 'three']);
  });
});
