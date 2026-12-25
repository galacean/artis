import { Matrix4, Vector2, Vector3, getItemViewBox, FrameLayoutMode } from '../../../shared';
import type { VFXItem, LayoutInfo, FrameManager } from '../../../shared';
import { moveItemToFrame, moveItemOutOfFrame, getItemTransformUnderParent } from '../../renderer/player';
import { isFrameItem, isGroupItem } from '../../item';
import type { FrameItem, ArtisItem } from '../../item';
import type { BaseStore } from '../../store';
import type { Renderer } from '../../renderer';
import { deepClone } from '../../../utils/common-utils';
import type { ViewService } from '../view';
import type { FrameItemPort } from './types';

type RuntimeTransformInfo = NonNullable<ReturnType<typeof getItemTransformUnderParent>>

type FrameRuntimeMovePlan = {
  itemId: string;
  artisItem: ArtisItem;
  playerItem: VFXItem;
  sourceParentId: string | undefined;
  sourceParent: ArtisItem | undefined;
  rollbackParent: VFXItem;
  rollbackTransform: RuntimeTransformInfo;
  targetTransform: RuntimeTransformInfo;
}

type FrameModelSnapshot = {
  frame: FrameItem;
  children: string[];
  layoutInfos: Record<string, LayoutInfo> | undefined;
}

/** Manages the relationship of Frame children, layout modes, and automatic layout. @internal */
export class FrameService {
  private itemService: FrameItemPort;
  private store: BaseStore;
  private renderer: Renderer;
  private viewService: ViewService;
  private frameManager: FrameManager;

  /**
   * Inject `ItemService` and infrastructure dependencies.
   * @param itemService Element facade service
   * @param store Data storage
   * @param renderer Render Pipeline
   * @param viewService Viewport service
   * @param frameManager "Run-time module for the frame"
   */
  constructor (
    itemService: FrameItemPort,
    store: BaseStore,
    renderer: Renderer,
    viewService: ViewService,
    frameManager: FrameManager,
  ) {
    this.itemService = itemService;
    this.store = store;
    this.renderer = renderer;
    this.viewService = viewService;
    this.frameManager = frameManager;
    for (const item of store.items) {
      if (isFrameItem(item)) {
        item.bindFrameManager(frameManager, {
          /**
           * Convert the element ID to the runtime ID used by the FrameManager.
           * @param id Item ID
           */
          toRuntimeId: id => this.itemService.toVfxItemId(id),
          /**
           * Convert the runtime ID returned by FrameManager to an element ID.
           * @param id Run-time ID
           */
          toElementId: id => this.itemService.toElementId(id),
        });
      }
    }
  }

  /**
   * Modify the layout mode of the canvas, refresh the background color, and execute an automatic layout immediately when switching to auto.
   * @param id board ID
   * @param layoutMode The layout mode is either 'auto' or 'free'.
   */
  updateFrameLayoutMode (id: string, layoutMode: 'auto' | 'free'): void {
    const artisItem = this.store.items.find(item => item.id === id) as FrameItem | undefined;

    if (!artisItem) {
      return;
    }
    artisItem.property.layoutMode = layoutMode === 'auto' ? FrameLayoutMode.AUTO : FrameLayoutMode.FREE;

    // Switch to auto-layout mode and immediately perform a layout calculation.
    if (layoutMode === 'auto') {
      this.applyFrameAutoLayout(id);
    }
  }

  /**
   * Calculate complete layoutInfos after a single item's row/column change without modifying any data.
   *
   * @param frameId board ID
   * @param draggedItemId The ID of the element being dragged.
   * @param fromRow Starting row
   * @param fromColumn Start column
   * @param toRow Target line
   * @param toColumn "Target column"
   * @returns Return `undefined` if there is no `layoutInfos` for a `Frame` or if an element is dragged.
   */
  computeLayoutInfosAfterReorder (
    frameId: string,
    draggedItemId: string,
    fromRow: number,
    fromColumn: number,
    toRow: number,
    toColumn: number,
  ): Record<string, LayoutInfo> | undefined {
    const frameItem = this.store.items.find(item => item.id === frameId) as FrameItem | undefined;

    if (!frameItem?.property.layoutInfos) {
      return undefined;
    }

    const draggedItem = this.store.items.find(item => item.id === draggedItemId);

    if (!draggedItem) {
      return undefined;
    }

    // 1. Adjust other items' rows/columns together, returning a fresh result without mutating the original data.
    const nextLayoutInfos = this.frameManager.computeLayoutInfosAfterReorder(
      this.itemService.toVfxItemId(frameId),
      this.itemService.toVfxItemId(draggedItemId),
      fromRow,
      fromColumn,
      toRow,
      toColumn,
    );

    if (!nextLayoutInfos) {
      return undefined;
    }

    // 2. Set the target row and column for the dragged element.
    const persistedLayoutInfos: Record<string, LayoutInfo> = {};

    for (const [runtimeId, info] of Object.entries(nextLayoutInfos)) {
      persistedLayoutInfos[this.itemService.toElementId(runtimeId)] = info;
    }

    return persistedLayoutInfos;
  }

