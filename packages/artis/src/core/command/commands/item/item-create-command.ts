import { CommandResourceStage } from '../../types';
import { generateGUID } from '../../../../shared';
import { createFailureRecorder, captureItemFailures, SKIP_FAILURE_REPORT, trackCommandCompletion, trackCommandWrites } from '../../failure';
import type { Command, CommandFailureInfo, CommandFailureRecorder } from '../../types';
import type { ItemService } from '../../../service';
import type { ItemSchema } from '../../../types';
import { ArtisItemType, geometryPatch } from '../../../item';
import { deepClone } from '../../../../utils/common-utils';

/** Public parameters of `item.create`. */
export type ItemCreateCommandInput = {
  /** The created element schema, supporting either a single element or batch creation. */
  schemas: ItemSchema | ItemSchema[];
}

/**
 * @internal
 * Construct data and services required for creating the command to construct the element.
 */
export type ItemCreateCommandArgs = ItemCreateCommandInput & {
  /** The service for drawing elements on the target canvas. */
  itemService: ItemService;
}

/** Create entries for exposed resources that failed to expose; preserve the existing `id/error` structure. */
type ItemCreateResourceFailure = {
  /** The ID of the failed element. */
  id: string;
  /** The error occurred while loading the current record. */
  error: Error;
}

/**
 * Create commandable elements in the order of dependencies, either individually or in batches.
 */
export class ItemCreateCommand implements Command {
  readonly id: string;
  readonly commandId = 'item.create';
  isHistorical = true;
  completion: Promise<void> = Promise.resolve();

  private _schemas: ItemSchema[];
  private itemService: ItemService;
  private _createdIds: string[];
  /** The creation order of child elements, prioritizing them. */
  private _buildOrder: number[];
  /** Asynchronous resource tasks collected by execute/redo, allowing synchronous command callers to choose whether to await readiness. */
  private _resourcePromises: Promise<void>[] = [];
  /** The current attempt to create collected resources has failed; other tasks may still attempt to add the failed resources. */
  private _failureDetails: CommandFailureInfo[] = [];

