import { it, vi, expect, describe } from 'vitest';
import {
  BaseState,
  MoveState,
  StateManager,
  OfficialStateId,
  createStatesByIds,
} from '../../../../src/core/state';

describe('StateManager', () => {
  it('creates only the configured built-in States', () => {
    const states = createStatesByIds([OfficialStateId.MOVE]);

    expect(states.map(state => state.id)).toEqual([OfficialStateId.MOVE]);
  });

  it('keeps exit, swap, enter and change notification ordering', () => {
    const order: string[] = [];
    const manager = new StateManager();
    const target = new BaseState('custom', 'Custom');

    manager.activeState.onExit = () => order.push('exit');
    target.onEnter = () => order.push('enter');
    manager.register(target);
    manager.on('stateChange', ({ currentState }) => order.push(`change:${currentState.id}`));

    manager.activate('custom');

    expect(order).toEqual(['exit', 'enter', 'change:custom']);
    expect(manager.activeState).toBe(target);
  });

  it('forwards transition source through activate, push and pop', () => {
    const manager = new StateManager();
    const temporary = new BaseState('temporary', 'Temporary');
    const changes = vi.fn();

    manager.register(temporary);
    manager.on('stateChange', changes);

    manager.push('temporary', { activation: 'focus' });
    manager.pop({ reason: 'close' });

    expect(changes.mock.calls[0][0]).toMatchObject({
      transition: 'push',
      source: { activation: 'focus' },
    });
    expect(changes.mock.calls[1][0]).toMatchObject({
      transition: 'pop',
      source: { reason: 'close' },
    });
  });

  it('is idempotent and warns for an unknown state', () => {
    const manager = new StateManager();
    const change = vi.fn();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    manager.on('stateChange', change);

    manager.activate('move');
    manager.activate('missing');

    expect(change).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('rejects duplicate registration and supports explicit replacement', () => {
    const manager = new StateManager();
    const first = new BaseState('custom', 'First');
    const second = new BaseState('custom', 'Second');

    manager.register(first);

    expect(() => manager.register(second)).toThrow('already registered');
    manager.replace(second);

    expect(manager.get('custom')).toBe(second);
    manager.activate('custom');
    manager.dispose();

    expect(manager.activeState).toBeInstanceOf(MoveState);
    expect(manager.getAll()).toEqual([]);
  });

  it('active replace 的 runtime apply 失败时恢复旧运行时并释放候选资源', () => {
    const previous = new MoveState();
    const candidate = new MoveState();
    const previousCleanup = vi.fn();
    const candidateCleanup = vi.fn();
    const applyError = new Error('candidate apply failed');
    const runtime = {
      apply: vi.fn((state: BaseState) => {
        if (state === candidate) {
          throw applyError;
        }
      }),
      reapply: vi.fn(),
      registerState: vi.fn(),
      unregisterState: vi.fn(),
    };
    const manager = new StateManager({
      runtime,
      prepareState: state => state === previous ? previousCleanup : candidateCleanup,
    });

    manager.register(previous);

    expect(() => manager.replace(candidate)).toThrow(applyError);

    expect(manager.get(OfficialStateId.MOVE)).toBe(previous);
    expect(manager.activeState).toBe(previous);
    expect(runtime.reapply).toHaveBeenCalledExactlyOnceWith(previous);
    expect(runtime.unregisterState).toHaveBeenCalledWith(candidate);
    expect(candidateCleanup).toHaveBeenCalledOnce();
    expect(previousCleanup).not.toHaveBeenCalled();
  });

  it('candidate runtime 注册抛错时执行 best-effort 注销且保留旧状态', () => {
    const previous = new BaseState('custom', 'Previous');
    const candidate = new BaseState('custom', 'Candidate');
    const registerError = new Error('register failed');
    const runtime = {
      apply: vi.fn(),
      reapply: vi.fn(),
      registerState: vi.fn((state: BaseState) => {
        if (state === candidate) {
          throw registerError;
        }
      }),
      unregisterState: vi.fn(),
    };
    const manager = new StateManager({ runtime });

    manager.register(previous);

    expect(() => manager.replace(candidate)).toThrow(registerError);

    expect(manager.get('custom')).toBe(previous);
    expect(runtime.unregisterState).toHaveBeenCalledWith(candidate);
  });

  it('replace 提交后旧 cleanup/unregister 失败只上报且保持候选一致', () => {
    const previous = new BaseState('custom', 'Previous');
    const candidate = new BaseState('custom', 'Candidate');
    const cleanupError = new Error('cleanup failed');
    const unregisterError = new Error('unregister failed');
    const previousCleanup = vi.fn(() => {
      throw cleanupError;
    });
    const candidateCleanup = vi.fn();
    const runtime = {
      apply: vi.fn(),
      reapply: vi.fn(),
      registerState: vi.fn(),
      unregisterState: vi.fn((state: BaseState) => {
        if (state === previous) {
          throw unregisterError;
        }
      }),
    };
    const manager = new StateManager({
      runtime,
      prepareState: state => state === previous ? previousCleanup : candidateCleanup,
    });
    const transitionError = vi.fn();
    const replaced = vi.fn();

    manager.on('transitionError', transitionError);
    manager.on('stateReplaced', replaced);
    manager.register(previous);

    expect(() => manager.replace(candidate)).not.toThrow();

    expect(manager.get('custom')).toBe(candidate);
    expect(candidateCleanup).not.toHaveBeenCalled();
    expect(transitionError).toHaveBeenCalledWith(cleanupError, 'custom', 'notify');
    expect(transitionError).toHaveBeenCalledWith(unregisterError, 'custom', 'notify');
    expect(replaced).toHaveBeenCalledExactlyOnceWith('custom');
  });

  it('pushes and pops a temporary State without ending the covered session', () => {
    const order: string[] = [];
    const manager = new StateManager();
    const move = new MoveState();
    const temporary = new BaseState('temporary', 'Temporary');

    move.onSuspend = () => order.push('move:suspend');
    move.onResume = () => order.push('move:resume');
    temporary.onEnter = () => order.push('temporary:enter');
    temporary.onExit = () => order.push('temporary:exit');
    manager.register(move);
    manager.register(temporary);

    manager.push('temporary');
    manager.pop();

    expect(order).toEqual([
      'move:suspend',
      'temporary:enter',
      'temporary:exit',
      'move:resume',
    ]);
    expect(manager.activeState).toBe(move);
    expect(manager.hasSuspendedState).toBe(false);
  });

  it('keeps State and stack unchanged when a temporary transition cannot build its Gizmos', () => {
    const reapply = vi.fn();
    const manager = new StateManager({
      runtime: {
        apply: () => {
          throw new Error('build failed');
        },
        reapply,
        registerState: vi.fn(),
        unregisterState: vi.fn(),
      },
    });
    const move = new MoveState();
    const temporary = new BaseState('temporary', 'Temporary');
    const suspend = vi.spyOn(move, 'suspend');

    manager.register(move);
    manager.register(temporary);
    expect(() => manager.push('temporary')).toThrow('build failed');
    expect(manager.activeState).toBe(move);
    expect(manager.hasSuspendedState).toBe(false);
    expect(suspend).not.toHaveBeenCalled();
    expect(reapply).toHaveBeenCalledExactlyOnceWith(move);
  });

  it('reports both transition and runtime rollback failures', () => {
    const applyError = new Error('build failed');
    const rollbackError = new Error('restore failed');
    const manager = new StateManager({
      runtime: {
        apply: () => {
          throw applyError;
        },
        reapply: () => {
          throw rollbackError;
        },
        registerState: vi.fn(),
        unregisterState: vi.fn(),
      },
    });
    const move = new MoveState();

    manager.register(move);
    manager.register(new BaseState('temporary', 'Temporary'));

    expect(() => manager.push('temporary')).toThrow(AggregateError);
    try {
      manager.push('temporary');
    } catch (error) {
      expect((error as AggregateError).errors).toEqual([applyError, rollbackError]);
    }
    expect(manager.activeState).toBe(move);
    expect(manager.hasSuspendedState).toBe(false);
  });

  it('prepares extension states and releases preparation on unregister', () => {
    const cleanup = vi.fn();
    const prepareState = vi.fn(() => cleanup);
    const manager = new StateManager({ prepareState });
    const state = new BaseState('extension', 'Extension');

    manager.register(state);
    expect(prepareState).toHaveBeenCalledExactlyOnceWith(state);
    expect(() => manager.register(new BaseState('extension', 'Duplicate'))).toThrow('already registered');
    expect(prepareState).toHaveBeenCalledOnce();
    expect(manager.unregister('extension')).toBe(true);
    expect(cleanup).toHaveBeenCalledOnce();
  });

  it('unregisters only inactive extension states', () => {
    const manager = new StateManager();
    const unregistered = vi.fn();

    manager.register(new MoveState());
    manager.register(new BaseState('custom', 'Custom'));
    manager.on('stateUnregistered', unregistered);

    expect(manager.unregister('move')).toBe(false);
    expect(manager.unregister('custom')).toBe(true);
    expect(manager.unregister('custom')).toBe(false);
    expect(unregistered).toHaveBeenCalledExactlyOnceWith('custom');
  });

  it('reports lifecycle errors and still completes one consistent transition', () => {
    const runtime = {
      apply: vi.fn(),
      reapply: vi.fn(),
      registerState: vi.fn(),
      unregisterState: vi.fn(),
    };
    const manager = new StateManager({ runtime });
    const target = new BaseState('target', 'Target');
    const error = new Error('enter failed');

    target.onEnter = () => {
      throw error;
    };
    const transitionError = vi.fn();

    manager.on('transitionError', transitionError);
    manager.register(new MoveState());
    manager.register(target);

    manager.activate('target');

    expect(manager.activeState).toBe(target);
    expect(runtime.apply).toHaveBeenCalledOnce();
    expect(transitionError).toHaveBeenCalledWith(error, 'target', 'enter');
  });

  it('rejects a nested transition raised by a lifecycle hook', () => {
    const manager = new StateManager();
    const target = new BaseState('target', 'Target');
    const nested = new BaseState('nested', 'Nested');
    const transitionError = vi.fn();

    target.onEnter = () => manager.activate('nested');
    manager.on('transitionError', transitionError);
    manager.register(new MoveState());
    manager.register(target);
    manager.register(nested);

    manager.activate('target');

    expect(manager.activeState).toBe(target);
    expect(transitionError.mock.calls[0]?.[0]).toEqual(
      new Error('[StateManager] Nested State transitions are not allowed.'),
    );
  });
});