  /**
   * Adjust the layout of elements within the Frame by writing back the new layoutInfos and re-arranging them based on their new positions.
   * @param frameId board ID
   * @param draggedItemId The ID of the element being dragged.
   * @param fromRow Starting row
   * @param fromColumn Start column
   * @param toRow Target line
   * @param toColumn "Target column"
   */
  adjustFrameLayoutOrder (
    frameId: string,
    draggedItemId: string,
    fromRow: number,
    fromColumn: number,
    toRow: number,
    toColumn: number,
  ): void {
    const frameItem = this.store.items.find(item => item.id === frameId) as FrameItem | undefined;

    if (!frameItem) {
      return;
    }

    const nextLayoutInfos = this.computeLayoutInfosAfterReorder(
      frameId,
      draggedItemId,
      fromRow,
      fromColumn,
      toRow,
      toColumn,
    );

    if (!nextLayoutInfos) {
      return;
    }

    // Write back the complete `layoutInfos`, then reorganize all elements based on this information.
    frameItem.property.layoutInfos = nextLayoutInfos;
    this.applyFrameAutoLayout(frameId);
  }

  /**
   * Modify the elements of the drawing board.
   * @param id board ID
   * @param children List of child element IDs
   */
  updateFrameChildren (id: string, children: string[]): void {
    const artisItem = this.store.items.find(item => item.id === id) as FrameItem | undefined;

    if (!artisItem) {
      return;
    }
    artisItem.property.children = children;
  }

