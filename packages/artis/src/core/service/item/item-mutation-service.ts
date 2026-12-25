import { deepClone, isEqual } from '../../../utils/common-utils';
import type { CommandMutation, CommandMutationSink } from '../../command/types';
import type { ArtisItem } from '../../item';
import type { ItemMutationServiceHost, ItemMutationSnapshot } from './types';
/** Capture element snapshots and write changes to corresponding synchronous or asynchronous transactions. @internal */
export class ItemMutationService {
  /** Export the mutation records of the current synchronous Command transaction. */
  private recordMutationSink?: CommandMutationSink;
  /** Capture the current Command session export for asynchronous write path before completion. */
  private captureMutationSinkProvider?: () => CommandMutationSink | undefined;
  private schemaSink?: CommandMutationSink;

  /** Restore the original session only within the synchronous stack starting each Schema write; asynchronous services capture this channel themselves. */
  withSchemaSink<T> (sink: CommandMutationSink | undefined, action: () => T): T {
    const previous = this.schemaSink;

    this.schemaSink = sink;
    try {
      return action();
    } finally {
      this.schemaSink = previous;
    }
  }

  /** Inject the required models and runtime capabilities.
   * @param host Host port
   */
  constructor (private readonly host: ItemMutationServiceHost) {}
  /**
   * Inject mutation records from Command transaction and capture async exports.
   * @param binding Mutation record and asynchronous reporting channel; omission removes the injection
   * @internal
   */
  setMutationRecorder (binding?: {
    record: CommandMutationSink;
    capture: () => CommandMutationSink | undefined;
  }): void {
    this.recordMutationSink = binding?.record;
    this.captureMutationSinkProvider = binding?.capture;
  }

  /**
   * @internal
   * Record the actual submitted mutations.
   * Only for transaction bridging between ItemService and CommandService.
   * @param mutation Committed change
   * @param sink Explicit command session export
   */
  recordMutation (mutation: CommandMutation, sink?: CommandMutationSink): void {
    (sink ?? this.captureMutationSink() ?? this.recordMutationSink)?.(mutation);
  }

  /**
   * @internal
   * Capture the explicit mutation export from the current Command session.
   * Only for built-in asynchronous write paths.
   */
  captureMutationSink (): CommandMutationSink | undefined {
    return this.captureMutationSinkProvider?.() ?? this.schemaSink;
  }

  /**
   * Record attribute changes that have actually been submitted.
   * @param itemId Element ID
   * @param propertyKeys Changed attribute key
   * @param sink Explicit command session export
   */
  recordItemPropertyMutation (
    itemId: string,
    propertyKeys: string[],
    sink?: CommandMutationSink,
  ): void {
    this.recordMutation({ type: 'item.property', itemId, propertyKeys }, sink);
  }

  /**
   * Create JSON-safe properties, parents, and snapshots for the specified element.
   * @param itemIds Optional element ID set
   */
  snapshotItemMutations (itemIds?: readonly string[]): Map<string, ItemMutationSnapshot> {
    const filter = itemIds ? new Set(itemIds) : undefined;

    return new Map(this.host.store.items.flatMap(item => {
      if (filter && !filter.has(item.id)) {
        return [];
      }

      return [[item.id, {
        property: deepClone(item.property) as unknown as Record<string, unknown>,
        parentId: item.parentId,
        extension: this.getItemExtensionSnapshot(item),
      }] as const];
    }));
  }

  /**
   * Compare snapshots with the current Store, recording only the top-level attributes that have changed.
   * @param snapshots Write a snapshot before proceeding.
   * @param sink Explicit command session export
   */
  recordItemMutationDiff (
    snapshots: Map<string, ItemMutationSnapshot>,
    sink?: CommandMutationSink,
  ): void {
    for (const [itemId, snapshot] of snapshots) {
      const item = this.host.store.items.find(candidate => candidate.id === itemId);

      if (!item) {
        continue;
      }
      const property = item.property as unknown as Record<string, unknown>;
      const propertyKeys = [...new Set([
        ...Object.keys(snapshot.property),
        ...Object.keys(property),
      ])].filter(key => !isEqual(snapshot.property[key], property[key]));

      if (snapshot.parentId !== item.parentId) {
        propertyKeys.push('parentId');
      }
      if (!isEqual(snapshot.extension, this.getItemExtensionSnapshot(item))) {
        propertyKeys.push('extension');
      }
      this.recordItemPropertyMutation(itemId, propertyKeys, sink);
    }
  }

  /**
   * Read the extended snapshot; compatible with input from external adapter layer and ArtisItem structure.
   * @param item Data element
   */
  getItemExtensionSnapshot (item: ArtisItem): Record<string, unknown> {
    const candidate = item;

    return typeof candidate.getAllExtension === 'function'
      ? deepClone(candidate.getAllExtension())
      : {};
  }
}
