import { FrameLayoutMode } from '../../../shared';
import type { SelectionPlacementChange, GizmoTransformActionEvent } from '../../../shared';
import {
  FrameLayoutCommand,
  FrameMoveInCommand,
  FrameMoveOutCommand,
  GroupChildrenDetachCommand,
} from '../../command';
import type { Command } from '../../command';
import type { CommandBindingContext } from '../gizmo-command-binder';

/**
 * @internal
 * Manage the Frame placement command during a zone transformation with layout delays.
 */
export class FrameCommandRecorder {
  private readonly context: CommandBindingContext;
  private pendingPlacementCommands: Command[] = [];
  private pendingAutoLayoutFrameIds = new Set<string>();

  /**
   * Create a Frame collaborator that shares the lifecycle with a single-use transformer.
   * @param context The Artis service context is required for the command binding.
   */
  constructor (context: CommandBindingContext) {
    this.context = context;
  }

  /**
   * Check if the current interaction is synchronized but not yet handed over to the history.
   * @returns Returns true when a command to be recorded is available.
   */
  hasPendingCommands (): boolean {
    return this.pendingPlacementCommands.length > 0;
  }

  /**
   * Synchronize application container placement decisions and register AUTO Frame that needs delayed repainting.
   * @param data Gizmo's entry, exit, or separation decisions involving Group child elements.
   */
  placementChange (data: SelectionPlacementChange): void {
    const context = this.context;

    if (data.itemIds.length === 0) {
      return;
    }
    // use instanceId for placementchange; Command and Store should be translated to elementId for boundary consistency.
    const itemService = context.itemService;
    const itemIds = data.itemIds.map(id => itemService.toElementId(id));
    const frameId = data.type === 'moveIn'
      ? itemService.toElementId(data.targetFrameId)
      : itemService.toElementId(data.originalFrameId);

    if (data.type === 'moveOut') {
      const command = new FrameMoveOutCommand({
        itemIds,
        frameId,
        itemService: context.itemService,
        store: context.store,
      });

      command.execute();
      this.pendingPlacementCommands.push(command);
      // AUTO Frame reorders the elements when they change; FREE Frame has a fixed size and does not enter the delayed queue.
      if (frameId) {
        const sourceLayoutMode = context.itemService.frames.getFrame(itemService.toVfxItemId(frameId))?.layoutMode;

        if (sourceLayoutMode === FrameLayoutMode.AUTO) {
          this.pendingAutoLayoutFrameIds.add(frameId);
        }
      }
    } else if (data.type === 'moveIn') {
      const command = new FrameMoveInCommand({
        itemIds,
        frameId,
        itemService: context.itemService,
        store: context.store,
      });

      command.execute();
      this.pendingPlacementCommands.push(command);
      // AUTO Frame reorders the elements when they change; FREE Frame has a fixed size and does not enter the delayed queue.
      const targetLayoutMode = context.itemService.frames.getFrame(itemService.toVfxItemId(frameId))?.layoutMode;

      if (targetLayoutMode === FrameLayoutMode.AUTO) {
        this.pendingAutoLayoutFrameIds.add(frameId);
      }
    } else {
      const command = new GroupChildrenDetachCommand({
        groupId: itemService.toElementId(data.groupId),
        itemIds,
        itemService: context.itemService,
        store: context.store,
      });

      command.execute();
      this.pendingPlacementCommands.push(command);
      const sourceLayoutMode = context.itemService.frames.getFrame(itemService.toVfxItemId(frameId))?.layoutMode;

      if (sourceLayoutMode === FrameLayoutMode.AUTO) {
        this.pendingAutoLayoutFrameIds.add(frameId);
      }
    }
    context.itemService.syncAllItemsFromPlayer();
  }

  /** Pass the synchronized placement command to the current history batch to take over. */
  recordPendingCommands (): void {
    for (const command of this.pendingPlacementCommands) {
      this.context.commandService.record(command);
    }
    this.pendingPlacementCommands = [];
  }

  /**
   * Submit the explicit reordering result and refresh the remaining pending AUTO Frame.
   * @param autoLayoutChange Current event carries Auto Layout layouting information.
   */
  commitAutoLayouts (autoLayoutChange: GizmoTransformActionEvent['autoLayoutChange']): void {
    const context = this.context;

    if (autoLayoutChange) {
      // Use `instanceId` for Auto-layout events. Translate `elementId` for layout calculation boundaries.
      const itemService = context.itemService;
      const frameId = itemService.toElementId(autoLayoutChange.frameId);
      const draggedItemId = itemService.toElementId(autoLayoutChange.draggedItemId);
      const newLayoutInfos = itemService.computeLayoutInfosAfterReorder(
        frameId,
        draggedItemId,
        autoLayoutChange.fromRow,
        autoLayoutChange.fromColumn,
        autoLayoutChange.toRow,
        autoLayoutChange.toColumn,
      );

      if (newLayoutInfos) {
        const command = new FrameLayoutCommand({
          frameId,
          newLayoutInfos,
          itemService: context.itemService,
          store: context.store,
        });

        command.execute();
        context.commandService.record(command);
        this.pendingAutoLayoutFrameIds.delete(frameId);
        context.itemService.syncAllItemsFromPlayer();
      }
    }

    for (const frameId of this.pendingAutoLayoutFrameIds) {
      const command = new FrameLayoutCommand({
        frameId,
        itemService: context.itemService,
        store: context.store,
      });

      command.execute();
      context.commandService.record(command);
    }
    if (this.pendingAutoLayoutFrameIds.size > 0) {
      context.itemService.syncAllItemsFromPlayer();
    }
    this.pendingAutoLayoutFrameIds.clear();
  }

  /** Discard the temporary state of the current interaction that has not been handed over to the history. */
  clearPending (): void {
    this.pendingPlacementCommands = [];
    this.pendingAutoLayoutFrameIds.clear();
  }

  /**
   * Refresh the children of the Frame so that the instanceId event matches the Store's elementId data.
   * @param frameId Gizmo provides an instanceId for the Frame instance.
   */
  refreshChildren (frameId: string): void {
    this.context.itemService.refreshFrameChildren(this.context.itemService.toElementId(frameId));
  }
}
