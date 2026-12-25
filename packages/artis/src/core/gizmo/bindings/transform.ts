import type { RotateSnapshot } from '../../command/commands/transform/transform-rotate-command';
import type { ScaleSnapshot } from '../../command/commands/transform/transform-scale-command';
import { TransformType } from '../../../shared';
import type { SelectionPlacementChange, GizmoSelectionActionEvent, GizmoTransformActionEvent } from '../../../shared';
import {
  TextMoveCommand,
  TextScaleCommand,
  TextRotateCommand,
  SelectionSetCommand,
  TransformMoveCommand,
  TransformScaleCommand,
  TransformRotateCommand,
} from '../../command';
import { isTextItem, ArtisItemType } from '../../item';
import type { ArtisItem } from '../../item';
import type {
  CommandActionBinding,
  CommandBindingContext,
  CommandBindingFactory,
} from '../gizmo-command-binder';
import { FrameCommandRecorder } from './frame';

type TransformSnapshot = {
  position: [number, number];
  scale: [number, number];
  rotation: number;
  width: number;
  height: number;
  fontSize?: number;
  lineHeight?: number;
  richText?: ScaleSnapshot['richText'];
}

type CardResizeSnapshot = {
  itemId: string;
  width: number;
  height: number;
  localSize: [number, number];
  scale: [number, number, number];
  resizeAxis: 'both' | 'x' | 'y';
}

/**
 * Check if the transformation event carries zone submission data.
 * @param event Transform or selection Gizmo event
 * @returns The event to narrow the selection to the area containing the selected ID is triggered.
 */
function isSelectionActionEvent (
  event: GizmoTransformActionEvent | GizmoSelectionActionEvent,
): event is GizmoSelectionActionEvent {
  return (event as GizmoSelectionActionEvent).selectedIds !== undefined;
}

/**
 * Check if the transformation event explicitly carries the ID of the Gizmo that performed the direct transformation.
 * @param event Gizmo transformation event
 * @returns itemIds is an array when it is a required field.
 */
function hasTransformItemIds (
  event: GizmoTransformActionEvent,
): event is GizmoTransformActionEvent & Required<Pick<GizmoTransformActionEvent, 'itemIds'>> {
  return Array.isArray(event.itemIds);
}

/** Record the zone transformation and generate corresponding commands. */
class SelectionTransformCommandRecorder {
  private readonly context: CommandBindingContext;
  private readonly frameRecorder: FrameCommandRecorder;

  private transformOldSnapshots: Map<string, TransformSnapshot> | undefined;
  private transformItemIds: string[] = [];
  private cardResizeSnapshot: CardResizeSnapshot | undefined;

  /**
   * Create a recorder for a single interaction, holding snapshots and pending command history.
   * @param context The Artis service context is required for the command binding.
   */
  constructor (context: CommandBindingContext) {
    this.context = context;
    this.frameRecorder = new FrameCommandRecorder(context);
  }

  /**
   * Clear the previous incomplete state, and capture the complete transformation snapshot of the currently selected element.
   * @param param Start the event transformation; the selection event will synchronize with the new selected ID.
   */
  actionStart (param: GizmoTransformActionEvent | GizmoSelectionActionEvent): void {
    const context = this.context;

    this.clearPending();
    // Selection events must replace Selection first so subsequent snapshots include newly selected items.
    if (isSelectionActionEvent(param)) {
      context.editor2D.getSelection().clearSelectedItems();
      context.editor2D.getSelection().addSelectedItems(param.selectedIds);
    }
    // Select the element: `selection`. Extract `instanceId` and translate `itemService.toElementId` to filter `store` by element ID.
    // MoveSelection excludes descendants with selected ancestors so Group-driven movement cannot transform descendants twice.
    // Command snapshots must use the same top-level items; otherwise undo/redo moves descendants twice again.
    const transformIds = !isSelectionActionEvent(param) && hasTransformItemIds(param)
      ? param.itemIds
      : context.editor2D.getSelection().getSelectedIds();
    const elementIds = transformIds.map(id => context.itemService.toElementId(id));
    const selectedItems = context.store.items.filter(item => elementIds.includes(item.id));

    if (selectedItems.length === 0) {
      return;
    }
    this.transformItemIds = selectedItems.map(item => item.id);
    this.transformOldSnapshots = new Map<string, TransformSnapshot>();
    for (const item of selectedItems) {
      this.transformOldSnapshots.set(item.id, {
        position: [...item.property.position] as [number, number],
        scale: [...item.property.scale] as [number, number],
        rotation: item.property.rotation?.[2] ?? 0,
        width: item.property.width,
        height: item.property.height,
        fontSize: item.type === ArtisItemType.TEXT ? item.property.fontSize : undefined,
        lineHeight: item.type === ArtisItemType.TEXT ? item.property.lineHeight : undefined,
        richText: item.type === ArtisItemType.RICH_TEXT ? {
          fontSize: item.property.fontSize,
          lineHeight: item.property.lineHeight,
          letterSpacing: item.property.letterSpacing,
          autoResize: item.property.autoResize,
        } : undefined,
      });
    }
    this.captureCardResizeSnapshot(selectedItems);
  }

