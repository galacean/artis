import type { Command, CommandFailureInfo } from '../../types';
import type { BaseStore } from '../../../store';
import type { ItemService } from '../../../service';
import type { ItemSchema } from '../../../types';
import { ItemCreateCommand } from './item-create-command';
import { ArtisItemType } from '../../../item';
import { isEqual, deepClone } from '../../../../utils/common-utils';

/** The public parameters of the `item.delete` method, which accept either a single `itemId` or an `itemIds` list. */
export type ItemDeleteCommandInput =
  | {
    /** The ID of the target element. */
    itemId: string;
    /** List of target element IDs. */
    itemIds?: never; }
  | {
    /** List of target element IDs. */
    itemIds: string[];
    /** The ID of the target element. */
    itemId?: never; }

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ItemDeleteCommandArgs = {
  itemIds: string[];
  itemService: ItemService;
  store: BaseStore;
}

/**
 * Delete a single or multiple elements with a snapshot and a History.
 */
export class ItemDeleteCommand implements Command {
  readonly id: string;
  readonly commandId = 'item.delete';
  isHistorical = true;
  completion: Promise<void> = Promise.resolve();

  private readonly requestedIds: string[];
  private readonly itemService: ItemService;
  private readonly store: BaseStore;
  private snapshots: ItemSchema[] = [];
  private _deletedIds: string[] = [];
  private _missingIds: string[] = [];
  private currentIds: string[] = [];
  private externalParentSnapshots = new Map<string, ItemSchema>();
  private affectedSurvivorIds: string[] = [];
  private snapshotCaptured = false;
  private restoreCommand?: ItemCreateCommand;

