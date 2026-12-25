import { it, vi, expect, describe } from 'vitest';
import {
  ItemCreateType,
  penConfig,
  shapeConfig,
  shapeProperties,
  Vector2,
  Vector3,
} from '../../../../../../src/shared';
import type {
  GizmoActionEvent,
  GizmoItemCreateActionEvent,
  ShapeDrawingActionEvent,
} from '../../../../../../src/shared';
import type { ItemCreateCommand } from '../../../../../../src/core/command';
import { createGeometryCommandBinding, createItemCreateCommandBinding } from '../../../../../../src/core/gizmo/bindings/create';
import type { CommandBindingContext, CommandBindingFactory } from '../../../../../../src/core/gizmo/gizmo-command-binder';

/**
 * Create a Frame event during the drag phase.
 * @param phaseSize Current Frame dimensions
 * @param children Captures the ID of the captured runtime child element.
 */
function createFrameEvent (
  phaseSize: [number, number],
  children: string[] = [],
): GizmoItemCreateActionEvent {
  return {
    source: { type: 'item-create' } as GizmoItemCreateActionEvent['source'],
    createInfo: {
      type: ItemCreateType.FRAME,
      id: 'frame-seed',
      position: [100 + phaseSize[0] / 2, 100 + phaseSize[1] / 2],
      info: {
        position: [100 + phaseSize[0] / 2, 100 + phaseSize[1] / 2],
        size: phaseSize,
        children,
      },
    },
  };
}

/**
 * Create a `Text` element and an event.
 * @param width Current drag width
 */
function createTextEvent (width: number, type: ItemCreateType.TEXT | ItemCreateType.RICH_TEXT = ItemCreateType.TEXT): GizmoItemCreateActionEvent {
  return {
    source: { type: 'item-create' } as GizmoItemCreateActionEvent['source'],
    createInfo: {
      type,
      id: 'text-seed',
      position: [100 + width / 2, 120],
      info: {
        position: [100 + width / 2, 120],
        width,
      },
    },
  };
}

/**
 * Adapt the dedicated creation event to a general operation contract.
 * @param event Create an event.
 */
function asActionEvent (event: GizmoItemCreateActionEvent): GizmoActionEvent {
  return event;
}

/** Create a binding test constructor and zone probe for the element. */
function createHarness (factory: CommandBindingFactory = createItemCreateCommandBinding, unit = 1) {
  const command = {
    createdIds: ['frame-runtime'],
    updateInteractive: vi.fn(),
  } as unknown as ItemCreateCommand;
  const beginInteraction = vi.fn(() => command);
  const execute = vi.fn(() => command);
  const endInteraction = vi.fn();
  const cancelInteraction = vi.fn();
  const setSelectedItems = vi.fn();
  const emit = vi.fn<CommandBindingContext['emit']>();
  const notifyItemCreated = vi.fn<CommandBindingContext['notifyItemCreated']>();
  const enterMoveState = vi.fn();
  const beginCreatedTextEditing = vi.fn();
  const mode = {};
  const context = {
    commandService: { beginInteraction, execute, endInteraction, cancelInteraction },
    itemService: {
      toElementId: (id: string) => `element:${id}`,
      toVfxItemId: (id: string) => `vfx:${id}`,
    },
    editor2D: { getSelection: () => ({ setSelectedItems }), getActiveEditMode: () => mode },
    interactionService: {
      getWorldSizeByPixelSize: () => new Vector3(unit, unit, 0),
      projectPoint: (point: Vector3) => new Vector2(point.x, point.y),
      getPixelPositionByViewPoint: (point: Vector2) => point,
    },
    emit,
    notifyItemCreated,
    enterMoveState,
    beginCreatedTextEditing,
  } as unknown as CommandBindingContext;

  return {
    binding: factory(context),
    command,
    beginInteraction,
    execute,
    endInteraction,
    cancelInteraction,
    setSelectedItems,
    emit,
    notifyItemCreated,
    enterMoveState,
    beginCreatedTextEditing,
  };
}