  /**
   * Initialize the command, normalize schemas into an array, pre-generate seed IDs, check uniqueness, and calculate the execution order of the topology.
   * @param args Single/Multiple schemas and their associated services.
   * @internal
   */
  constructor (args: ItemCreateCommandArgs) {
    this.id = `item.create_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const rawSchemas = deepClone(Array.isArray(args.schemas) ? args.schemas : [args.schemas]);
    const schemaIds = new Set<string>();

    // Create a schema ID that is validated before the side-effect occurs.
    this._schemas = rawSchemas.map(rawSchema => {
      const schema = deepClone(rawSchema);
      const id = schema.id ?? generateGUID();

      if (schemaIds.has(id)) {
        throw new Error(`[Artis] item.create 批量参数包含重复 ID: ${id}`);
      }
      schemaIds.add(id);
      args.itemService.assertElementIdUnique(id);

      return { ...schema, id };
    });
    this._createdIds = [];
    this._buildOrder = computeBuildOrder(this._schemas);
    this.itemService = args.itemService;
    this.isHistorical = this._schemas.length > 0;
  }

  /** Create all elements in topological order, filling _createdIds in order of input; synchronize collection of resourcePromise for facade await. */
  execute (): void {
    this.createAll();
  }

  /** Delete all created items in reverse order using the latest captured real IDs; undo does not consume in-flight resource tasks or failure lists. */
  undo (): void {
    for (let index = this._createdIds.length - 1; index >= 0; index--) {
      this.itemService.removeItem(this._createdIds[index]);
    }
    this.completion = Promise.resolve();
  }

  /** Recreate all elements, synchronize the real ID (instanceId of SceneArtis may change, thus need to re-capture the undo chain); re-capture resourcePromise. */
  redo (): void {
    this.createAll();
  }

  /**
   * Update the dragged element to the same one and save the final schema in this Command for undo/redo purposes.
   * Support real-time creation with Gizmo Text, Shape, and Pen. Element IDs remain unchanged throughout the interaction.
   * @param schema Complete schema corresponding to the current drag geometry
   */
  updateInteractive (schema: ItemSchema): void {
    if (this._schemas.length !== 1 || this._createdIds.length !== 1) {
      throw new Error('[Artis] item.create 实时更新仅支持已执行的单元素创建命令');
    }

    const currentSchema = this._schemas[0];

    if (schema.id !== undefined && schema.id !== currentSchema.id) {
      throw new Error('[Artis] item.create 实时更新不允许更换元素 ID');
    }

    const nextSchema = {
      ...deepClone(schema),
      id: currentSchema.id,
    } as ItemSchema;

    this._schemas = [nextSchema];
    this._buildOrder = [0];

    const createdId = this._createdIds[0];

    switch (nextSchema.type) {
      case ArtisItemType.SHAPE:
      case ArtisItemType.PEN:
        this.itemService.updateItemTransform(createdId, {
          position: nextSchema.property.position,
          width: nextSchema.property.width,
          height: nextSchema.property.height,
          ...geometryPatch(nextSchema.property),
        });

        break;
      case ArtisItemType.RICH_TEXT:
        this.itemService.updateItemTransform(createdId, {
          position: nextSchema.property.position,
          width: nextSchema.property.width,
        });

        break;
      case ArtisItemType.TEXT:
        this.itemService.updateTextItemBox(
          createdId,
          [...nextSchema.property.position],
          nextSchema.property.width,
        );

        break;
      default:
        throw new Error(`[Artis] item.create 不支持实时更新 ${nextSchema.type} 元素`);
    }
  }

  /** Interactively update the schema, read from the history buffer, ensuring that error reproducibility records use the final schema rather than the initial frame size. */
  serializeReplay (): { args: { schemas: ItemSchema[] }; replayable: true } {
    return {
      args: { schemas: deepClone(this._schemas) },
      replayable: true,
    };
  }

  /** Retrieve the snapshot of the serialized Schema. */
  get schemas (): ItemSchema[] {
    return deepClone(this._schemas);
  }

  /** Retrieve the ID of all newly created elements (the ID captured by the last `execute` or `redo` operation, corresponding to each schema in the input `schemas`). */
  get createdIds (): string[] {
    return [...this._createdIds];
  }

  /** Retrieve the execution order of the topology (input by index array, first children then parents) - for testing/debugging observation */
  get buildOrder (): number[] {
    return [...this._buildOrder];
  }

  /** Get asynchronous resource tasks for this creation so the upper-level facade can await resource readiness. */
  get resourcePromises (): Promise<void>[] {
    return [...this._resourcePromises];
  }

  /**
   * Retrieve the list of resources that failed to load (elements have been created but the resources failed, such as 403).
   * The completion of the task is successful and allows reading the entire content; otherwise, other resources may not have finished.
   * When dealing with ordinary media failures, the resolve semantics should be maintained. Similarly, when building frame-included scenarios, the rejection semantics should be followed.
   */
  get resourceFailures (): ItemCreateResourceFailure[] {
    return this._failureDetails.flatMap(detail => detail.itemId === undefined
      ? []
      : [{ id: detail.itemId, error: detail.error }]);
  }

  /** The main details of the last failed resource creation attempt; for batch creation, it equals failures[0]. */
  get failure (): CommandFailureInfo | undefined {
    return this._failureDetails[0];
  }

  /** Unified Command Failure Details Export; Retain all failed entries from batch creation. */
  get failures (): readonly CommandFailureInfo[] {
    return [...this._failureDetails];
  }

  /**
   * Track task rejection in conjunction with the failure sink of the resource service using the current recorder.
   * The failed notifications not reported yet are handled by `artis.error`, which is reserved for explicit waiting parties.
   * @param id Item ID
   * @param promise The resource loading task returned by createItemCore is created.
   * @param recorder Failure recorder shared by this creation attempt
   */
  private trackResourcePromise (id: string, promise: Promise<void>, recorder: CommandFailureRecorder): void {
    const trackedPromise = trackCommandCompletion(promise, recorder, { itemId: id, stage: CommandResourceStage.LOAD }, error => {
      if (recorder.failures !== this._failureDetails) {
        // The command no longer reports late or failed tasks from the previous command (to avoid duplication), and does not mark them as reported.
        // Let the CommandService observe the channel to preserve the rights of the command side to `artis.error`.
        return SKIP_FAILURE_REPORT;
      }

      return this.itemService.emitError?.(error, 'resource-load', { commandId: this.commandId });
    });

    this._resourcePromises.push(trackedPromise);
  }

  /** Based on the resources collected from the last `execute/redo` operation, this signal is used to synchronize the completion of all resource tasks. @param recorder The shared failure recorder for the current round. */
  private refreshCompletion (recorder: CommandFailureRecorder): void {
    const completion = Promise.all(this._resourcePromises).then(() => undefined);

    this.completion = trackCommandCompletion(trackCommandWrites(completion, this._resourcePromises), recorder, { stage: CommandResourceStage.LOAD });
  }

  /**
   * Create the entire batch in topological order; remove elements created in the current batch from the end upon any synchronous creation failure.
   */
  private createAll (): void {
    const createdIds = new Array<string>(this._schemas.length);
    const createdInOrder: string[] = [];
    const recorder = createFailureRecorder();

    this._createdIds = [];
    this._resourcePromises = [];
    this._failureDetails = recorder.failures;

    try {
      for (const origIdx of this._buildOrder) {
        // Pass an independent copy to service each time so implementation-level normalization cannot mutate command snapshots.
        const result = captureItemFailures(this.itemService, recorder,
          () => this.itemService.createItemCore(deepClone(this._schemas[origIdx])), { stage: CommandResourceStage.LOAD });

        createdIds[origIdx] = result.id;
        createdInOrder.push(result.id);
        if (result.resourcePromise) {
          this.trackResourcePromise(result.id, result.resourcePromise, recorder);
        }
      }
      this._createdIds = createdIds;
      this.refreshCompletion(recorder);
    } catch (error) {
      const rollbackErrors: unknown[] = [];

      for (let index = createdInOrder.length - 1; index >= 0; index--) {
        try {
          this.itemService.removeItem(createdInOrder[index]);
        } catch (rollbackError) {
          rollbackErrors.push(rollbackError);
        }
      }
      this._createdIds = [];
      this._resourcePromises = [];
      this._failureDetails = [];
      this.completion = Promise.resolve();
      if (rollbackErrors.length > 0) {
        throw new AggregateError([error, ...rollbackErrors], '[Artis] item.create 批量创建失败且回滚不完整', { cause: error });
      }
      throw error;
    }
  }
}

/**
 * @internal
 * The stable creation order of child elements before the container.
 * @param schemas The Schema to be created
 * @returns Input indices in creation order
 */
export function computeBuildOrder (schemas: ItemSchema[]): number[] {
  const n = schemas.length;

  if (n <= 1) {
    return schemas.map((_, i) => i);
  }

  // Map item IDs in this batch to input indices.
  const idToIndex = new Map<string, number>();

  for (let i = 0; i < n; i++) {
    const s = schemas[i];

    if (s.id != null && s.id !== '') {
      // The ID is already rejected in the constructor stage.
      idToIndex.set(s.id, i);
    }
  }

  // The dependency edges point to the container from the child elements.
  const dependents = Array.from({ length: n }, () => [] as number[]);
  const inDegree = new Array<number>(n).fill(0);

  for (let pi = 0; pi < n; pi++) {
    const schema = schemas[pi];
    const isContainer = schema.type === ArtisItemType.GROUP || schema.type === ArtisItemType.FRAME;

    if (!isContainer) {
      continue;
    }
    const children = (schema.property as { children?: string[] }).children ?? [];

    for (const cid of children) {
      const ci = idToIndex.get(cid);

      if (ci === undefined || ci === pi) {
        // Ignore batch-out references and self-references.
        continue;
      }
      dependents[ci].push(pi);
      inDegree[pi] += 1;
    }
  }

  // The same dependency layer maintains the original input order.
  const queue: number[] = [];

  for (let i = 0; i < n; i++) {
    if (inDegree[i] === 0) {
      queue.push(i);
    }
  }

  const order: number[] = [];

  while (queue.length > 0) {
    const cur = queue.shift()!;

    order.push(cur);
    for (const dep of dependents[cur]) {
      inDegree[dep] -= 1;
      if (inDegree[dep] === 0) {
        insertSorted(queue, dep);
      }
    }
  }

  if (order.length !== n) {
    throw new Error('[Artis] item.create 批量创建存在父子循环依赖，无法确定创建顺序');
  }

  return order;
}

/**
 * Insert the index into the sorted queue while maintaining the stability of the topological sorting with respect to the input order.
 * @param arr Sort the pending queue in ascending order of input index.
 * @param v The index of the input for new entries in the queue.
 */
function insertSorted (arr: number[], v: number): void {
  let lo = 0;
  let hi = arr.length;

  while (lo < hi) {
    const mid = (lo + hi) >> 1;

    if (arr[mid] < v) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  arr.splice(lo, 0, v);
}
