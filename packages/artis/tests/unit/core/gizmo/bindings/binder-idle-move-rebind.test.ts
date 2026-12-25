import { it, vi, expect, describe } from 'vitest';
import { EventEmitter, Editor2D } from '../../../../../src/shared';
import type { Gizmo, ControlEvent, GizmoOwnerEvents } from '../../../../../src/shared';
import { GizmoCommandBinder } from '../../../../../src/core/gizmo/gizmo-command-binder';
import type { CommandBindingContext } from '../../../../../src/core/gizmo/gizmo-command-binder';

/** Create a unified operation flow binder test fixture with observable stage processor. */
function harness () {
  const actions = new EventEmitter<ControlEvent & GizmoOwnerEvents>();
  const context = {} as CommandBindingContext;
  const editor2D = Object.create(Editor2D.prototype) as Editor2D;

  editor2D.on = actions.on;
  editor2D.off = actions.off;
  const binder = new GizmoCommandBinder(editor2D, () => context);
  const actionstart = vi.fn();
  const actionupdate = vi.fn();
  const actioncommit = vi.fn();

  binder.register('move-selection', () => ({ actionstart, actionupdate, actioncommit }));

  /**
   * Pass Gizmo stage events to the Editor2D event stream.
   * @param phase Operation phase
   * @param source semantic Gizmo data source
   */
  const emit = (
    phase: 'actionstart' | 'actionupdate' | 'actioncommit',
    source: Gizmo,
  ): void => {
    actions.emit(phase, { source });
  };

  return { binder, actionstart, actionupdate, actioncommit, emit };
}

describe('GizmoCommandBinder unified Editor2D stream', () => {
  it('mode rebuild 后新 Gizmo 实例无需重新绑定即可继续路由', () => {
    const context = harness();
    const first = { type: 'move-selection' } as Gizmo;
    const second = { type: 'move-selection' } as Gizmo;

    context.emit('actionstart', first);
    context.emit('actionstart', second);
    context.emit('actionupdate', second);
    context.emit('actioncommit', second);

    expect(context.actionstart).toHaveBeenNthCalledWith(1, expect.objectContaining({ source: first }));
    expect(context.actionstart).toHaveBeenNthCalledWith(2, expect.objectContaining({ source: second }));
    expect(context.actionupdate).toHaveBeenCalledOnce();
    expect(context.actioncommit).toHaveBeenCalledOnce();
  });

  it('按真实语义 Gizmo 类型路由，不需要展开 multiplex 子实例', () => {
    const context = harness();
    const multiplex = { type: 'click-drag-multiplex' } as Gizmo;
    const move = { type: 'move-selection' } as Gizmo;

    context.emit('actionstart', multiplex);
    context.emit('actionstart', move);

    expect(context.actionstart).toHaveBeenCalledOnce();
    expect(context.actionstart).toHaveBeenCalledWith(expect.objectContaining({ source: move }));
  });

  it('dispose 后解除 Editor2D 的全部统一订阅', () => {
    const context = harness();
    const move = { type: 'move-selection' } as Gizmo;

    context.binder.dispose();
    context.emit('actionstart', move);
    context.emit('actionupdate', move);
    expect(context.actionstart).not.toHaveBeenCalled();
    expect(context.actionupdate).not.toHaveBeenCalled();
  });

  it('候选工厂创建失败时保留旧绑定及其路由能力', () => {
    const context = harness();
    const oldDispose = vi.fn();

    context.binder.register('replaceable', () => ({
      actionstart: context.actionstart,
      dispose: oldDispose,
    }));

    expect(() => context.binder.register('replaceable', () => {
      throw new Error('factory failed');
    })).toThrow('factory failed');

    context.emit('actionstart', { type: 'replaceable' } as Gizmo);
    expect(context.actionstart).toHaveBeenCalledOnce();
    expect(oldDispose).not.toHaveBeenCalled();
  });

  it('旧绑定清理失败时仍提交新绑定', () => {
    const context = harness();
    const next = vi.fn();

    context.binder.register('replaceable', () => ({
      dispose: () => {
        throw new Error('old dispose failed');
      },
    }));

    expect(() => context.binder.register('replaceable', () => ({ actionstart: next }))).toThrow('old dispose failed');
    context.emit('actionstart', { type: 'replaceable' } as Gizmo);
    expect(next).toHaveBeenCalledOnce();
  });

  it('构造订阅中途失败时回滚已建立的监听', () => {
    const off = vi.fn();
    let subscribeCount = 0;
    const editor2D = {
      on: vi.fn(() => {
        subscribeCount++;
        if (subscribeCount === 3) {
          throw new Error('subscribe failed');
        }
      }),
      off,
    };

    expect(() => new GizmoCommandBinder(
      editor2D as unknown as Editor2D,
      () => ({} as CommandBindingContext),
    )).toThrow('subscribe failed');
    expect(off).toHaveBeenCalledTimes(2);
  });

  it('dispose 隔离单项异常、完成其余清理且可重复调用', () => {
    const off = vi.fn()
      .mockImplementationOnce(() => {
        throw new Error('off failed');
      })
      .mockImplementation(() => undefined);
    const editor2D = {
      on: vi.fn(),
      off,
    };
    const binder = new GizmoCommandBinder(
      editor2D as unknown as Editor2D,
      () => ({} as CommandBindingContext),
    );
    const secondDispose = vi.fn();

    binder.register('first', () => ({
      dispose: () => {
        throw new Error('binding failed');
      },
    }));
    binder.register('second', () => ({ dispose: secondDispose }));

    expect(() => binder.dispose()).toThrow(AggregateError);
    expect(off).toHaveBeenCalledTimes(5);
    expect(secondDispose).toHaveBeenCalledOnce();
    expect(() => binder.dispose()).not.toThrow();
    expect(() => binder.register('late', () => ({}))).toThrow('disposed');
  });
});