  /**
   * Move the top-level element into the Frame while preserving world transformations.
   * @param itemIds List of element IDs to be moved (elementId)
   * @param frameId Target Frame ID (elementId)
   */
  moveItemsToFrame (itemIds: string[], frameId: string): void {
    // 1. Verify that the target Frame and its Player sub-pipeline are ready.
    const frameItem = this.itemService.getArtisItem(frameId);

    if (!isFrameItem(frameItem)) {
      console.warn(`Item ${frameId} is not a Frame.`);

      return;
    }
    const subCompositionItemId = frameItem.subCompositionItemId;

    if (!subCompositionItemId) {
      console.warn(`Frame ${frameId} has no sub composition ID.`);

      return;
    }
    const frameController = this.itemService.findPlayerItemById(frameId);

    if (!frameController) {
      console.warn(`Frame controller ${frameId} not found.`);

      return;
    }
    const subCompositionItem = this.resolveFrameRuntimeParent(frameItem, frameController);

    if (!subCompositionItem) {
      console.warn(`Frame ${frameId} has no sub-composition.`);

      return;
    }

    // 2. Preflight all top-level items in this batch before making any Player or Store changes.
    const batch = new Set(itemIds);
    const plans: FrameRuntimeMovePlan[] = [];

    for (const itemId of itemIds) {
      const artisItem = this.itemService.getArtisItem(itemId);

      if (!artisItem) {
        continue;
      }
      // When the element is in a batch, it is moved by its parent group, and it does not need to be moved again.
      if (artisItem.parentId != null && artisItem.parentId !== '' && batch.has(artisItem.parentId)) {
        continue;
      }
      // Go to the target canvas instead of proceeding.
      if (artisItem.parentId === frameId) {
        continue;
      }
      const playerItem = this.itemService.findPlayerItemById(itemId);

      if (!playerItem) {
        console.warn(`Player item ${itemId} not found.`);
        continue;
      }
      const targetTransform = getItemTransformUnderParent(playerItem, subCompositionItem);
      const rollbackParent = this.resolveRuntimeParent(artisItem.parentId);

      if (!targetTransform || !rollbackParent) {
        console.warn(`Failed to calculate runtime parent or transform for item ${itemId}.`);
        continue;
      }
      const rollbackTransform = getItemTransformUnderParent(playerItem, rollbackParent);

      if (!rollbackTransform) {
        console.warn(`Failed to calculate rollback transform for item ${itemId}.`);
        continue;
      }
      plans.push({
        itemId,
        artisItem,
        playerItem,
        sourceParentId: artisItem.parentId,
        sourceParent: artisItem.parentId != null && artisItem.parentId !== ''
          ? this.itemService.getArtisItem(artisItem.parentId)
          : undefined,
        rollbackParent,
        rollbackTransform,
        targetTransform,
      });
    }
    if (plans.length === 0) {
      return;
    }

    // 3. First migrate Player; restore in reverse order if any migration fails, Store has not been modified.
    const appliedPlans: FrameRuntimeMovePlan[] = [];

    try {
      for (const plan of plans) {
        appliedPlans.push(plan);
        moveItemToFrame(plan.playerItem, subCompositionItem, plan.targetTransform);
      }
    } catch (error) {
      this.throwAfterRuntimeRollback(error, appliedPlans);
    }

    // 4. When the Player completes successfully, the Store is submitted; when the Store fails to submit, the model and runtime are restored.
    const frameSnapshots = this.captureFrameSnapshots([
      frameItem,
      ...plans.map(plan => plan.sourceParent).filter(isFrameItem),
    ]);
    const groupSnapshots = new Map<ArtisItem, string[]>();
    const parentSnapshots = new Map(plans.map(plan => [plan.artisItem, plan.artisItem.parentId]));

    for (const plan of plans) {
      if (plan.sourceParent && isGroupItem(plan.sourceParent)) {
        groupSnapshots.set(plan.sourceParent, [...plan.sourceParent.property.children]);
      }
    }
    try {
      for (const plan of plans) {
        if (plan.sourceParent && isFrameItem(plan.sourceParent)) {
          if (!plan.sourceParent.removeChild(plan.itemId)) {
            throw new Error(`[Artis] 从源 Frame children 移除元素失败。frameId=${plan.sourceParent.id}, itemId=${plan.itemId}`);
          }
        } else if (plan.sourceParent && isGroupItem(plan.sourceParent)) {
          plan.sourceParent.property.children = plan.sourceParent.property.children
            .filter(childId => childId !== plan.itemId);
        }
        const targetAlreadyContainsItem = frameItem.hasChild(plan.itemId);

        if (!targetAlreadyContainsItem && !frameItem.addChild(plan.itemId)) {
          throw new Error(`[Artis] 写入目标 Frame children 失败。frameId=${frameId}, itemId=${plan.itemId}`);
        }
        if (frameItem.property.layoutMode === FrameLayoutMode.AUTO) {
          if (!frameItem.setChildLayoutInfo(plan.itemId, { row: 0, column: 0 })) {
            throw new Error(`[Artis] 写入目标 Frame layoutInfo 失败。frameId=${frameId}, itemId=${plan.itemId}`);
          }
        }
        plan.artisItem.parentId = frameId;
      }
    } catch (error) {
      this.restoreFrameSnapshots(frameSnapshots);
      for (const [group, children] of groupSnapshots) {
        if (isGroupItem(group)) {
          group.property.children = [...children];
        }
      }
      for (const [item, parentId] of parentSnapshots) {
        item.parentId = parentId;
      }
      this.throwAfterRuntimeRollback(error, appliedPlans);
    }

    // 5. After batch relationship submissions, refresh the edit state and render.
    this.renderer.gotoEdit(undefined, this.store.items);
  }

