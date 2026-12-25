import { CommandResourceStage } from '../../types';
import { generateGUID } from '../../../../shared';
import { deepClone } from '../../../../utils/common-utils';
import { ArtisItemType } from '../../../item';
import type { ItemService } from '../../../service';
import type { ItemSchema } from '../../../types';
import { createFailureRecorder, captureItemFailures, trackCommandCompletion, trackCommandWrites } from '../../failure';
import type { Command, CommandFailureInfo } from '../../types';

/** @internal */
export type ItemDuplicateCommandArgs = ItemDuplicateCommandInput & {
  /** ItemService - Domain service. */
  itemService: ItemService;
  /** Read the current Player zone. */
  getSelectedIds: () => string[];
  /** Write to the Player zone. */
  applySelection: (ids: string[]) => void;
  /** Convert the element ID to the Player ID used by the selection. */
  toSelectionId?: (id: string) => string;
}

/**
 * Public parameters for `item.duplicate`.
 *
 * The function is typically called with `itemIds`; replaying can use the fixed `schemas`, and they cannot be used as separate sources.
 */
export type ItemDuplicateCommandInput = {
  /** The ID of the root element to be copied. */
  itemIds?: string[];
  /** replay uses a fixed clone snapshot to avoid reading the current document again. */
  schemas?: ItemSchema[];
  /** The placement of new elements. */
  placement?: { type: 'offset'; delta: [number, number] } | { type: 'auto' };
  /** Set the newly created element as the current selection. */
  selectCreated?: boolean;
}

/**
 * Copy elements and their children, record the ID mapping between the original element and the copy.
 */
export class ItemDuplicateCommand implements Command {
  readonly id = `item.duplicate_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  readonly commandId = 'item.duplicate';
  readonly isHistorical: boolean;
  readonly params: Record<string, unknown>;
  completion: Promise<void> = Promise.resolve();
  readonly idMap: Record<string, string>;
  private readonly schemas: ItemSchema[];
  private readonly previousSelection: string[];
  private createdIds: string[] = [];
  private _failures: CommandFailureInfo[] = [];

  /** Create a copy command and solidify the Schema and ID mapping during the construction phase.
   * @param args Command-line arguments and runtime dependencies
   * @internal
   */
  constructor (private readonly args: ItemDuplicateCommandArgs) {
    const source = args.schemas ? deepClone(args.schemas) : args.itemService.getItemSchemasWithDescendants(args.itemIds ?? []);

    if (!args.schemas && (args.itemIds == null || args.itemIds.length === 0)) {
      throw new Error('[Artis] item.duplicate 至少需要一个 itemId');
    }
    this.idMap = args.schemas
      ? Object.fromEntries(source.map(schema => [schema.id!, schema.id!]))
      : Object.fromEntries(source.map(schema => [schema.id!, generateGUID()]));
    this.schemas = source.map(raw => {
      const schema = deepClone(raw);

      schema.id = args.schemas ? raw.id : this.idMap[raw.id!];
      schema.parentId = raw.parentId != null && raw.parentId !== '' ? (this.idMap[raw.parentId] ?? raw.parentId) : undefined;
      const property = schema.property as { children?: string[]; position?: [number, number] };

      if (property.children) {
        property.children = property.children.map(id => this.idMap[id] ?? id);
      }
      // Elements with position use canvas coordinates, even if they are inside a Frame/Group, not the parent's local coordinates.
      // When copying a container, all descendants must be offset along with the container, otherwise they will remain in their original positions after being reattached to the new container.
      if (args.placement?.type === 'offset' && property.position) {
        property.position[0] += args.placement.delta[0];
        property.position[1] += args.placement.delta[1];
      }

      return schema;
    });
    this.previousSelection = args.getSelectedIds();
    this.isHistorical = this.schemas.length > 0;
    this.params = { itemIds: [...(args.itemIds ?? [])], placement: deepClone(args.placement), selectCreated: args.selectCreated };
  }

  /** Clone an element and update the selection according to the configuration. */
  execute (): void {
    const tasks: Array<{ id: string; promise: Promise<void> }> = [];

    this._failures = [];
    const recorder = createFailureRecorder(this._failures);

    this.createdIds = this.schemas.map(schema => {
      const result = captureItemFailures(this.args.itemService, recorder,
        () => this.args.itemService.createItemCore(deepClone(schema)), { stage: CommandResourceStage.LOAD });

      if (result.resourcePromise) {
        tasks.push({ id: result.id, promise: result.resourcePromise });
      }

      return result.id;
    });
    if (this.args.selectCreated !== false) {
      this.args.applySelection(this.createdIds.map(id => this.args.toSelectionId?.(id) ?? this.args.itemService.toVfxItemId(id)));
    }
    const trackedTasks = tasks.map(({ id, promise }) => trackCommandCompletion(promise, recorder, { itemId: id, stage: CommandResourceStage.LOAD }));

    const completion = Promise.all(trackedTasks).then(() => {
      this.restoreDuplicatedFrameChildren();
    });

    this.completion = trackCommandCompletion(trackCommandWrites(completion, trackedTasks), recorder, { stage: CommandResourceStage.LOAD });
  }
  /** Remove the newly created element and restore the selection to the one before the previous selection. */
  undo (): void {
    for (const id of [...this.createdIds].reverse()) {
      this.args.itemService.removeItem(id);
    }
    this.args.applySelection(this.previousSelection);
  }
  /** Create elements by recreating them from a fixed snapshot. */
  redo (): void {
    this.execute();
  }

  /** Get the ID of the last generated element and the stable mapping. */
  get result (): { createdIds: string[]; idMap: Record<string, string> } {
    return { createdIds: [...this.createdIds], idMap: { ...this.idMap } };
  }

  /** The detailed information of the last failed resource copy attempt; the resolve/reject semantics of `completion` remain unchanged. */
  get failure (): CommandFailureInfo | undefined {
    return this._failures[0];
  }

  /** The details of the failure during the last copy phase collection of all resources are unavailable. */
  get failures (): readonly CommandFailureInfo[] {
    return [...this._failures];
  }
  /** Serialize the de-serialized Schema for replaying history. */
  serializeReplay (): { args: { schemas: ItemSchema[]; selectCreated?: boolean }; replayable: true } {
    return { args: { schemas: deepClone(this.schemas), selectCreated: this.args.selectCreated }, replayable: true };
  }

  /**
   * The synthesized resources for the frame are created asynchronously. After the resource tasks are completed, the runtime should recheck the parent-child relationship.
   * To attach child elements during the creation phase when sub-elements are not yet registered or the hierarchy is unstable.
   */
  private restoreDuplicatedFrameChildren (): void {
    const createdIdBySourceId = new Map<string, string>();

    this.schemas.forEach((schema, index) => {
      if (schema.id != null && schema.id !== '' && this.createdIds[index]) {
        createdIdBySourceId.set(schema.id, this.createdIds[index]);
      }
    });

    this.schemas.forEach((schema, index) => {
      if (schema.type !== ArtisItemType.FRAME) {
        return;
      }
      const frameId = this.createdIds[index];

      if (!frameId || !this.args.itemService.getArtisItem(frameId)) {
        return;
      }
      const sourceChildren = (schema.property as { children?: string[] }).children ?? [];
      const childIds = sourceChildren
        .map(childId => createdIdBySourceId.get(childId))
        .filter((childId): childId is string => childId !== undefined);
      const missingChildren = childIds.filter(childId => this.args.itemService.getArtisItem(childId)?.parentId !== frameId);

      if (missingChildren.length > 0) {
        this.args.itemService.moveItemsToFrame(missingChildren, frameId);
      }
    });
  }
}
