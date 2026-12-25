import { it, vi, expect, describe } from 'vitest';
import { BaseState, StateManager } from '../../../../src/core/state';
import type { StateTransitionRuntime } from '../../../../src/core/state/types';
import { GizmoRegistry } from '../../../../src/core/gizmo/gizmo-registry';

/**
 * Adapt GizmoRegistry to be a StateManager test runtime.
 *
 * @param registry - Receives the registration and unregistration of the Gizmo registry.
 */
function createRegistryRuntime (registry: GizmoRegistry): StateTransitionRuntime {
  return {
    apply: () => {},
    reapply: () => {},
    registerState: state => registry.registerState(state),
    unregisterState: state => registry.unregisterState(state),
  };
}

describe('GizmoRegistry extension safety', () => {
  it('rejects unregister while a State references the Gizmo', () => {
    const registry = new GizmoRegistry();

    registry.register('extension', () => ({ type: 'extension' } as never));
    const state = new BaseState('review', 'Review', { gizmos: ['extension'] });

    registry.registerState(state);

    expect(() => registry.unregister('extension')).toThrow('used by State(s): review');
    registry.unregisterState(state);
    registry.unregister('extension');
    expect(registry.has('extension')).toBe(false);
  });

  it('restores the previous factory when active replacement refresh fails', () => {
    const refresh = vi.fn()
      .mockImplementationOnce(() => {
        throw new Error('refresh failed');
      })
      .mockImplementationOnce(() => undefined);
    const previous = { type: 'previous' };
    const registry = new GizmoRegistry({ onReplace: refresh });

    registry.register('extension', () => previous as never);

    expect(() => registry.replace('extension', () => ({ type: 'next' } as never))).toThrow('refresh failed');
    expect(refresh).toHaveBeenCalledTimes(2);
    const state = new BaseState('review', 'Review', { gizmos: ['extension'] });

    expect(registry.createSet(state.gizmos, {} as never, state)).toEqual([previous]);
  });

  it('对同一 State 的重复引用按出现次数对称计数', () => {
    const registry = new GizmoRegistry();

    registry.register('extension', () => ({ type: 'extension' } as never));
    const state = new BaseState('review', 'Review', { gizmos: ['extension', 'extension'] });

    registry.registerState(state);
    registry.registerState(state);
    registry.unregisterState(state);
    expect(registry.getConsumers('extension')).toEqual(['review']);

    registry.unregisterState(state);
    expect(registry.getConsumers('extension')).toEqual([]);
  });

  it('创建失败时继续释放全部已创建 Gizmo，并保留原始异常', () => {
    const firstDispose = vi.fn(() => {
      throw new Error('first dispose failed');
    });
    const secondDispose = vi.fn();
    const registry = new GizmoRegistry();

    registry.register('created', () => [
      { type: 'first', dispose: firstDispose },
      { type: 'second', dispose: secondDispose },
    ] as never);
    registry.register('broken', () => {
      throw new Error('factory failed');
    });
    const state = new BaseState('review', 'Review', { gizmos: ['created', 'broken'] });

    let thrown: unknown;

    try {
      registry.createSet(state.gizmos, {} as never, state);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(AggregateError);
    expect((thrown as AggregateError).errors[0]).toMatchObject({ message: 'factory failed' });
    expect(firstDispose).toHaveBeenCalledOnce();
    expect(secondDispose).toHaveBeenCalledOnce();
  });

  it('registers and disposes a State/Gizmo bundle atomically', () => {
    const registry = new GizmoRegistry();
    const manager = new StateManager({ runtime: createRegistryRuntime(registry), gizmos: registry });
    const state = new BaseState('review', 'Review', { gizmos: ['extension'] });

    const handle = manager.registerBundle({
      gizmos: [['extension', () => ({ type: 'extension' } as never)]],
      states: [state],
    });

    expect(manager.get('review')).toBe(state);
    expect(registry.getConsumers('extension')).toEqual(['review']);

    handle.dispose();
    expect(manager.get('review')).toBeUndefined();
    expect(registry.has('extension')).toBe(false);
  });

  it('rolls back the whole bundle when one State dependency is invalid', () => {
    const registry = new GizmoRegistry();
    const manager = new StateManager({ runtime: createRegistryRuntime(registry), gizmos: registry });

    expect(() => manager.registerBundle({
      gizmos: [['extension', () => ({ type: 'extension' } as never)]],
      states: [
        new BaseState('valid', 'Valid', { gizmos: ['extension'] }),
        new BaseState('invalid', 'Invalid', { gizmos: ['missing'] }),
      ],
    })).toThrow('required by State');

    expect(manager.getAll()).toEqual([]);
    expect(registry.has('extension')).toBe(false);
  });
});
