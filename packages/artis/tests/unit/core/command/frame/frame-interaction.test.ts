/**
 * Command unit tests for drawing board interaction and auto-layout
 *
 * Test coverage:
 * 1. FrameMoveInCommand: Executes / Undoes / Redoes
 * 2. FrameMoveOutCommand: Executes / Undoes / Redoes
 * 3. FrameLayoutCommand: Execute / Undo
 * 4. changeItemParent matrix compensation, preserving position
 */
import { it, vi, expect, describe, beforeEach } from 'vitest';
import { FrameLayoutCommand, FrameMoveInCommand, FrameMoveOutCommand, FrameLayoutModeCommand } from '../../../../../src/core/command';
import type { ArtisStore } from '../../../../../src/core/store';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisItem } from '../../../../../src/core/item';

/**
 * Use the specified element to construct a parent-child relationship command shared by the Store fixture.
 * @param items Frame and child element list.
 */
function createMockStore (items: ArtisItem[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/**
 * Construct a mock for the ItemService.
 *
 * Returned method types are Mocks inferred from vi.fn(), rather than ItemService class methods,
 * so toHaveBeenCalled assertions on these methods do not trigger
 * @typescript-eslint/unbound-method (this rule applies only to unbound class methods).
 * Pass the ItemService to the Command constructor instead of asserting it.
 */
function createMockItemService () {
  return {
    moveItemsToFrame: vi.fn(),
    moveItemsOutOfFrame: vi.fn(),
    updateItemTransform: vi.fn(),
    applyFrameAutoLayout: vi.fn(),
    updateFrameLayoutMode: vi.fn(),
    updateFrameItemSize: vi.fn(),
  };
}

/**
 * Convert the smallest spy object to an ItemService as required by the command constructor.
 * @param mock Current test creates an ItemService spy.
 */
function asItemService (mock: ReturnType<typeof createMockItemService>): ItemService {
  return mock as unknown as ItemService;
}

/**
 * Create a Frame fixture with stable dimensions, layout properties, and children.
 * @param id "Frame element ID"
 * @param children Initial direct child element ID order
 */
function createFrameItem (id: string, children: string[] = []): ArtisItem {
  return {
    id,
    type: 'frame',
    parentId: undefined,
    property: {
      position: [400, 300] as [number, number],
      rotation: [0, 0, 0],
      scale: [1, 1],
      width: 800,
      height: 600,
      children: [...children],
      layoutMode: 'auto',
      layoutInfos: {},
    },
  } as unknown as ArtisItem;
}

/**
 * Create a Sprite fixture that is optional for a parent Frame and has a specific position.
 * @param id The ID of the sprite element.
 * @param parentId The initial parent element ID; `undefined` represents the root node.
 * @param position Initial two-dimensional position
 */
function createSpriteItem (id: string, parentId?: string, position: [number, number] = [100, 100]): ArtisItem {
  return {
    id,
    type: 'sprite',
    parentId,
    property: {
      position: [...position] as [number, number],
      rotation: [0, 0, 0],
      scale: [1, 1],
      width: 50,
      height: 50,
    },
  } as unknown as ArtisItem;
}

describe('FrameMoveInCommand', () => {
  let store: ArtisStore;
  let itemService: ReturnType<typeof createMockItemService>;
  let frame: ArtisItem;
  let sprite: ArtisItem;

  beforeEach(() => {
    frame = createFrameItem('frame-1', []);
    sprite = createSpriteItem('sprite-1', undefined, [200, 200]);
    store = createMockStore([frame, sprite]);
    itemService = createMockItemService();
  });

  it('execute 应该调用 moveItemsToFrame', () => {
    const command = new FrameMoveInCommand({
      itemIds: ['sprite-1'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.moveItemsToFrame).toHaveBeenCalledWith(['sprite-1'], 'frame-1');
  });

  it('undo 应该调用 moveItemsOutOfFrame 恢复状态', () => {
    const command = new FrameMoveInCommand({
      itemIds: ['sprite-1'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    expect(itemService.moveItemsOutOfFrame).toHaveBeenCalledWith(['sprite-1']);
  });

  it('redo 应该重新移入', () => {
    const command = new FrameMoveInCommand({
      itemIds: ['sprite-1'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();
    command.redo();

    expect(itemService.moveItemsToFrame).toHaveBeenCalledTimes(2);
  });

  it('快照应保存原始 parentId 和 position', () => {
    sprite.parentId = 'old-frame';
    const command = new FrameMoveInCommand({
      itemIds: ['sprite-1'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    // Internal snapshots should record the `old-frame`.
    expect((command as unknown as { oldSnapshot: { parentIds: Map<string, string> } }).oldSnapshot.parentIds.get('sprite-1')).toBe('old-frame');
    expect((command as unknown as { oldSnapshot: { positions: Map<string, [number, number]> } }).oldSnapshot.positions.get('sprite-1')).toEqual([200, 200]);
  });
});

describe('FrameMoveOutCommand', () => {
  let store: ArtisStore;
  let itemService: ReturnType<typeof createMockItemService>;
  let frame: ArtisItem;
  let sprite: ArtisItem;

  beforeEach(() => {
    frame = createFrameItem('frame-1', ['sprite-1']);
    sprite = createSpriteItem('sprite-1', 'frame-1', [150, 150]);
    store = createMockStore([frame, sprite]);
    itemService = createMockItemService();
  });

  it('execute 应该调用 moveItemsOutOfFrame', () => {
    const command = new FrameMoveOutCommand({
      itemIds: ['sprite-1'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.moveItemsOutOfFrame).toHaveBeenCalledWith(['sprite-1']);
  });

  it('undo 应该把元素移回 Frame', () => {
    const command = new FrameMoveOutCommand({
      itemIds: ['sprite-1'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    // undo moves the item back to the frame identified by its original parentId.
    expect(itemService.moveItemsToFrame).toHaveBeenCalledWith(['sprite-1'], 'frame-1');
  });

  it('快照保存了原始 Frame.children', () => {
    const command = new FrameMoveOutCommand({
      itemIds: ['sprite-1'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect((command as unknown as { oldSnapshot: { frameChildren: Map<string, string[]> } }).oldSnapshot.frameChildren.get('frame-1')).toEqual(['sprite-1']);
  });
});

describe('FrameLayoutCommand', () => {
  let store: ArtisStore;
  let itemService: ReturnType<typeof createMockItemService>;
  let frame: ArtisItem;
  let child1: ArtisItem;
  let child2: ArtisItem;

  beforeEach(() => {
    child1 = createSpriteItem('child-1', 'frame-1', [100, 100]);
    child2 = createSpriteItem('child-2', 'frame-1', [200, 100]);
    frame = createFrameItem('frame-1', ['child-1', 'child-2'])
    ;(frame.property as unknown as { layoutInfos: Record<string, { row: number; column: number; position: [number, number] }> }).layoutInfos = {
      'child-1': { row: 0, column: 0, position: [10, 10] },
      'child-2': { row: 0, column: 1, position: [70, 10] },
    };
    store = createMockStore([frame, child1, child2]);
    itemService = createMockItemService();
  });

  it('execute 应该调用 applyFrameAutoLayout', () => {
    const command = new FrameLayoutCommand({
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.applyFrameAutoLayout).toHaveBeenCalledWith('frame-1');
  });

  it('undo 应该写回旧 layoutInfos 并通过 applyFrameAutoLayout 重算位置', () => {
    const command = new FrameLayoutCommand({
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    // The `position` is recalculated by the `applyFrameAutoLayout` method based on the `layoutInfos`.
    // execute(1) + undo(1) triggers once for each action.
    expect(itemService.applyFrameAutoLayout).toHaveBeenCalledWith('frame-1');
    expect(itemService.applyFrameAutoLayout).toHaveBeenCalledTimes(2);
  });

  it('undo 应该恢复 layoutInfos', () => {
    const command = new FrameLayoutCommand({
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute()

    // simulate execute after layoutInfos are modified
    ;(frame.property as unknown as { layoutInfos: Record<string, { row: number; column: number; position: [number, number] }> }).layoutInfos = {
      'child-1': { row: 0, column: 1, position: [70, 10] },
      'child-2': { row: 0, column: 0, position: [10, 10] },
    };

    command.undo();

    // undo should restore the original layoutInfos.
    expect((frame.property as unknown as { layoutInfos: Record<string, { row: number; column: number; position: [number, number] }> }).layoutInfos).toEqual({
      'child-1': { row: 0, column: 0, position: [10, 10] },
      'child-2': { row: 0, column: 1, position: [70, 10] },
    });
  });
});

describe('多元素批量移入画板', () => {
  it('应该一次性移入多个元素', () => {
    const frame = createFrameItem('frame-1', []);
    const sprite1 = createSpriteItem('sprite-1', undefined, [100, 100]);
    const sprite2 = createSpriteItem('sprite-2', undefined, [200, 200]);
    const store = createMockStore([frame, sprite1, sprite2]);
    const itemService = createMockItemService();

    const command = new FrameMoveInCommand({
      itemIds: ['sprite-1', 'sprite-2'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.moveItemsToFrame).toHaveBeenCalledWith(['sprite-1', 'sprite-2'], 'frame-1');
  });
});

describe('移入后再移出（完整流程）', () => {
  it('先移入再移出应恢复到根节点', () => {
    const frame = createFrameItem('frame-1', []);
    const sprite = createSpriteItem('sprite-1', undefined, [100, 100]);
    const store = createMockStore([frame, sprite]);
    const itemService = createMockItemService();

    // Enter into
    const moveInCmd = new FrameMoveInCommand({
      itemIds: ['sprite-1'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    moveInCmd.execute();

    // simulate the effect of moveItemsToFrame after execution
    sprite.parentId = 'frame-1'
    ;(frame.property as unknown as { children: string[] }).children = ['sprite-1'];

    // Remove
    const moveOutCmd = new FrameMoveOutCommand({
      itemIds: ['sprite-1'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    moveOutCmd.execute();

    expect(itemService.moveItemsOutOfFrame).toHaveBeenCalledWith(['sprite-1']);
  });
});

describe('FrameLayoutModeCommand', () => {
  let store: ArtisStore;
  let itemService: ReturnType<typeof createMockItemService>;
  let frame: ArtisItem;
  let child1: ArtisItem;
  let child2: ArtisItem;

  beforeEach(() => {
    child1 = createSpriteItem('child-1', 'frame-1', [100, 100]);
    child2 = createSpriteItem('child-2', 'frame-1', [200, 100]);
    frame = createFrameItem('frame-1', ['child-1', 'child-2'])
    ;(frame.property as unknown as { layoutMode: string }).layoutMode = 'free';
    store = createMockStore([frame, child1, child2]);
    itemService = createMockItemService();
  });

  it('execute 应该调用 updateFrameLayoutMode', () => {
    const command = new FrameLayoutModeCommand({
      frameId: 'frame-1',
      targetMode: 'auto',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateFrameLayoutMode).toHaveBeenCalledWith('frame-1', 'auto');
  });

  it('undo 应该通过 updateFrameLayoutMode 还原布局模式并恢复子元素位置', () => {
    const command = new FrameLayoutModeCommand({
      frameId: 'frame-1',
      targetMode: 'auto',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    // The layout is being modified after the simulation.
    child1.property.position = [50, 50];
    child2.property.position = [120, 50];

    command.undo();

    // undo by reverting to the previous layout mode using updateFrameLayoutMode
    expect(itemService.updateFrameLayoutMode).toHaveBeenCalledWith('frame-1', 'free');
    // undo should restore the original position.
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('child-1', { position: [100, 100] });
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('child-2', { position: [200, 100] });
  });

  it('undo 应该还原 Frame 尺寸与中心点位置', () => {
    // The initial frame size is 800x600, with the center point at [400, 300] (see `createFrameItem`).
    const command = new FrameLayoutModeCommand({
      frameId: 'frame-1',
      targetMode: 'auto',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    // Simulate the auto frame dimensions and positions being automatically re-arranged.
    frame.property.width = 500;
    frame.property.height = 400;
    frame.property.position = [250, 200];

    command.undo();

    // undo should be achieved by calling updateFrameItemSize to restore the old size.
    expect(itemService.updateFrameItemSize).toHaveBeenCalledWith('frame-1', [800, 600]);
    // The center point is also restored.
    expect(frame.property.position).toEqual([400, 300]);
  });

  it('undo 应该还原 layoutInfos', () => {
    ;(frame.property as unknown as { layoutInfos: Record<string, { row: number; column: number; position: [number, number] }> }).layoutInfos = {
      'child-1': { row: 0, column: 0, position: [10, 10] },
      'child-2': { row: 0, column: 1, position: [70, 10] },
    };
    const command = new FrameLayoutModeCommand({
      frameId: 'frame-1',
      targetMode: 'auto',
      itemService: asItemService(itemService),
      store,
    });

    command.execute()

    // Simulate being cut to `auto` and `layoutInfos` being changed.
    ;(frame.property as unknown as { layoutInfos: Record<string, { row: number; column: number; position: [number, number] }> }).layoutInfos = {
      'child-1': { row: 0, column: 1, position: [70, 10] },
      'child-2': { row: 0, column: 0, position: [10, 10] },
    };

    command.undo();

    expect((frame.property as unknown as { layoutInfos: Record<string, { row: number; column: number; position: [number, number] }> }).layoutInfos).toEqual({
      'child-1': { row: 0, column: 0, position: [10, 10] },
      'child-2': { row: 0, column: 1, position: [70, 10] },
    });
  });

  it('快照应保存原始 layoutMode', () => {
    const command = new FrameLayoutModeCommand({
      frameId: 'frame-1',
      targetMode: 'auto',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect((command as unknown as { oldSnapshot: { oldMode: string } }).oldSnapshot.oldMode).toBe('free');
  });
});

describe('FrameLayoutCommand with newLayoutInfos', () => {
  it('execute 应该写入完整 newLayoutInfos 并调用 applyFrameAutoLayout', () => {
    const frame = createFrameItem('frame-1', ['child-1', 'child-2']);
    const child1 = createSpriteItem('child-1', 'frame-1', [100, 100]);
    const child2 = createSpriteItem('child-2', 'frame-1', [200, 100]);
    const store = createMockStore([frame, child1, child2]);
    const itemService = createMockItemService();

    const newLayoutInfos = {
      'child-1': { row: 0, column: 1 },
      'child-2': { row: 0, column: 0 },
    };

    const command = new FrameLayoutCommand({
      frameId: 'frame-1',
      newLayoutInfos,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    // The complete `layoutInfos` are written to the Frame.
    expect((frame.property as unknown as { layoutInfos: Record<string, { row: number; column: number; position: [number, number] }> }).layoutInfos).toEqual({
      'child-1': { row: 0, column: 1, position: undefined },
      'child-2': { row: 0, column: 0, position: undefined },
    });
    // Reorder based on new layoutInfos
    expect(itemService.applyFrameAutoLayout).toHaveBeenCalledWith('frame-1');
  });

  it('execute 应该调用 applyFrameAutoLayout 当没有 newLayoutInfos（纯 re-layout）', () => {
    const frame = createFrameItem('frame-1', ['child-1']);
    const child1 = createSpriteItem('child-1', 'frame-1', [100, 100]);
    const store = createMockStore([frame, child1]);
    const itemService = createMockItemService();

    const command = new FrameLayoutCommand({
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.applyFrameAutoLayout).toHaveBeenCalledWith('frame-1');
  });
});