  /**
   * Move the top-level element out of the Frame while preserving world transformations.
   * @param itemIds List of IDs to be removed.
   */
  moveItemsOutOfFrame (itemIds: string[]): void {
    // 1. Parse the root node of the main scene, serving as the default parent node after leaving the Frame.
    const rootPlayerItem = this.itemService.composition?.sceneRoot;

    if (!rootPlayerItem) {
      return;
    }

    // 2. First, fully recheck the top-level elements of the current batch; keep the elements that failed the check in their original state.
    const batch = new Set(itemIds);
    const plans: FrameRuntimeMovePlan[] = [];

    for (const id of itemIds) {
      const artisItem = this.itemService.getArtisItem(id);

      if (artisItem?.parentId != null && artisItem?.parentId !== '' && batch.has(artisItem.parentId)) {
        continue;
      }
      const frameItem = this.store.items.find(item => isFrameItem(item) && item.children.includes(id));

      if (!frameItem || !isFrameItem(frameItem)) {
        console.warn(`Item ${id} is not in frame.`);
        continue;
      }
      if (!frameItem.subCompositionItemId) {
        console.warn(`Frame ${frameItem.id} has no sub composition ID.`);
        continue;
      }
      const playerItem = this.itemService.findPlayerItemById(id);

      if (!playerItem) {
        console.warn(`Item ${id} is not in frame.`);
        continue;
      }
      const targetTransform = getItemTransformUnderParent(playerItem, rootPlayerItem);
      const rollbackParent = this.resolveRuntimeParent(frameItem.id);

      if (!targetTransform || !rollbackParent) {
        console.warn(`Failed to calculate transform info for item ${id}.`);
        continue;
      }
      const rollbackTransform = getItemTransformUnderParent(playerItem, rollbackParent);

      if (!rollbackTransform || !artisItem) {
        console.warn(`Failed to calculate rollback transform for item ${id}.`);
        continue;
      }
      plans.push({
        itemId: id,
        artisItem,
        playerItem,
        sourceParentId: frameItem.id,
        sourceParent: frameItem,
        rollbackParent,
        rollbackTransform,
        targetTransform,
      });
    }
    if (plans.length === 0) {
      return;
    }

    // 3. Player batches migrate to root; restore to individual sources on failure.
    const appliedPlans: FrameRuntimeMovePlan[] = [];

    try {
      for (const plan of plans) {
        appliedPlans.push(plan);
        moveItemOutOfFrame(plan.playerItem, undefined, rootPlayerItem, plan.targetTransform);
      }
    } catch (error) {
      this.throwAfterRuntimeRollback(error, appliedPlans);
    }

    // 4. When all players succeed, submit Frame children/layoutInfos and parentId.
    const sourceFrames = plans.map(plan => plan.sourceParent).filter(isFrameItem);
    const frameSnapshots = this.captureFrameSnapshots(sourceFrames);
    const parentSnapshots = new Map(plans.map(plan => [plan.artisItem, plan.artisItem.parentId]));

    try {
      for (const plan of plans) {
        if (plan.sourceParent && isFrameItem(plan.sourceParent)) {
          if (!plan.sourceParent.removeChild(plan.itemId)) {
            throw new Error(`[Artis] 从 Frame children 移除元素失败。frameId=${plan.sourceParent.id}, itemId=${plan.itemId}`);
          }
        }
        plan.artisItem.parentId = undefined;
      }
    } catch (error) {
      this.restoreFrameSnapshots(frameSnapshots);
      for (const [item, parentId] of parentSnapshots) {
        item.parentId = parentId;
      }
      this.throwAfterRuntimeRollback(error, appliedPlans);
    }

    // 5. After the migration, reorganize the affected Frames and refresh the editing state rendering.
    const needReapplyFrameIds = [...new Set(sourceFrames
      .filter(frame => frame.property.layoutMode === FrameLayoutMode.AUTO)
      .map(frame => frame.id))];

    needReapplyFrameIds.forEach(frameId => {
      this.applyFrameAutoLayout(frameId);
    });

    this.renderer.gotoEdit(undefined, this.store.items);
  }

  /**
   * Resolve the Player parent node corresponding to the item's current model parent.
   * @param parentId The current model parent ID; an empty value represents the root of the main scene.
   * @returns Return `undefined` when the player is not ready at runtime.
   */
  private resolveRuntimeParent (parentId: string | undefined): VFXItem | undefined {
    if (parentId == null || parentId === '') {
      return this.itemService.composition?.sceneRoot;
    }
    const parent = this.itemService.getArtisItem(parentId);

    if (parent && isFrameItem(parent)) {
      return this.resolveFrameRuntimeParent(parent);
    }

    return this.itemService.findPlayerItemById(parentId);
  }

  /**
   * Parse the control node to resolve the composition or Frame body as composition Player structure.
   * @param frameItem The goal is to work with the Frame editing model.
   * @param frameController The Frame Player node has been parsed; by default, queries are made based on Frame ID.
   */
  private resolveFrameRuntimeParent (
    frameItem: FrameItem,
    frameController = this.itemService.findPlayerItemById(frameItem.id),
  ): VFXItem | undefined {
    const subCompositionItemId = frameItem.subCompositionItemId;

    if (!frameController || !subCompositionItemId) {
      return undefined;
    }
    if (frameController.getInstanceId?.() === subCompositionItemId) {
      return frameController;
    }

    return frameController.children?.find(child => child.getInstanceId?.() === subCompositionItemId)
      ?? frameController.children?.[0];
  }

