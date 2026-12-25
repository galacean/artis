import { it, vi, expect, describe } from 'vitest';
import { TransformType } from '../../../../../../src/shared/gizmo';
import type { Gizmo, SelectionPlacementChange, GizmoTransformActionEvent } from '../../../../../../src/shared/gizmo';
import { TextRotateCommand, TextScaleCommand, TransformMoveCommand, TransformScaleCommand, TransformRotateCommand } from '../../../../../../src/core/command';
import { CommandService } from '../../../../../../src/core/command/command-service';
import { registerMoveSelectionCommandBinding, registerCornerRotationCommandBinding, registerResizeSelectionCommandBinding } from '../../../../../../src/core/gizmo/bindings/transform';
import type { CommandActionBinding, CommandBindingContext } from '../../../../../../src/core/gizmo/gizmo-command-binder';
import { HistoryManager } from '../../../../../../src/core/history';
import { ArtisItemType, TextItem } from '../../../../../../src/core/item';

/** Simulate subscription to observable events for testing. */
class TransformEventSource {
  readonly wireframe: { activeType: TransformType } = { activeType: TransformType.TRANSLATION };
  private binding?: CommandActionBinding;

  /**
   * Create a semantic event source.
   * @param type Gizmo operation type
   */
  constructor (readonly type: string) {}

  /**
   * Bind the command to the current event source that is validated.
   * @param binding Bind the transformation command.
   */
  bind (binding: CommandActionBinding): void {
    this.binding = binding;
  }

  /**
   * Convert the test phase name to a bound callback.
   * @param name Test event name
   * @param event Event payload field
   */
  emit (name: string, event: Record<string, unknown>): void {
    const source = this as unknown as Gizmo;
    const actionEvent = { source, ...event };

    if (name === 'mousedown') {
      this.binding?.actionstart?.(actionEvent);
    } else if (name === 'mousemove') {
      this.binding?.actionupdate?.(actionEvent);
    } else if (name === 'mouseup') {
      this.binding?.actioncommit?.(actionEvent);
    } else if (name === 'placementchange') {
      this.binding?.placementchange?.({ source, ...(event as SelectionPlacementChange) });
    }
  }

  /** Release the binding that has been mounted. */
  dispose (): void {
    this.binding?.dispose?.();
    this.binding = undefined;
  }
}

/** Create a source for the test binding, a variable element, and a service probe. */
function harness () {
  const resizeSelection = new TransformEventSource('resize-selection');
  const cornerRotation = new TransformEventSource('corner-rotation');
  const moveSelection = new TransformEventSource('move-selection');
  const item = {
    id: 'item-1',
    type: ArtisItemType.SPRITE,
    parentId: undefined as string | undefined,
    property: {
      position: [0, 0] as [number, number],
      scale: [1, 1] as [number, number],
      rotation: [0, 0, 0] as [number, number, number],
      width: 100,
      height: 100,
    },
  };
  const frame = {
    id: 'frame-1',
    type: ArtisItemType.FRAME,
    property: {
      position: [0, 0] as [number, number],
      scale: [1, 1] as [number, number],
      rotation: [0, 0, 0] as [number, number, number],
      width: 300,
      height: 200,
      children: [] as string[],
    },
  };
  const record = vi.fn();
  const beginBatch = vi.fn();
  const endBatch = vi.fn();
  const syncAllItemsFromPlayer = vi.fn();
  const moveItemsToFrame = vi.fn((itemIds: string[], frameId: string) => {
    for (const id of itemIds) {
      if (id === item.id) {
        item.parentId = frameId;
      }
      if (!frame.property.children.includes(id)) {
        frame.property.children.push(id);
      }
    }
  });
  const moveItemsOutOfFrame = vi.fn((itemIds: string[]) => {
    for (const id of itemIds) {
      if (id === item.id) {
        item.parentId = undefined;
      }
      frame.property.children = frame.property.children.filter(childId => childId !== id);
    }
  });
  const updateItemTransform = vi.fn((id: string, value: {
    position?: [number, number];
    scale?: [number, number];
    rotation?: number;
    width?: number;
    height?: number;
  }) => {
    if (id === item.id) {
      if (value.position) {
        item.property.position = [...value.position];
      }
      if (value.scale) {
        item.property.scale = [...value.scale];
      }
      if (value.rotation !== undefined) {
        item.property.rotation[2] = value.rotation;
      }
      if (value.width !== undefined) {
        item.property.width = value.width;
      }
      if (value.height !== undefined) {
        item.property.height = value.height;
      }
    }
  });
  const context = {
    editor2D: { getSelection: () => ({
      getSelectedIds: () => ['vfx-1'],
      clearSelectedItems: vi.fn(),
      addSelectedItems: vi.fn(),
      setSelectedItems: vi.fn(),
    }) },
    store: { items: [item, frame] },
    itemService: {
      toElementId: (id: string) => id === 'vfx-1' ? 'item-1' : id,
      toVfxItemId: (id: string) => id,
      syncAllItemsFromPlayer,
      moveItemsToFrame,
      moveItemsOutOfFrame,
      updateItemTransform,
      frames: { getFrame: () => ({ layoutMode: 'free' }) },
    },
    commandService: { record, beginBatch, endBatch },
    emit: vi.fn(),
  } as unknown as CommandBindingContext;

  resizeSelection.bind(registerResizeSelectionCommandBinding(context));
  cornerRotation.bind(registerCornerRotationCommandBinding(context));
  moveSelection.bind(registerMoveSelectionCommandBinding(context));
  /** Release the zoom binding. */
  const dispose = () => resizeSelection.dispose();
  /** Release the rotation binding. */
  const disposeRotation = () => cornerRotation.dispose();
  /** Release the movement binding. */
  const disposeMove = () => moveSelection.dispose();

  return {
    resizeSelection,
    cornerRotation,
    moveSelection,
    item,
    record,
    beginBatch,
    endBatch,
    dispose,
    disposeRotation,
    disposeMove,
    moveItemsToFrame,
    moveItemsOutOfFrame,
    updateItemTransform,
  };
}