  /**
   * Apply container placement decisions synchronously, stage executed commands, and register AUTO Frames for deferred rearrangement.
   * @param data Gizmo's entry, exit, or separation decisions involving Group child elements.
   */
  placementChange (data: SelectionPlacementChange): void {
    this.frameRecorder.placementChange(data);
  }

  /**
   * Report live Gizmo transforms as property-change events; defer actual history recording until commit.
   * @param data Current transformation event; content is applied by Gizmo in real time.
   */
  actionUpdate (data: GizmoTransformActionEvent | GizmoSelectionActionEvent): void {
    const resizedCard = !isSelectionActionEvent(data) && this.updateCardLayoutSize(data.transformType);

    this.context.emit('item.propertychange', {
      id: this.transformItemIds[0],
      propertyKeys: resizedCard !== false
        ? resizedCard === 'x' ? ['position', 'width'] : ['position', 'width', 'height']
        : ['position'],
    });
  }

  /**
   * Consolidate selection/transform interactions into a batch of undoable commands, closing the batch even on exceptions or early returns.
   * @param data Commit event carrying the final selection or final transform type
   */
  actionCommit (data: GizmoTransformActionEvent | GizmoSelectionActionEvent): void {
    const context = this.context;

    // 1. Distinguish selection commits from transform commits; record pure selection changes independently and finish immediately.
    if (isSelectionActionEvent(data)) {
      const newIds = data.selectedIds;
      const oldIds = data.oldSelectedIds ?? [];

      context.editor2D.getSelection().clearSelectedItems();
      context.editor2D.getSelection().addSelectedItems(newIds);
      const isSameSelection = oldIds.length === newIds.length && oldIds.every((id: string) => newIds.includes(id));

      if (!isSameSelection) {
        const command = new SelectionSetCommand({
          newSelectedIds: [...newIds],
          oldSelectedIds: [...oldIds],
          /**
           * Replace the current selection with a historical snapshot.
           * @param ids Restore the Gizmo's ID that was selected.
           */
          applySelection: (ids: string[]) => {
            context.editor2D.getSelection().setSelectedItems(ids);
          },
        });

        context.commandService.record(command);
      }
      this.clearPending();

      return;
    }

    // 2. Verify snapshots or executed placement commands, and enable unified history batch.
    if ((!this.transformOldSnapshots || this.transformItemIds.length === 0) && !this.frameRecorder.hasPendingCommands()) {
      return;
    }
    context.commandService.beginBatch();
    try {
      // 3. First, handle drag-and-drop commands that have already been executed by parent-child relationships, then submit the final layout of AUTO Frame.
      this.frameRecorder.recordPendingCommands();

      if (!this.transformOldSnapshots || this.transformItemIds.length === 0) {
        return;
      }
      if (!isSelectionActionEvent(data)) {
        this.commitCardLayoutSize(data.transformType);
      }
      context.itemService.syncAllItemsFromPlayer();
      const activeType = data.transformType;
      const singleTextItemId = this.transformItemIds.length === 1
        && context.store.items.find(item => item.id === this.transformItemIds[0])?.type === ArtisItemType.TEXT
        ? this.transformItemIds[0]
        : undefined;

      this.frameRecorder.commitAutoLayouts(
        activeType === TransformType.TRANSLATION ? data.autoLayoutChange : undefined,
      );

      // 4. Build one precise transform command from the initial snapshot and current Store state to avoid repeating Gizmo transforms.
      if (activeType === TransformType.TRANSLATION) {
        const firstId = this.transformItemIds[0];
        const oldPos = this.transformOldSnapshots.get(firstId)!.position;
        const item = context.store.items.find(i => i.id === firstId);

        if (!item) {
          return;
        }
        const newPos = item.property.position;
        const delta: [number, number] = [newPos[0] - oldPos[0], newPos[1] - oldPos[1]];

        if (Math.abs(delta[0]) < 0.001 && Math.abs(delta[1]) < 0.001) {
          this.transformOldSnapshots = undefined;

          return;
        }
        if (singleTextItemId != null && singleTextItemId !== '') {
          context.commandService.record(new TextMoveCommand({
            itemId: singleTextItemId,
            deltaPosition: delta,
            itemService: context.itemService,
            store: context.store,
            oldPosition: oldPos,
          }));
        } else {
          const command = new TransformMoveCommand({
            itemIds: this.transformItemIds,
            deltaPosition: delta,
            itemService: context.itemService,
            store: context.store,
          });

          for (const [id, snapshot] of this.transformOldSnapshots) {
            command.oldPositions.set(id, snapshot.position);
          }
          context.commandService.record(command);
        }
      } else if (activeType === TransformType.SCALE || activeType === TransformType.WIDTH_SCALE) {
        const newSnapshots = new Map<string, ScaleSnapshot>();

        for (const id of this.transformItemIds) {
          const item = context.store.items.find(i => i.id === id);

          if (item) {
            newSnapshots.set(id, {
              position: [...item.property.position] as [number, number],
              scale: [...item.property.scale] as [number, number],
              rotation: item.property.rotation?.[2] ?? 0,
              width: item.property.width,
              height: item.property.height,
              richText: item.type === ArtisItemType.RICH_TEXT ? {
                fontSize: item.property.fontSize,
                lineHeight: item.property.lineHeight,
                letterSpacing: item.property.letterSpacing,
                autoResize: item.property.autoResize,
              } : undefined,
            });
          }
        }
        if (singleTextItemId != null && singleTextItemId !== '') {
          const oldSnapshot = this.transformOldSnapshots.get(singleTextItemId)!;
          const textItem = context.store.items.find(item => item.id === singleTextItemId);

          if (!isTextItem(textItem) || oldSnapshot.fontSize === undefined || oldSnapshot.lineHeight === undefined) {
            return;
          }
          const textNewSnapshot = newSnapshots.get(singleTextItemId)!;

          context.commandService.record(new TextScaleCommand({
            itemId: singleTextItemId,
            newSnapshot: {
              ...textNewSnapshot,
              fontSize: textItem.property.fontSize,
              lineHeight: textItem.property.lineHeight,
            },
            itemService: context.itemService,
            store: context.store,
            oldSnapshot: {
              position: oldSnapshot.position,
              scale: oldSnapshot.scale,
              rotation: oldSnapshot.rotation,
              width: oldSnapshot.width,
              height: oldSnapshot.height,
              fontSize: oldSnapshot.fontSize,
              lineHeight: oldSnapshot.lineHeight,
            },
          }));
        } else {
          const command = new TransformScaleCommand({
            itemIds: this.transformItemIds,
            newSnapshots,
            itemService: context.itemService,
            store: context.store,
          });

          for (const [id, snapshot] of this.transformOldSnapshots) {
            command.oldSnapshots.set(id, {
              position: snapshot.position,
              scale: snapshot.scale,
              rotation: snapshot.rotation,
              width: snapshot.width,
              height: snapshot.height,
              richText: snapshot.richText,
            });
          }
          context.commandService.record(command);
        }
      } else if (activeType === TransformType.ROTATION) {
        const newSnapshots = new Map<string, RotateSnapshot>();

        for (const id of this.transformItemIds) {
          const item = context.store.items.find(i => i.id === id);

          if (item) {
            newSnapshots.set(id, {
              position: [...item.property.position] as [number, number],
              rotation: item.property.rotation?.[2] ?? 0,
            });
          }
        }
        if (singleTextItemId != null && singleTextItemId !== '') {
          const oldSnapshot = this.transformOldSnapshots.get(singleTextItemId)!;
          const newSnapshot = newSnapshots.get(singleTextItemId)!;

          context.commandService.record(new TextRotateCommand({
            itemId: singleTextItemId,
            newRotation: newSnapshot.rotation,
            newPosition: newSnapshot.position,
            itemService: context.itemService,
            store: context.store,
            oldRotation: oldSnapshot.rotation,
            oldPosition: oldSnapshot.position,
          }));
        } else {
          const command = new TransformRotateCommand({
            itemIds: this.transformItemIds,
            newSnapshots,
            itemService: context.itemService,
            store: context.store,
          });

          for (const [id, snapshot] of this.transformOldSnapshots) {
            command.oldSnapshots.set(id, {
              position: snapshot.position,
              rotation: snapshot.rotation,
            });
          }
          context.commandService.record(command);
        }
      }

    } finally {
      // 5. Close the batch, notify final properties, and release this interaction's snapshot even if a branch returns early.
      context.commandService.endBatch('transform.frameMove');
      context.emit('item.propertychange', { id: this.transformItemIds[0], propertyKeys: ['position', 'scale', 'rotation', 'width', 'height'] });
      this.clearPending();
    }
  }

