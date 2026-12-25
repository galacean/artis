import type { GizmoActionEvent, GizmoSelectionActionEvent } from '../../../shared';
import { SelectionSetCommand } from '../../command';
import type { CommandBindingFactory } from '../gizmo-command-binder';

/**
 * @internal
 * Submit point and box selections to Artis history, ignoring unchanged selections.
 * @param context The Artis service context is required for the command binding.
 * @returns Event handler for the selection submit event.
 */
export const registerSelectionGizmoCommandBinding: CommandBindingFactory = context => {
  /**
   * Compare the full selection before and after interaction, recording an undoable replacement command.
   * @param event Submit event with new and old selected ID from Gizmo.
   */
  const onActionCommit = (event: GizmoActionEvent): void => {
    const selectionEvent = event as GizmoSelectionActionEvent;
    const selectedIds = selectionEvent.selectedIds;
    const oldSelectedIds = selectionEvent.oldSelectedIds ?? [];

    const isSameSelection = oldSelectedIds.length === selectedIds.length
      && oldSelectedIds.every((id: string) => selectedIds.includes(id));

    if (isSameSelection) {
      return;
    }

    context.commandService.record(new SelectionSetCommand({
      newSelectedIds: [...selectedIds],
      oldSelectedIds: [...oldSelectedIds],
      /**
       * Replace the current selection with a historical snapshot.
       * @param ids Restore the Gizmo's ID that was selected.
       */
      applySelection: (ids: string[]) => {
        context.editor2D.getSelection().setSelectedItems(ids);
      },
    }));
  };

  return {
    /**
     * Submit Gizmo to the zone difference processor.
     * @param event The point or box select actioncommit event.
     */
    actioncommit: event => {
      onActionCommit(event);
    },
  };
};