describe('ItemCreateGizmo command binding', () => {
  it('Frame 拖拽只在 actioncommit 创建一次', () => {
    const harness = createHarness();

    harness.binding.actioncommit?.(asActionEvent(createFrameEvent([120, 90], ['runtime-child'])));

    expect(harness.beginInteraction).not.toHaveBeenCalled();
    expect(harness.execute).toHaveBeenCalledTimes(1);
    expect(harness.execute).toHaveBeenCalledWith('item.create', {
      schemas: expect.objectContaining({
        id: 'frame-seed',
        property: expect.objectContaining({
          width: 120,
          height: 90,
          children: ['element:runtime-child'],
        }),
      }),
    });
    expect(harness.setSelectedItems).toHaveBeenCalledWith(['vfx:frame-runtime']);
    expect(harness.notifyItemCreated).toHaveBeenCalledOnce();
    expect(harness.enterMoveState).toHaveBeenCalledOnce();
    expect(harness.beginCreatedTextEditing).not.toHaveBeenCalled();
  });

  it('Text 首个有效 Drag 立即创建，后续 Drag 更新同一个 Command，mouseup 后进入编辑态', () => {
    const harness = createHarness();

    harness.binding.actionstart?.(asActionEvent(createTextEvent(60)));
    expect(harness.beginInteraction).toHaveBeenCalledTimes(1);
    expect(harness.beginInteraction).toHaveBeenCalledWith('item.create', {
      schemas: expect.objectContaining({
        property: expect.objectContaining({ width: 60, position: [130, 120] }),
      }),
    });
    expect(harness.enterMoveState).not.toHaveBeenCalled();
    expect(harness.beginCreatedTextEditing).not.toHaveBeenCalled();

    harness.binding.actionupdate?.(asActionEvent(createTextEvent(100)));
    expect(harness.command.updateInteractive).toHaveBeenLastCalledWith(expect.objectContaining({
      property: expect.objectContaining({ width: 100, position: [150, 120] }),
    }));

    harness.binding.actioncommit?.(asActionEvent(createTextEvent(140)));
    expect(harness.command.updateInteractive).toHaveBeenLastCalledWith(expect.objectContaining({
      property: expect.objectContaining({ width: 140, position: [170, 120] }),
    }));
    expect(harness.endInteraction).toHaveBeenCalledOnce();
    expect(harness.execute).not.toHaveBeenCalled();
    expect(harness.notifyItemCreated).toHaveBeenCalledOnce();
    expect(harness.enterMoveState).toHaveBeenCalledOnce();
    expect(harness.beginCreatedTextEditing).toHaveBeenCalledOnce();
    expect(harness.endInteraction.mock.invocationCallOrder[0])
      .toBeLessThan(harness.beginCreatedTextEditing.mock.invocationCallOrder[0]);
    expect(harness.enterMoveState.mock.invocationCallOrder[0])
      .toBeLessThan(harness.beginCreatedTextEditing.mock.invocationCallOrder[0]);
  });

  it('富文本拖拽提交最终宽度，并开启原位编辑', () => {
    const harness = createHarness();

    harness.binding.actionstart?.(createTextEvent(60, ItemCreateType.RICH_TEXT));
    harness.binding.actionupdate?.(createTextEvent(100, ItemCreateType.RICH_TEXT));
    harness.binding.actioncommit?.(createTextEvent(140, ItemCreateType.RICH_TEXT));

    expect(harness.beginInteraction).toHaveBeenCalledOnce();
    expect(harness.command.updateInteractive).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'richtext',
      property: expect.objectContaining({ width: 140, position: [170, 120] }),
    }));
    expect(harness.endInteraction).toHaveBeenCalledOnce();
    expect(harness.beginCreatedTextEditing).toHaveBeenCalledOnce();
  });

  it('纯点击只在 actioncommit 创建一次', () => {
    const harness = createHarness();
    const event: GizmoItemCreateActionEvent = {
      source: { type: 'item-create' } as GizmoItemCreateActionEvent['source'],
      createInfo: {
        type: ItemCreateType.TEXT,
        id: 'text-seed',
        position: [30, 40],
      },
    };

    harness.binding.actioncommit?.(asActionEvent(event));

    expect(harness.beginInteraction).not.toHaveBeenCalled();
    expect(harness.execute).toHaveBeenCalledTimes(1);
    expect(harness.execute).toHaveBeenCalledWith('item.create', {
      schemas: expect.objectContaining({
        id: 'text-seed',
        property: expect.objectContaining({ position: [30, 40], width: 300 }),
      }),
    });
    expect(harness.enterMoveState).toHaveBeenCalledOnce();
    expect(harness.beginCreatedTextEditing).toHaveBeenCalledOnce();
  });

  it('取消拖拽会撤销首帧已创建的元素', () => {
    const harness = createHarness();

    harness.binding.actionstart?.(asActionEvent(createTextEvent(60)));
    const canceledEvent = { ...createTextEvent(80), canceled: true };

    harness.binding.actioncommit?.(asActionEvent(canceledEvent));

    expect(harness.cancelInteraction).toHaveBeenCalledOnce();
    expect(harness.endInteraction).not.toHaveBeenCalled();
    expect(harness.notifyItemCreated).not.toHaveBeenCalled();
    expect(harness.enterMoveState).not.toHaveBeenCalled();
    expect(harness.beginCreatedTextEditing).not.toHaveBeenCalled();
  });
});

describe('Geometry creation notifications', () => {
  it.each([
    { kind: 'shape', properties: shapeProperties(shapeConfig.defaults), geometry: { shapeType: 'rect', center: { x: 20, y: 30 }, width: 40, height: 50, roundness: 4 } },
    { kind: 'pen', properties: shapeProperties(penConfig.defaults, false), path: { points: [{ x: 20, y: 30 }, { x: 60, y: 80 }], easingIns: [], easingOuts: [], shapes: [] } },
  ] satisfies NonNullable<ShapeDrawingActionEvent['create']>[])('notifies the defined $kind type once after commit', create => {
    const harness = createHarness(createGeometryCommandBinding, 0.5);
    const event: ShapeDrawingActionEvent = {
      source: { type: 'shape-drawing' } as ShapeDrawingActionEvent['source'],
      sessionId: 1,
      phase: 'start',
      create,
    };

    harness.binding.actionstart?.(event);
    expect(harness.emit).not.toHaveBeenCalled();
    harness.binding.actioncommit?.({ ...event, phase: 'commit' } as ShapeDrawingActionEvent);

    const property = {
      position: [20, 30],
      width: 80,
      height: 100,
      ...(create.kind === 'shape' ? { shape: { type: 'rect', roundness: 8 } } : {
        path: expect.objectContaining({ points: [{ x: 0, y: 0 }, { x: 80, y: 100 }] }),
      }),
    };

    expect(harness.command.updateInteractive).toHaveBeenLastCalledWith(expect.objectContaining({
      type: create.kind, property: expect.objectContaining(property),
    }));
    expect(harness.endInteraction).toHaveBeenCalledOnce();
    expect(harness.notifyItemCreated).not.toHaveBeenCalled();
    expect(harness.emit).toHaveBeenCalledExactlyOnceWith('item.geometryCreate', {
      type: create.kind,
      id: harness.command.createdIds[0],
      position: [20, 30],
      width: 80,
    });
    expect(harness.endInteraction.mock.invocationCallOrder[0])
      .toBeLessThan(harness.emit.mock.invocationCallOrder[0]);
  });
});