  /** Discard unfinished operation snapshots without changing scene state or history. */
  clearPending (): void {
    this.frameRecorder.clearPending();
    this.transformOldSnapshots = undefined;
    this.transformItemIds = [];
    this.cardResizeSnapshot = undefined;
  }

  /**
   * Save Player local dimensions and scale when a single Card enters layout-size adjustment.
   * autoScale Card uses the overall scaling of the surrounding element, not absorbing the `width` and `height`.
   * @param selectedItems The Artis element for the current round is directly transformed.
   */
  private captureCardResizeSnapshot (selectedItems: { id: string; type: ArtisItem['type']; property: { width: number; height: number } }[]): void {
    if (selectedItems.length !== 1 || selectedItems[0].type !== ArtisItemType.CARD) {
      return;
    }
    const item = selectedItems[0];
    const resizeBehavior = this.context.resolveResizeBehavior?.(item.id) ?? 'scale';

    if (resizeBehavior === 'scale') {
      return;
    }
    const resizeAxis = resizeBehavior === 'resize-x'
      ? 'x'
      : resizeBehavior === 'resize-y'
        ? 'y'
        : 'both';
    const playerItem = this.context.itemService.findPlayerItemById(item.id);
    const size = playerItem?.transform?.size;
    const scale = playerItem?.transform?.scale;

    if (!size || !scale || !Number.isFinite(size.x) || !Number.isFinite(size.y) || !Number.isFinite(scale.x) || !Number.isFinite(scale.y)) {
      return;
    }
    this.cardResizeSnapshot = {
      itemId: item.id,
      width: item.property.width,
      height: item.property.height,
      localSize: [size.x, size.y],
      scale: [scale.x, scale.y, scale.z],
      resizeAxis,
    };
  }