describe('Selection transform command bindings', () => {
  it('单选 Card 缩放时逐帧将临时 scale 吸收到排版尺寸', () => {
    const card = {
      id: 'card-1',
      type: ArtisItemType.CARD,
      property: {
        position: [0, 0] as [number, number],
        scale: [1, 1] as [number, number],
        rotation: [0, 0, 0] as [number, number, number],
        width: 400,
        height: 240,
      },
    };
    const playerTransform = {
      size: { x: 400, y: 240 },
      scale: { x: 1, y: 1, z: 1 },
      setSize: vi.fn((x: number, y: number) => {
        playerTransform.size.x = x;
        playerTransform.size.y = y;
      }),
      setScale: vi.fn((x: number, y: number, z: number) => {
        playerTransform.scale.x = x;
        playerTransform.scale.y = y;
        playerTransform.scale.z = z;
      }),
    };
    const emit = vi.fn();
    const syncAllItemsFromPlayer = vi.fn();
    const context = {
      editor2D: { getSelection: () => ({ getSelectedIds: () => ['card-vfx'] }) },
      store: { items: [card] },
      itemService: {
        toElementId: (id: string) => id === 'card-vfx' ? 'card-1' : id,
        findPlayerItemById: () => ({ transform: playerTransform }),
        syncAllItemsFromPlayer,
      },
      commandService: { record: vi.fn(), beginBatch: vi.fn(), endBatch: vi.fn() },
      resolveResizeBehavior: () => 'resize',
      emit,
    } as unknown as CommandBindingContext;
    const source = new TransformEventSource('resize-selection');

    source.bind(registerResizeSelectionCommandBinding(context));

    source.emit('mousedown', { transformType: TransformType.SCALE });
    playerTransform.scale.x = 0.5;
    playerTransform.scale.y = 1.5;
    source.emit('mousemove', { transformType: TransformType.SCALE });

    expect(card.property.width).toBe(200);
    expect(card.property.height).toBe(360);
    expect(emit).toHaveBeenLastCalledWith('item.propertychange', {
      id: 'card-1',
      propertyKeys: ['position', 'width', 'height'],
    });
    expect(playerTransform.setSize).toHaveBeenLastCalledWith(200, 360);
    expect(playerTransform.setScale).toHaveBeenLastCalledWith(1, 1, 1);

    // Later Gizmo frames still output absolute scale from the pointer-down snapshot; do not repeatedly multiply already absorbed dimensions.
    playerTransform.scale.x = 0.75;
    playerTransform.scale.y = 1.25;
    source.emit('mousemove', { transformType: TransformType.SCALE });

    expect(card.property.width).toBe(300);
    expect(card.property.height).toBe(300);
    expect(playerTransform.setSize).toHaveBeenLastCalledWith(300, 300);
    expect(playerTransform.setScale).toHaveBeenLastCalledWith(1, 1, 1);

    source.emit('mouseup', { transformType: TransformType.SCALE });

    expect(playerTransform.setSize).toHaveBeenLastCalledWith(300, 300);
    expect(playerTransform.setScale).toHaveBeenLastCalledWith(1, 1, 1);
    expect(syncAllItemsFromPlayer).toHaveBeenCalledOnce();
  });

  it('autoScale Card 保留整体缩放，不把 scale 吸收到排版尺寸', () => {
    const card = {
      id: 'card-1',
      type: ArtisItemType.CARD,
      property: {
        position: [0, 0] as [number, number],
        scale: [1, 1] as [number, number],
        rotation: [0, 0, 0] as [number, number, number],
        width: 400,
        height: 240,
      },
    };
    const playerTransform = {
      size: { x: 400, y: 240 },
      scale: { x: 1, y: 1, z: 1 },
      setSize: vi.fn(),
      setScale: vi.fn(),
    };
    const emit = vi.fn();
    const syncAllItemsFromPlayer = vi.fn();
    const context = {
      editor2D: { getSelection: () => ({ getSelectedIds: () => ['card-vfx'] }) },
      store: { items: [card] },
      itemService: {
        toElementId: (id: string) => id === 'card-vfx' ? 'card-1' : id,
        findPlayerItemById: () => ({ transform: playerTransform }),
        syncAllItemsFromPlayer,
      },
      commandService: { record: vi.fn(), beginBatch: vi.fn(), endBatch: vi.fn() },
      resolveResizeBehavior: () => 'scale',
      emit,
    } as unknown as CommandBindingContext;
    const source = new TransformEventSource('resize-selection');

    source.bind(registerResizeSelectionCommandBinding(context));

    source.emit('mousedown', { transformType: TransformType.SCALE });
    playerTransform.scale.x = 1.5;
    playerTransform.scale.y = 1.5;
    source.emit('mousemove', { transformType: TransformType.SCALE });

    expect(card.property.width).toBe(400);
    expect(card.property.height).toBe(240);
    expect(playerTransform.setSize).not.toHaveBeenCalled();
    expect(playerTransform.setScale).not.toHaveBeenCalled();
    expect(emit).toHaveBeenLastCalledWith('item.propertychange', {
      id: 'card-1',
      propertyKeys: ['position'],
    });

    source.emit('mouseup', { transformType: TransformType.SCALE });

    expect(syncAllItemsFromPlayer).toHaveBeenCalledOnce();
  });

  it('自动高度 Card 缩放时只更新宽度并保留内容测得的最终高度', () => {
    const card = {
      id: 'card-1',
      type: ArtisItemType.CARD,
      property: {
        position: [0, 0] as [number, number],
        scale: [1, 1] as [number, number],
        rotation: [0, 0, 0] as [number, number, number],
        width: 400,
        height: 240,
      },
    };
    const playerTransform = {
      size: { x: 400, y: 240 },
      scale: { x: 1, y: 1, z: 1 },
      setSize: vi.fn((x: number, y: number) => {
        playerTransform.size.x = x;
        playerTransform.size.y = y;
      }),
      setScale: vi.fn((x: number, y: number, z: number) => {
        playerTransform.scale.x = x;
        playerTransform.scale.y = y;
        playerTransform.scale.z = z;
      }),
    };
    const emit = vi.fn();
    const context = {
      editor2D: { getSelection: () => ({ getSelectedIds: () => ['card-vfx'] }) },
      store: { items: [card] },
      itemService: {
        toElementId: (id: string) => id === 'card-vfx' ? 'card-1' : id,
        findPlayerItemById: () => ({ transform: playerTransform }),
        syncAllItemsFromPlayer: vi.fn(),
      },
      commandService: { record: vi.fn(), beginBatch: vi.fn(), endBatch: vi.fn() },
      resolveResizeBehavior: () => 'resize-x',
      emit,
    } as unknown as CommandBindingContext;
    const source = new TransformEventSource('resize-selection');

    source.bind(registerResizeSelectionCommandBinding(context));

    source.emit('mousedown', { transformType: TransformType.SCALE });
    playerTransform.scale.x = 0.5;
    playerTransform.scale.y = 1;
    source.emit('mousemove', { transformType: TransformType.SCALE });

    expect(card.property.width).toBe(200);
    expect(card.property.height).toBe(240);
    expect(emit).toHaveBeenLastCalledWith('item.propertychange', {
      id: 'card-1',
      propertyKeys: ['position', 'width'],
    });
    expect(playerTransform.setSize).toHaveBeenLastCalledWith(200, 240);
    expect(playerTransform.setScale).toHaveBeenLastCalledWith(1, 1, 1);

    // If auto height writes a new height during the same drag, commit must not restore the pointer-down height.
    card.property.height = 300;
    playerTransform.size.y = 300;
    source.emit('mouseup', { transformType: TransformType.SCALE });

    expect(playerTransform.setSize).toHaveBeenCalledWith(200, 300);
    expect(playerTransform.setScale).toHaveBeenCalledWith(1, 1, 1);
  });

  it('依次移动两个元素时分别入栈，每次 undo 只撤销最后一次移动', () => {
    const history = new HistoryManager();
    const commandService = new CommandService(history);
    const first = {
      id: 'first',
      type: ArtisItemType.SPRITE,
      property: {
        position: [0, 0] as [number, number],
        scale: [1, 1] as [number, number],
        rotation: [0, 0, 0] as [number, number, number],
        width: 100,
        height: 100,
      },
    };
    const second = {
      id: 'second',
      type: ArtisItemType.SPRITE,
      property: {
        position: [0, 0] as [number, number],
        scale: [1, 1] as [number, number],
        rotation: [0, 0, 0] as [number, number, number],
        width: 100,
        height: 100,
      },
    };
    let selectedIds = ['first'];
    const items = [first, second];
    const context = {
      editor2D: { getSelection: () => ({ getSelectedIds: () => selectedIds }) },
      store: { items },
      itemService: {
        toElementId: (id: string) => id,
        syncAllItemsFromPlayer: vi.fn(),
        updateItemTransform: (id: string, value: { position?: [number, number] }) => {
          const item = items.find(candidate => candidate.id === id);

          if (item && value.position) {
            item.property.position = [...value.position];
          }
        },
      },
      commandService,
      emit: vi.fn(),
    } as unknown as CommandBindingContext;
    const binding = registerMoveSelectionCommandBinding(context);
    const source = { type: 'move-selection' } as Gizmo;
    const action = { source, transformType: TransformType.TRANSLATION };

    binding.actionstart?.(action);
    first.property.position = [10, 0];
    binding.actioncommit?.(action);

    selectedIds = ['second'];
    binding.actionstart?.(action);
    second.property.position = [20, 0];
    binding.actioncommit?.(action);

    expect(history.getHistory()).toHaveLength(2);
    history.undo();
    expect(first.property.position).toEqual([10, 0]);
    expect(second.property.position).toEqual([0, 0]);

    history.undo();
    expect(first.property.position).toEqual([0, 0]);
  });

  it('CornerRotation 使用独立 ROTATION 事务记录旋转命令', () => {
    const context = harness();

    context.cornerRotation.emit('mousedown', {
      transformType: TransformType.ROTATION,
    });
    context.item.property.rotation[2] = 35;
    context.cornerRotation.emit('mouseup', {
      transformType: TransformType.ROTATION,
    });

    expect(context.record).toHaveBeenCalledOnce();
    expect(context.record.mock.calls[0][0]).toBeInstanceOf(TransformRotateCommand);
    context.disposeRotation();
  });

  it('镜像 resize 的 undo/redo 同时恢复 scale 和矩阵分解产生的 rotation', () => {
    const mirroredTransforms: { scale: [number, number]; rotation: number }[] = [
      // The image matrix is decomposed into X negative scaling + 180° rotation.
      { scale: [-1, 1], rotation: 180 },
      // The double-axis mirror matrix is decomposed into a scaling factor and a 180-degree rotation.
      { scale: [1, 1], rotation: 180 },
    ];

    for (const mirrored of mirroredTransforms) {
      const context = harness();

      context.resizeSelection.wireframe.activeType = TransformType.SCALE;
      context.resizeSelection.emit('mousedown', { transformType: TransformType.SCALE });
      context.item.property.scale = mirrored.scale;
      context.item.property.rotation[2] = mirrored.rotation;
      context.resizeSelection.emit('mouseup', { transformType: TransformType.SCALE });

      const command = context.record.mock.calls[0][0] as TransformScaleCommand;

      expect(command).toBeInstanceOf(TransformScaleCommand);

      context.updateItemTransform.mockClear();
      command.undo();
      expect(context.updateItemTransform).toHaveBeenLastCalledWith('item-1', {
        position: [0, 0],
        scale: [1, 1],
        rotation: 0,
        width: 100,
        height: 100,
      });

      command.redo();
      expect(context.updateItemTransform).toHaveBeenLastCalledWith('item-1', {
        position: [0, 0],
        scale: mirrored.scale,
        rotation: mirrored.rotation,
        width: 100,
        height: 100,
      });
    }
  });

  it('文字镜像缩放的 undo/redo 同时恢复 scale 和 rotation', () => {
    const text = new TextItem({
      id: 'text-1',
      name: 'text',
      property: {
        position: [10, 20],
        scale: [1, 1],
        rotation: [0, 0, 0],
        width: 100,
        height: 40,
        text: 'Hello',
        fontSize: 24,
        lineHeight: 28,
      },
    });
    const source = new TransformEventSource('resize-selection');
    const record = vi.fn();
    const updateItemTransform = vi.fn();
    const context = {
      editor2D: { getSelection: () => ({ getSelectedIds: () => ['text-vfx'] }) },
      store: { items: [text] },
      itemService: {
        toElementId: (id: string) => id === 'text-vfx' ? 'text-1' : id,
        syncAllItemsFromPlayer: vi.fn(),
        updateTextItemBox: vi.fn(),
        updateItemTransform,
      },
      commandService: { record, beginBatch: vi.fn(), endBatch: vi.fn() },
      emit: vi.fn(),
    } as unknown as CommandBindingContext;

    source.bind(registerResizeSelectionCommandBinding(context));
    source.emit('mousedown', { transformType: TransformType.SCALE });
    text.property.scale = [-1, 1];
    text.property.rotation[2] = Math.PI;
    source.emit('mouseup', { transformType: TransformType.SCALE });

    const command = record.mock.calls[0][0] as TextScaleCommand;

    expect(command).toBeInstanceOf(TextScaleCommand);
    command.undo();
    expect(updateItemTransform).toHaveBeenLastCalledWith('text-1', { rotation: 0 });

    command.redo();
    expect(updateItemTransform).toHaveBeenLastCalledWith('text-1', { rotation: Math.PI });
    source.dispose();
  });

  it('文字旋转绑定记录的 undo/redo 快照包含原始与最终位置和角度', () => {
    const text = new TextItem({
      id: 'text-1',
      name: 'text',
      property: {
        position: [10, 20],
        scale: [1, 1],
        rotation: [0, 0, 0.25],
        width: 100,
        height: 40,
        text: 'Hello',
        fontSize: 24,
        lineHeight: 28,
      },
    });
    const source = new TransformEventSource('corner-rotation');
    const record = vi.fn();
    const updateItemTransform = vi.fn();
    const context = {
      editor2D: { getSelection: () => ({ getSelectedIds: () => ['text-vfx'] }) },
      store: { items: [text] },
      itemService: {
        toElementId: (id: string) => id === 'text-vfx' ? 'text-1' : id,
        syncAllItemsFromPlayer: vi.fn(),
        updateItemTransform,
      },
      commandService: { record, beginBatch: vi.fn(), endBatch: vi.fn() },
      emit: vi.fn(),
    } as unknown as CommandBindingContext;

    source.bind(registerCornerRotationCommandBinding(context));
    source.emit('mousedown', { transformType: TransformType.ROTATION });
    text.property.position = [30, 40];
    text.property.rotation[2] = 1.25;
    source.emit('mouseup', { transformType: TransformType.ROTATION });

    const command = record.mock.calls[0][0] as TextRotateCommand;

    expect(command).toBeInstanceOf(TextRotateCommand);
    command.undo();
    expect(updateItemTransform).toHaveBeenLastCalledWith('text-1', {
      rotation: 0.25,
      position: [10, 20],
    });

    command.redo();
    expect(updateItemTransform).toHaveBeenLastCalledWith('text-1', {
      rotation: 1.25,
      position: [30, 40],
    });
    source.dispose();
  });

  it('MoveSelection 一次拖拽只记录一个 TransformMoveCommand', () => {
    const context = harness();

    context.moveSelection.emit('mousedown', { transformType: TransformType.TRANSLATION });
    context.item.property.position = [12, -4];
    context.moveSelection.emit('mouseup', { transformType: TransformType.TRANSLATION });

    expect(context.beginBatch).toHaveBeenCalledOnce();
    expect(context.endBatch).toHaveBeenCalledOnce();
    expect(context.record).toHaveBeenCalledOnce();
    expect(context.record.mock.calls[0][0]).toBeInstanceOf(TransformMoveCommand);
  });

  it('MoveSelection 仅为直接移动的顶层元素记录命令', () => {
    const group = {
      id: 'group',
      type: ArtisItemType.GROUP,
      property: {
        position: [0, 0] as [number, number],
        scale: [1, 1] as [number, number],
        rotation: [0, 0, 0] as [number, number, number],
        width: 100,
        height: 100,
        children: ['child'],
      },
    };
    const child = {
      id: 'child',
      type: ArtisItemType.SPRITE,
      parentId: 'group',
      property: {
        position: [10, 0] as [number, number],
        scale: [1, 1] as [number, number],
        rotation: [0, 0, 0] as [number, number, number],
        width: 20,
        height: 20,
      },
    };
    const other = {
      id: 'other',
      type: ArtisItemType.SPRITE,
      property: {
        position: [200, 0] as [number, number],
        scale: [1, 1] as [number, number],
        rotation: [0, 0, 0] as [number, number, number],
        width: 20,
        height: 20,
      },
    };
    const record = vi.fn();
    const context = {
      editor2D: { getSelection: () => ({ getSelectedIds: () => ['vfx-group', 'vfx-child', 'vfx-other'] }) },
      store: { items: [group, child, other] },
      itemService: {
        toElementId: (id: string) => id.replace('vfx-', ''),
        syncAllItemsFromPlayer: vi.fn(),
      },
      commandService: { record, beginBatch: vi.fn(), endBatch: vi.fn() },
      emit: vi.fn(),
    } as unknown as CommandBindingContext;
    const binding = registerMoveSelectionCommandBinding(context);
    const source = { type: 'move-selection' } as Gizmo;

    binding.actionstart?.({
      source,
      transformType: TransformType.TRANSLATION,
      itemIds: ['vfx-group', 'vfx-other'],
    } as GizmoTransformActionEvent);
    group.property.position = [12, -4];
    child.property.position = [22, -4];
    other.property.position = [212, -4];
    binding.actioncommit?.({ source, transformType: TransformType.TRANSLATION } as GizmoTransformActionEvent);

    const command = record.mock.calls[0][0] as TransformMoveCommand;

    expect(command).toBeInstanceOf(TransformMoveCommand);
    expect(command.itemIds).toEqual(['group', 'other']);
    expect(command.oldPositions.has('child')).toBe(false);
  });

  it('ResizeSelection 与 MoveSelection 使用独立事务，分别 dispose', () => {
    const context = harness();

    context.resizeSelection.emit('mousedown', { transformType: TransformType.TRANSLATION });
    context.item.property.position = [5, 0];
    context.resizeSelection.emit('mouseup', { transformType: TransformType.TRANSLATION });
    expect(context.record).toHaveBeenCalledOnce();

    context.dispose();
    context.moveSelection.emit('mousedown', { transformType: TransformType.TRANSLATION });
    context.item.property.position = [10, 0];
    context.moveSelection.emit('mouseup', { transformType: TransformType.TRANSLATION });
    expect(context.record).toHaveBeenCalledTimes(2);

    context.disposeMove();
    context.moveSelection.emit('mousedown', { transformType: TransformType.TRANSLATION });
    context.item.property.position = [15, 0];
    context.moveSelection.emit('mouseup', { transformType: TransformType.TRANSLATION });
    expect(context.record).toHaveBeenCalledTimes(2);
  });

  it('applies placement synchronously and only drops pending history state when the binding is released', () => {
    const context = harness();

    context.moveSelection.emit('mousedown', {
      transformType: TransformType.TRANSLATION,
    });
    context.moveSelection.emit('placementchange', {
      type: 'moveIn',
      itemIds: ['item-1'],
      targetFrameId: 'frame-1',
    });
    context.item.property.position = [12, -4];

    expect(context.moveItemsToFrame).toHaveBeenCalledWith(['item-1'], 'frame-1');

    context.disposeMove();

    expect(context.moveItemsOutOfFrame).not.toHaveBeenCalled();
    expect(context.updateItemTransform).not.toHaveBeenCalled();
    expect(context.item.parentId).toBe('frame-1');
    expect(context.item.property.position).toEqual([12, -4]);
    expect(context.record).not.toHaveBeenCalled();
  });
});