  /**
   * Capture isolated snapshots of affected Frame children and layoutInfos.
   * @param frames The Frame affected by this transaction.
   * @returns A snapshot of the de-duplicated model.
   */
  private captureFrameSnapshots (frames: FrameItem[]): FrameModelSnapshot[] {
    const uniqueFrames = new Map(frames.map(frame => [frame.id, frame]));

    return [...uniqueFrames.values()].map(frame => ({
      frame,
      children: [...frame.property.children],
      layoutInfos: deepClone(frame.property.layoutInfos),
    }));
  }

  /**
   * Restore the Frame model snapshot.
   * @param snapshots Restore the pending model snapshot.
   */
  private restoreFrameSnapshots (snapshots: FrameModelSnapshot[]): void {
    for (const snapshot of snapshots) {
      snapshot.frame.property.children = [...snapshot.children];
      snapshot.frame.property.layoutInfos = deepClone(snapshot.layoutInfos);
    }
  }

  /**
   * Revert the migrated Player; roll back itself on failure to preserve the original error and aggregate exceptions.
   * @param error Trigger the rollback on the original error.
   * @param plans The plan to migrate the Player has been executed.
   */
  private throwAfterRuntimeRollback (error: unknown, plans: FrameRuntimeMovePlan[]): never {
    const rollbackErrors: unknown[] = [];

    for (let index = plans.length - 1; index >= 0; index--) {
      const plan = plans[index];

      try {
        if (plan.sourceParentId === undefined) {
          moveItemOutOfFrame(plan.playerItem, undefined, plan.rollbackParent, plan.rollbackTransform);
        } else {
          moveItemToFrame(plan.playerItem, plan.rollbackParent, plan.rollbackTransform);
        }
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    }
    if (rollbackErrors.length > 0) {
      throw new AggregateError([error, ...rollbackErrors], '[Artis] Frame 迁移失败且运行时回滚不完整');
    }
    throw error;
  }

  /**
   * Apply the automatic layout result calculated by FrameManager to the child elements within the Frame.
   * @param frameId board ID
   */
  applyFrameAutoLayout (frameId: string): void {
    const frameItem = this.store.items.find(item => item.id === frameId) as FrameItem | undefined;

    if (!frameItem) {
      return;
    }

    const childItems = frameItem.property.children
      .map(childId => this.store.items.find(i => i.id === childId))
      .filter((item): item is NonNullable<typeof item> => item !== undefined);

    if (childItems.length === 0) {
      // Create an empty canvas, setting the minimum size to (40x40 = 20+20 padding).
      this.updateFrameItemSize(frameId, [1024, 1024]);

      return;
    }

    // 1. Build the layout using the current pixel dimensions of the child elements; group as a single cell using the union of descendants.
    const layoutItems = childItems.map(child => {
      const box = this.itemService.getFrameChildPixelBox(child.id);

      return {
        id: this.itemService.toVfxItemId(child.id),
        box: box,
      };
    });

    const layoutResult = this.frameManager.computeAutoLayout(this.itemService.toVfxItemId(frameId), layoutItems, {
      padding: 100,
      gap: 20,
    });

    if (!layoutResult) {
      return;
    }

    // 2. Resize the Frame to its own dimensions, keeping the top-left corner unchanged.
    //    Frame.position is the center; offset it after resizing so the top-left corner does not drift.
    const [newWidth, newHeight] = layoutResult.size;

    this.updateFrameItemSize(frameId, [newWidth, newHeight]);

    // 3. Convert the relative position of the frame's left top corner to the element's coordinates.
    const layoutInfos: Record<string, LayoutInfo> = {};

    for (const resultItem of layoutResult.items) {
      const childId = this.itemService.toElementId(resultItem.id);
      const child = childItems.find(i => i.id === childId);

      if (!child) {
        continue;
      }

      // Record the center of the group before the shift, to maintain relative offset for group members (the group is a single cell body undergoing translation).
      const prevPosition = [...child.property.position] as [number, number];

      const currentLeftTopX = frameItem.property.position[0] - newWidth / 2;
      const currentLeftTopY = frameItem.property.position[1] - newHeight / 2;

      // Draw the canvas at absolute pixel coordinates.
      const centerX = currentLeftTopX + resultItem.position[0];
      const centerY = currentLeftTopY + resultItem.position[1];

      // Update ArtisItem data (pixel layer, always absolute to the canvas coordinate system)
      child.property.position = [centerX, centerY];

      // Synchronize to the Player layer (consider parent-child relationships, convert to local coordinates).
      const playerItem = this.itemService.findPlayerItemById(childId);

      if (playerItem) {
        const viewPosition = this.itemService.interactionService.getViewPositionByPixelPoint(new Vector2(centerX, centerY));
        const worldPosition = this.itemService.interactionService.getWorldPositionByViewPosition(viewPosition) ?? new Vector3();

        // If there is a parent node, convert the world coordinate to local coordinates.
        const parentWorldMatrix = playerItem.transform.getParentMatrix();

        if (parentWorldMatrix) {
          const parentWorldInverse = new Matrix4().copyFrom(parentWorldMatrix).invert();

          worldPosition.applyMatrix(parentWorldInverse);
        }

        playerItem.transform.setPosition(...worldPosition.toArray());
        playerItem.transform.updateLocalMatrix();
      }

      // The group is being moved as a single cell, causing its descendants to automatically follow the Player layer. The data layer is also moved by the same delta to maintain consistency.
      if (isGroupItem(child)) {
        const deltaX = centerX - prevPosition[0];
        const deltaY = centerY - prevPosition[1];

        if (deltaX !== 0 || deltaY !== 0) {
          const descendants = this.itemService.collectItemsWithChildren([childId]).filter(d => d !== childId);

          for (const dId of descendants) {
            const dItem = this.itemService.getArtisItem(dId);

            if (dItem) {
              dItem.property.position = [dItem.property.position[0] + deltaX, dItem.property.position[1] + deltaY];
            }
          }
        }
      }

      layoutInfos[childId] = {
        row: resultItem.row,
        column: resultItem.column,
        position: resultItem.position,
      };
    }

    // 4. Submit the layout index and synchronize the edit state rendering.
    frameItem.property.layoutInfos = layoutInfos;
    this.renderer.gotoEdit();
  }

  /**
   * Update Frame data and Player dimensions synchronously.
   * @param id "Frame element ID"
   * @param size The target size is [width, height] (pixels).
   */
  updateFrameItemSize (id: string, size: [number, number]): void {
    const frameItem = this.store.items.find(item => item.id === id) as FrameItem | undefined;

    if (!frameItem || !isFrameItem(frameItem)) {
      return;
    }

    const [newWidth, newHeight] = size;

    // 1. Update ArtisItem data (pixel layer)
    frameItem.property.width = newWidth;
    frameItem.property.height = newHeight;

    // 2. Re-calculate world coordinates using pixel coordinates and synchronize them to the Player layer.
    //    (Consistent with the `updateItemTransform` method: viewport → pixel → world)
    const worldSizeVec = this.itemService.interactionService.getWorldSizeByPixelSize(new Vector2(newWidth, newHeight));

    const frameController = this.itemService.findPlayerItemById(id);

    if (!frameController) {
      return;
    }
    frameController.transform.setSize(worldSizeVec.x, worldSizeVec.y);
    frameController.transform.updateLocalMatrix();

    this.renderer.gotoEdit();
  }

  /**
   * Refresh Frame children by reverse-synchronizing Player parent/child relations into Frame.property.children.
   * @param frameId board ID
   */
  refreshFrameChildren (frameId: string): void {
    const frameItem = this.store.items.find(item => item.id === frameId) as FrameItem | undefined;
    const framePlayerItem = this.itemService.findPlayerItemById(frameId);

    if (!frameItem || !framePlayerItem) {
      return;
    }

    const containerSize = this.viewService.size.clone();

    const itemBox = getItemViewBox(framePlayerItem, containerSize);

    const toDeleteChildren: string[] = [];

    frameItem.property.children.forEach(child => {
      const childPlayerItem = this.itemService.findPlayerItemById(child)!;
      const childBox = getItemViewBox(childPlayerItem, containerSize);

      if (!itemBox.intersectsBox(childBox)) {
        toDeleteChildren.push(child);
      }
    });

    this.moveItemsOutOfFrame(toDeleteChildren);
  }
}