  /**
   * During drag, project the temporary Player scale of the Card onto the HTML layout dimensions to allow content to wrap to the next line as the width changes.
   * @param transformType The current Gizmo transformation type.
   * @returns Actual zoom axis; returns false on unhandled case
   */
  private updateCardLayoutSize (transformType: TransformType): 'both' | 'x' | 'y' | false {
    const snapshot = this.cardResizeSnapshot;

    if (!snapshot || (transformType !== TransformType.SCALE && transformType !== TransformType.WIDTH_SCALE)) {
      return false;
    }
    const item = this.context.store.items.find(candidate => candidate.id === snapshot.itemId);
    const playerItem = this.context.itemService.findPlayerItemById(snapshot.itemId);
    const scale = playerItem?.transform?.scale;

    if (!item || !scale || snapshot.scale[0] === 0 || snapshot.scale[1] === 0) {
      return false;
    }
    const scaleRatioX = scale.x / snapshot.scale[0];
    const scaleRatioY = scale.y / snapshot.scale[1];

    if (!Number.isFinite(scaleRatioX) || !Number.isFinite(scaleRatioY)) {
      return false;
    }
    const ratioX = Math.abs(scaleRatioX);
    const ratioY = Math.abs(scaleRatioY);

    if (snapshot.resizeAxis !== 'y') {
      item.property.width = snapshot.width * ratioX;
    }
    if (snapshot.resizeAxis !== 'x') {
      item.property.height = snapshot.height * ratioY;
    }
    this.absorbCardResizeTransform(snapshot, playerItem.transform, scaleRatioX, scaleRatioY, 'absolute');

    return snapshot.resizeAxis;
  }

  /**
   * Set the temporary scale of the Card to match the Player's local dimensions and persist the card's dimensions in its actual size.
   * @param transformType The current Gizmo transformation type.
   */
  private commitCardLayoutSize (transformType: TransformType): void {
    const snapshot = this.cardResizeSnapshot;

    if (!snapshot || (transformType !== TransformType.SCALE && transformType !== TransformType.WIDTH_SCALE)) {
      return;
    }
    const playerItem = this.context.itemService.findPlayerItemById(snapshot.itemId);
    const transform = playerItem?.transform;

    if (!transform || snapshot.scale[0] === 0 || snapshot.scale[1] === 0) {
      return;
    }
    const ratioX = transform.scale.x / snapshot.scale[0];
    const ratioY = transform.scale.y / snapshot.scale[1];

    if (!Number.isFinite(ratioX) || !Number.isFinite(ratioY)) {
      return;
    }
    this.absorbCardResizeTransform(snapshot, transform, ratioX, ratioY, 'incremental');
  }