  /**
   * Save the unique target for deletion, bind element query and storage capabilities.
   * @param args List of IDs to be deleted, element service, and Store.
   * @internal
   */
  constructor (args: ItemDeleteCommandArgs) {
    this.id = `item.delete_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.requestedIds = [...new Set(args.itemIds)];
    this.itemService = args.itemService;
    this.store = args.store;
  }

  /** The ID of the actually deleted element. */
  get deletedIds (): string[] {
    return [...this._deletedIds];
  }

  /** The ID of an element that is not found on the first execution. */
  get missingIds (): string[] {
    return [...this._missingIds];
  }

  /** The main detail of the operation that failed when resources were restored during the deletion of the resource itself for the first time. */
  get failure (): CommandFailureInfo | undefined {
    return this.restoreCommand?.failure;
  }

  /** The entire failure details of the resource recovery phase after the deletion rollback are canceled. */
  get failures (): readonly CommandFailureInfo[] {
    return this.restoreCommand?.failures ?? [];
  }

  /** In any mutation, take a snapshot of all elements before performing the deletion in the order of sub-elements. */
  execute (): void {
    if (this.snapshotCaptured) {
      return;
    }
    this.restoreCommand = undefined;
    this.completion = Promise.resolve();
    const availableSchemas = new Map<string, ItemSchema>();

    this._missingIds = [];
    for (const id of this.requestedIds) {
      collectSchemaWithDescendants(
        id,
        this.itemService,
        availableSchemas,
        new Set<string>(),
        this._missingIds,
        true,
      );
    }

    this._deletedIds = orderChildrenFirst([...availableSchemas.keys()], availableSchemas);
    this.snapshots = this._deletedIds.map(id => availableSchemas.get(id)!);
    this.externalParentSnapshots.clear();
    for (const schema of this.snapshots) {
      const parentId = schema.parentId;

      if (parentId == null || parentId === '' || availableSchemas.has(parentId) || this.externalParentSnapshots.has(parentId)) {
        continue;
      }
      const parentSchema = this.itemService.getItemSchema(parentId, true);

      if (parentSchema) {
        this.externalParentSnapshots.set(parentId, deepClone(parentSchema));
      }
    }
    this.snapshotCaptured = true;
    this.currentIds = [...this._deletedIds];
    this.isHistorical = this._deletedIds.length > 0;
    if (!this.isHistorical) {
      return;
    }

    this.affectedSurvivorIds = collectAffectedSurvivorIds(
      this.snapshots,
      this.externalParentSnapshots,
      new Set(this._deletedIds),
    );
    const before = this.captureAffectedSchemas();

    const removedIndexes: number[] = [];

    try {
      this.currentIds.forEach((id, index) => {
        this.itemService.removeItem(id);
        removedIndexes.push(index);
      });
    } catch (error) {
      this.restoreIndexes(removedIndexes);
      throw error;
    }
    this.recordAffectedMutations(before);
  }

  /** Batch restore according to the complete Schema, capturing the true ID of SceneArtis that may change. */
  undo (): void {
    const before = this.captureAffectedSchemas();

    this.restoreIndexes(this.snapshots.map((_, index) => index));
    this.recordAffectedMutations(before);
  }

  /** Only remove the initially parsed target; do not expand the target set. */
  redo (): void {
    this.completion = Promise.resolve();
    this.restoreCommand = undefined;
    const before = this.captureAffectedSchemas();
    const removedIndexes: number[] = [];

    try {
      this.currentIds.forEach((id, index) => {
        this.itemService.removeItem(id);
        removedIndexes.push(index);
      });
    } catch (error) {
      this.restoreIndexes(removedIndexes);
      throw error;
    }
    this.recordAffectedMutations(before);
  }

  /** replay carries only the ID of the first actual deleted pure data. */
  serializeReplay (): { args: { itemIds: string[] }; replayable: true } {
    return {
      args: { itemIds: [...this._deletedIds] },
      replayable: true,
    };
  }

  /**
   * Restore the specified snapshot index and write the true creation ID back to the current delete target.
   * @param indexes The index of the element that needs to be restored in the original snapshot array.
   */
  private restoreIndexes (indexes: number[]): void {
    if (indexes.length === 0) {
      this.completion = Promise.resolve();
      this.restoreCommand = undefined;

      return;
    }
    const schemas = indexes.map(index => this.snapshots[index]);
    const restore = new ItemCreateCommand({ schemas, itemService: this.itemService });

    this.restoreCommand = restore;
    restore.execute();
    this.completion = restore.completion;
    indexes.forEach((snapshotIndex, createdIndex) => {
      this.currentIds[snapshotIndex] = restore.createdIds[createdIndex];
    });
    this.restoreRelations(indexes);
  }

  /**
   * Reconnect parent/child relations using restored real IDs and the original parentId/children/layoutInfos.
   * @param restoredIndexes The index of the rebuilt element in the original snapshot array.
   */
  private restoreRelations (restoredIndexes: number[]): void {
    const currentIdByOriginal = new Map(
      this._deletedIds.map((originalId, index) => [originalId, this.currentIds[index]]),
    );
    const restoredCurrentIds = new Set(restoredIndexes.map(index => this.currentIds[index]));
    const restoredOriginalIds = new Set(restoredIndexes.map(index => this._deletedIds[index]));
    const parentSnapshots = new Map(this.externalParentSnapshots);

    for (const schema of this.snapshots) {
      const schemaType: string = schema.type;

      if (schema.id != null && schema.id !== '' && (schemaType === 'frame' || schemaType === 'group')) {
        parentSnapshots.set(schema.id, schema);
      }
    }

    for (const [originalParentId, parentSnapshot] of parentSnapshots) {
      const currentParentId = currentIdByOriginal.get(originalParentId) ?? originalParentId;
      const parent = this.itemService.getArtisItem(currentParentId);

      if (!parent) {
        continue;
      }
      const originalChildren = (parentSnapshot.property as { children?: string[] }).children ?? [];
      const desiredChildren = originalChildren
        .map(id => currentIdByOriginal.get(id) ?? id)
        .filter(id => this.itemService.getArtisItem(id) !== undefined);
      const parentWasRestored = restoredOriginalIds.has(originalParentId);
      const childrenToReconnect = parentWasRestored
        ? desiredChildren
        : desiredChildren.filter(id => restoredCurrentIds.has(id));

      if (parent.type === ArtisItemType.FRAME) {
        const frame = parent;

        if (childrenToReconnect.length > 0) {
          this.itemService.moveItemsToFrame(childrenToReconnect, currentParentId);
        }
        frame.property.children = desiredChildren;
        const layoutInfos = (parentSnapshot.property as { layoutInfos?: Record<string, unknown> }).layoutInfos;

        if (layoutInfos) {
          frame.property.layoutInfos = Object.fromEntries(
            Object.entries(deepClone(layoutInfos)).map(([id, info]) => [currentIdByOriginal.get(id) ?? id, info]),
          ) as typeof frame.property.layoutInfos;
        }
      } else if (parent.type === ArtisItemType.GROUP) {
        this.itemService.restoreGroupChildren(currentParentId, desiredChildren, childrenToReconnect);
      }
    }
  }

  /** Captures the surviving parent container, siblings, and container children that are affected by the deletion. */
  private captureAffectedSchemas (): Map<string, ItemSchema> {
    const snapshots = new Map<string, ItemSchema>();

    for (const id of this.affectedSurvivorIds) {
      const item = this.store.items.find(candidate => candidate.id === id);

      if (item) {
        snapshots.set(id, item.toSchema(true));
      }
    }

    return snapshots;
  }

  /**
   * Compare the mutation's new state to its old state, and write the current transaction to the state.
   * @param before Before the operation, the affected elements still exist.
   */
  private recordAffectedMutations (before: Map<string, ItemSchema>): void {
    for (const [itemId, oldSchema] of before) {
      const item = this.store.items.find(candidate => candidate.id === itemId);

      if (!item) {
        continue;
      }
      const newSchema = item.toSchema(true);
      const oldProperty = oldSchema.property as unknown as Record<string, unknown>;
      const newProperty = newSchema.property as unknown as Record<string, unknown>;
      const propertyKeys = [...new Set([
        ...Object.keys(oldProperty),
        ...Object.keys(newProperty),
      ])].filter(key => !isEqual(oldProperty[key], newProperty[key]));

      if (propertyKeys.length > 0) {
        this.itemService.recordItemPropertyMutation(itemId, propertyKeys);
      }
    }
  }
}

/**
 * Collect elements that exist during the deletion process but may change due to parent-child relationships or auto-layout.
 * @param deletedSchemas This code removes the schema snapshot of the element and its descendants.
 * @param externalParentSnapshots The snapshot of the parent container that is not deleted, indexed by the parent element ID.
 * @param deletedIds The IDs of all elements that were actually deleted.
 */
function collectAffectedSurvivorIds (
  deletedSchemas: ItemSchema[],
  externalParentSnapshots: Map<string, ItemSchema>,
  deletedIds: Set<string>,
): string[] {
  const affected = new Set<string>();
  /**
   * Add elements outside the deletion set to the tracked affected set.
   * @param id The ID of the element may change due to deletion operations.
   */
  const addSurvivor = (id: string): void => {
    if (!deletedIds.has(id)) {
      affected.add(id);
    }
  };
  /**
   * Collect the child elements that are not deleted from the snapshot.
   * @param schema Container Schema Snapshot with Sub-Element Lists.
   */
  const addChildren = (schema: ItemSchema): void => {
    const children = (schema.property as { children?: string[] }).children ?? [];

    children.forEach(addSurvivor);
  };

  for (const [parentId, parentSchema] of externalParentSnapshots) {
    addSurvivor(parentId);
    addChildren(parentSchema);
  }
  for (const schema of deletedSchemas) {
    if (schema.type === ArtisItemType.FRAME || schema.type === ArtisItemType.GROUP) {
      addChildren(schema);
    }
  }

  return [...affected];
}

/**
 * Generate a stable child-first deletion order from parentId relationships.
 * @param ids The ID to be deleted, originally in the same depth for stable sorting.
 * @param schemas This snapshot provides a delete snapshot by ID, preserving parent-child relationships.
 */
function orderChildrenFirst (
  ids: string[],
  schemas: Map<string, ItemSchema>,
): string[] {
  const inputOrder = new Map(ids.map((id, index) => [id, index]));
  const parentByChildren = new Map<string, string>();

  for (const [parentId, schema] of schemas) {
    const children = (schema.property as { children?: string[] }).children ?? [];

    for (const childId of children) {
      if (schemas.has(childId) && !parentByChildren.has(childId)) {
        parentByChildren.set(childId, parentId);
      }
    }
  }
  const depthMemo = new Map<string, number>();
  /**
   * Calculate and cache the depth of elements in a collection, stopping recursion upon encountering a circular reference.
   * @param id The ID of the elements to be calculated for depth.
   * @param visiting The current ID of the element being recursively traversed, used to detect circular references.
   */
  const depthOf = (id: string, visiting = new Set<string>()): number => {
    const cached = depthMemo.get(id);

    if (cached !== undefined) {
      return cached;
    }
    if (visiting.has(id)) {
      return 0;
    }
    visiting.add(id);
    const parentId = schemas.get(id)?.parentId ?? parentByChildren.get(id);
    const depth = parentId != null && parentId !== '' && schemas.has(parentId) ? depthOf(parentId, visiting) + 1 : 0;

    depthMemo.set(id, depth);

    return depth;
  };

  return [...ids].sort((left, right) => {
    const depthDiff = depthOf(right) - depthOf(left);

    return depthDiff || inputOrder.get(left)! - inputOrder.get(right)!;
  });
}

/**
 * Collect deletion roots and all descendants so deleting a container cannot degenerate into ungrouping or moving children out.
 *
 * The child elements are read recursively from the `children` list of the Schema, not by reverse querying from `parentId`.
 * This can cover Groups, Frames, Effects, and nested containers, as well as the first snapshot phase.
 * Store the complete data of each element for undo/redo functionality.
 * @param id ID of the item currently being collected
 * @param itemService Service providing item Schema queries
 * @param schemas accumulate snapshots by authoritative Schema ID
 * @param visiting The ID of the current element in the recursion path, used to prevent cycle references.
 * @param missingIds Collect the ID of the request root element that does not exist, to be reported by the caller.
 * @param isRequestedRoot Is the current element the root element explicitly requested for deletion by the caller?
 */
function collectSchemaWithDescendants (
  id: string,
  itemService: ItemService,
  schemas: Map<string, ItemSchema>,
  visiting: Set<string>,
  missingIds: string[],
  isRequestedRoot: boolean,
): void {
  if (schemas.has(id) || visiting.has(id)) {
    return;
  }

  const schema = itemService.getItemSchema(id, true);

  if (!schema) {
    if (isRequestedRoot) {
      missingIds.push(id);
    }

    return;
  }

  // Use `Schema.id` as a snapshot key to avoid querying layer reverting to results with an expired sub ID.
  const schemaId = schema.id ?? id;

  if (schemas.has(schemaId)) {
    return;
  }
  visiting.add(schemaId);
  schemas.set(schemaId, deepClone(schema));
  const children = (schema.property as { children?: string[] }).children ?? [];

  for (const childId of children) {
    collectSchemaWithDescendants(childId, itemService, schemas, visiting, missingIds, false);
  }
  visiting.delete(schemaId);
}
