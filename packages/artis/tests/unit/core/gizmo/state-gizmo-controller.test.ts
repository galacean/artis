import { afterEach, it, vi, expect, describe } from 'vitest';
import type {
  GizmoTool} from '../../../../src/shared/gizmo';
import {
  ConfigManager,
  HandGizmoTool,
  MoveGizmoTool,
  ItemCreateType,
  LoadingManager,
} from '../../../../src/shared/gizmo';
import { EventEmitter } from '../../../../src/shared';
import type { EditMode, GeometryGizmoHost } from '../../../../src/shared';
import { BaseState, MoveState, StateManager, createStatesByIds, OfficialStateId } from '../../../../src/core/state';
import { GizmoRegistry } from '../../../../src/core/gizmo/gizmo-registry';
import { StateGizmoController } from '../../../../src/core/gizmo/state-gizmo-controller';

const cleanups: (() => void)[] = [];

afterEach(() => cleanups.splice(0).forEach(cleanup => cleanup()));

/** Construct a shared observable test runtime for state, Gizmo registry, and controller. */
function createRuntime () {
  let gizmoTool: GizmoTool | undefined;
  const configs = new ConfigManager();
  const loading = new LoadingManager();
  let mode = { id: 'test', canRemainActiveForTool: () => true, createGizmos: () => [] } as unknown as EditMode;
  let selectedIds: string[] = [];
  const events = new EventEmitter<{ editmodechange: [EditMode] }>();
  const handler = {
    ignoreInteraction: false,
    on: events.on.bind(events),
    emit: events.emit.bind(events),
    setActiveEditMode: (next: EditMode) => {
      mode.onExit?.();
      mode = next;
      events.emit('editmodechange', mode);
    },
    resetEditMode: vi.fn(() => handler.setActiveEditMode({ id: 'default-selection' } as EditMode)),
    getSelection: () => ({
      getSelectedIds: () => selectedIds,
      setSelectedItems: (ids: string[]) => { selectedIds = ids; },
      commitSelectedItems: (ids: string[]) => { selectedIds = ids; },
    }),
    getSnapManager: () => ({ reset: vi.fn() }),
    rebuildGizmos: vi.fn(),
    setActiveTool: vi.fn((next: GizmoTool) => {
      gizmoTool = next;
      next.createGizmos();
    }),
    getLoadingManager: vi.fn(() => loading),
    getConfigManager: vi.fn(() => configs),
    getActiveEditMode: vi.fn(() => mode),
  };
  const registry = new GizmoRegistry();
  const controller = new StateGizmoController(handler as never, registry, () => ({ readPath: vi.fn(), canEdit: () => true }) as unknown as GeometryGizmoHost);
  const manager = new StateManager({ runtime: controller });

  cleanups.push(() => manager.dispose());

  return { manager, registry, controller, handler, getGizmoTool: () => gizmoTool };
}