  /**
   * Absorb Card size changes temporarily stored by Gizmo in transform.scale into transform.size.
   * actionupdate calculates the absolute dimensions when pressed to ensure that the HTML layout is normalized before the scale is set to one.
   * actioncommit absorbs only any remaining incremental scale using current dimensions.
   * @param snapshot This is a snapshot of the Card's scaling animation.
   * @param transform Player transformation
   * @param ratioX X scale ratio relative to pointer-down
   * @param ratioY Y scale ratio relative to pointer-down
   * @param mode Bottom-up update or submission phase for absolute dimensions.
   */
  private absorbCardResizeTransform (
    snapshot: CardResizeSnapshot,
    transform: {
      size: { x: number; y: number };
      setSize: (x: number, y: number) => void;
      setScale: (x: number, y: number, z: number) => void;
    },
    ratioX: number,
    ratioY: number,
    mode: 'absolute' | 'incremental',
  ): void {
    const widthBase = mode === 'absolute' ? snapshot.localSize[0] : transform.size.x;
    const heightBase = mode === 'absolute' ? snapshot.localSize[1] : transform.size.y;

    transform.setSize(
      snapshot.resizeAxis === 'y' ? transform.size.x : widthBase * Math.abs(ratioX),
      snapshot.resizeAxis === 'x' ? transform.size.y : heightBase * Math.abs(ratioY),
    );
    transform.setScale(
      snapshot.resizeAxis === 'y' ? snapshot.scale[0] : snapshot.scale[0] * (ratioX < 0 ? -1 : 1),
      snapshot.resizeAxis === 'x' ? snapshot.scale[1] : snapshot.scale[1] * (ratioY < 0 ? -1 : 1),
      snapshot.scale[2],
    );
  }

  /**
   * Refresh the children of the Frame so that the Gizmo's instanceId event matches the Store's elementId data.
   * @param frameId Gizmo provides an instanceId for the Frame instance.
   */
  frameRefreshChildren (frameId: string): void {
    this.frameRecorder.refreshChildren(frameId);
  }
}

type TransformActionBindingOptions = {
  placement?: boolean;
  frameRefresh?: boolean;
}

/**
 * Create a shared transformation event binding with the option to open container placement and Frame children refresh capabilities.
 * @param context The Artis service context is required for the command binding.
 * @param options optional placement switch for Frame refresh event
 * @returns Bind to a single Gizmo instance's event handler.
 */
function createTransformActionBinding (
  context: CommandBindingContext,
  options: TransformActionBindingOptions = {},
): CommandActionBinding {
  const recorder = new SelectionTransformCommandRecorder(context);

  return {
    /**
     * Capture the snapshot of the interaction before it starts.
     * @param event Gizmo actionstart event
     */
    actionstart: event => {
      recorder.actionStart(event as GizmoTransformActionEvent | GizmoSelectionActionEvent);
    },
    /**
     * Submit the final transformation or selection change to the history.
     * @param event The Gizmo actioncommit event.
     */
    actioncommit: event => {
      recorder.actionCommit(event as GizmoTransformActionEvent | GizmoSelectionActionEvent);
    },
    /**
     * Notify the properties of the forwarded interaction changes.
     * @param event Gizmo actionupdate event
     */
    actionupdate: event => {
      recorder.actionUpdate(event as GizmoTransformActionEvent | GizmoSelectionActionEvent);
    },
    placementchange: options.placement === true
      ? event => {
        recorder.placementChange(event);
      }
      : undefined,
    framerefreshchildren: options.frameRefresh === true
      ? event => {
        recorder.frameRefreshChildren(event.frameId);
      }
      : undefined,
    /** Discard uncommitted interaction snapshots without changing the scene or history. */
    dispose: () => {
      recorder.clearPending();
    },
  };
}

/**
 * @internal
 * Create a transform binding with Frame children that refreshes on zooming the selection Gizmo.
 * @param context The Artis service context is required for the command binding.
 */
export const registerResizeSelectionCommandBinding: CommandBindingFactory = context => (
  createTransformActionBinding(context, { frameRefresh: true })
);

/**
 * @internal
 * Create a base transform binding for the corner rotation Gizmo.
 * @param context The Artis service context is required for the command binding.
 */
export const registerCornerRotationCommandBinding: CommandBindingFactory = context => (
  createTransformActionBinding(context)
);

/**
 * @internal
 * Create a transform binding for the Gizmo to support container placement decisions.
 * @param context The Artis service context is required for the command binding.
 */
export const registerMoveSelectionCommandBinding: CommandBindingFactory = context => (
  createTransformActionBinding(context, { placement: true })
);
