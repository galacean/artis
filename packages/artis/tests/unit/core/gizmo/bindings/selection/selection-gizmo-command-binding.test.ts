import { it, vi, expect, describe } from 'vitest';
import { EventEmitter, Editor2D } from '../../../../../../src/shared';
import type { Gizmo, ControlEvent, GizmoOwnerEvents, GizmoSelectionActionEvent } from '../../../../../../src/shared';
import { registerBuiltinCommandBindings } from '../../../../../../src/core/gizmo/bindings';
import { GizmoCommandBinder } from '../../../../../../src/core/gizmo/gizmo-command-binder';
import type { CommandBindingContext } from '../../../../../../src/core/gizmo/gizmo-command-binder';

/** Create Gizmo, Route, and History Probe. */
function harness () {
  const actions = new EventEmitter<ControlEvent & GizmoOwnerEvents>();
  const changeSelection = { type: 'change-selection' } as Gizmo;
  const boxSelection = { type: 'box-selection' } as Gizmo;
  const clearSelectedItems = vi.fn();
  const addSelectedItems = vi.fn();
  const setSelectedItems = vi.fn();
  const record = vi.fn();
  const context = {
    editor2D: { getSelection: () => ({ clearSelectedItems, addSelectedItems, setSelectedItems }) },
    commandService: { record },
  } as unknown as CommandBindingContext;
  const editor2D = Object.create(Editor2D.prototype) as Editor2D;

  editor2D.on = actions.on;
  editor2D.off = actions.off;
  const binder = new GizmoCommandBinder(editor2D, () => context);

  registerBuiltinCommandBindings(binder);

  /**
   * By dispatching selection operations through the Editor2D event system.
   * @param phase Stage of zone operation phase
   * @param source Data source for the zone Gadget.
   * @param data "ID of the selection before and after the operation"
   */
  const emit = (
    phase: 'actionstart' | 'actioncommit',
    source: Gizmo,
    data: Omit<GizmoSelectionActionEvent, 'source'>,
  ): void => {
    actions.emit(phase, { source, ...data });
  };

  return { actions, changeSelection, boxSelection, clearSelectedItems, addSelectedItems, record, binder, emit };
}

describe('selection Gizmo command binding', () => {
  it('ChangeSelectionGizmo click 只记录一条 SelectionSetCommand', () => {
    const { changeSelection, clearSelectedItems, addSelectedItems, record, emit } = harness();

    emit('actionstart', changeSelection, { selectedIds: ['next'] });
    emit('actioncommit', changeSelection, { selectedIds: ['next'], oldSelectedIds: ['old'] });
    expect(record).toHaveBeenCalledOnce();
    expect(clearSelectedItems).not.toHaveBeenCalled();
    expect(addSelectedItems).not.toHaveBeenCalled();
  });

  it('BoxSelectionGizmo drag 只记录一条 SelectionSetCommand', () => {
    const { boxSelection, record, emit } = harness();

    emit('actionstart', boxSelection, { selectedIds: [] });
    emit('actioncommit', boxSelection, { selectedIds: ['a', 'b'], oldSelectedIds: ['old'] });
    expect(record).toHaveBeenCalledOnce();
  });

  it('相同选区不记录，Binder dispose 后 commit 不再入史', () => {
    const { changeSelection, boxSelection, record, binder, emit } = harness();

    emit('actioncommit', changeSelection, { selectedIds: ['same'], oldSelectedIds: ['same'] });
    expect(record).not.toHaveBeenCalled();

    binder.dispose();
    emit('actioncommit', boxSelection, { selectedIds: ['box'], oldSelectedIds: ['old'] });
    expect(record).not.toHaveBeenCalled();
  });
});