describe('StateGizmoController', () => {
  it('sets the GizmoTool before external stateChange listeners', () => {
    const order: string[] = [];
    const { manager, handler } = createRuntime();

    handler.setActiveTool.mockImplementation(() => order.push('set'));
    manager.register(new BaseState('hand', 'Hand', HandGizmoTool));
    manager.on('stateChange', () => order.push('external'));

    manager.activate('hand');

    expect(order).toEqual(['set', 'external']);
    expect(handler.setActiveTool.mock.lastCall?.[0]).toBeInstanceOf(HandGizmoTool);
  });

  it('preserves declared registration order and allows extension Gizmos', () => {
    const { manager, registry, getGizmoTool } = createRuntime();

    registry.register('extension-a', () => ({ type: 'a' } as never));
    registry.register('extension-b', () => [{ type: 'b1' }, { type: 'b2' }] as never);
    const state = new BaseState('extension-state', 'Extension', {
      gizmos: ['extension-b', 'extension-a'],
    });

    manager.register(state);

    manager.activate(state.id);
    const gizmos = getGizmoTool()!.createGizmos();

    expect(gizmos.map(gizmo => gizmo.type)).toEqual(['b1', 'b2', 'a']);
  });

  it('rejects a State whose registered Gizmo dependency is missing', () => {
    const { manager } = createRuntime();
    const state = new BaseState('broken', 'Broken', { gizmos: ['missing-gizmo'] });

    expect(() => manager.register(state)).toThrow('required by State');
    expect(manager.get('broken')).toBeUndefined();
  });

  it('does not switch State and disposes a partial set when a factory throws', () => {
    const dispose = vi.fn();
    const { manager, registry } = createRuntime();

    registry.register('created-before-error', () => ({ type: 'partial', dispose } as never));
    registry.register('factory-error', () => {
      throw new Error('factory failed');
    });
    manager.register(new BaseState('broken', 'Broken', {
      gizmos: ['created-before-error', 'factory-error'],
    }));

    expect(() => manager.activate('broken')).toThrow('factory failed');
    expect(manager.activeState.id).toBe('move');
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('keeps item-create configuration in the Artis controller', () => {
    const { controller } = createRuntime();

    controller.itemCreateType = ItemCreateType.TEXT;

    expect(controller.itemCreateType).toBe(ItemCreateType.TEXT);
  });

  it('projects Move through the active EditMode', () => {
    const { controller, handler, getGizmoTool } = createRuntime();
    const move = new MoveState();

    controller.apply(move);

    expect(move.gizmos).toEqual([]);
    expect(move.tool).toBe(MoveGizmoTool);
    expect(getGizmoTool()).toBeInstanceOf(MoveGizmoTool);
    expect(getGizmoTool()?.createGizmos()).toEqual([]);
    expect(handler.getActiveEditMode).toHaveBeenCalled();
  });
});

function createGeometryRuntime () {
  const { handler: owner, manager: states, controller } = createRuntime();

  owner.setActiveTool.mockImplementation(() => {});
  createStatesByIds([OfficialStateId.MOVE, OfficialStateId.HAND, OfficialStateId.SHAPE, OfficialStateId.PEN]).forEach(state => states.register(state));
  cleanups.push(controller.bindEditMode(states));

  return { owner, states };
}

describe('State and native geometry mode synchronization', () => {
  it('临时抓手和状态重放保留绘制会话，切换常驻工具时结束会话', () => {
    const { owner, states } = createGeometryRuntime();

    states.activate('pen');
    const mode = owner.getActiveEditMode();

    states.reapply();
    expect(owner.getActiveEditMode()).toBe(mode);
    states.push('hand');
    expect(states.activeState.id).toBe('hand');
    expect(owner.getActiveEditMode()).toBe(mode);
    states.pop();
    expect(states.activeState.id).toBe('pen');
    expect(owner.getActiveEditMode()).toBe(mode);
    states.activate('move');
    expect(owner.getActiveEditMode().id).toBe('default-selection');
    states.activate('shape');
    states.activate('hand');
    expect(owner.getActiveEditMode().id).toBe('default-selection');
  });

  it('原生结束绘制会话后同步回 move 并发布状态变化', async () => {
    const { owner, states } = createGeometryRuntime();
    const changed = vi.fn();

    states.on('stateChange', changed);
    states.activate('shape');
    owner.resetEditMode();
    await Promise.resolve();
    expect(states.activeState.id).toBe('move');
    expect(changed.mock.calls.map(([event]) => event.currentState.id)).toEqual(['shape', 'move']);
  });

  it('几何状态复用 SceneArtis 的 Move Tool 扩展', () => {
    const { owner, states } = createGeometryRuntime();

    class SceneMoveTool extends MoveGizmoTool {}

    states.replace(new BaseState('move', 'Scene move', SceneMoveTool));
    states.activate('shape');
    expect(owner.setActiveTool.mock.lastCall?.[0]).toBeInstanceOf(SceneMoveTool);
    states.activate('pen');
    expect(owner.setActiveTool.mock.lastCall?.[0]).toBeInstanceOf(SceneMoveTool);
  });
});
