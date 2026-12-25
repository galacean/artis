import { CommandFailureSlot, captureItemFailures, getReportedFailure, trackCommandCompletion } from '../../failure';
import type { Command, CommandFailureInfo } from '../../types';
import type { ItemService } from '../../../service';
import type { ItemSchema } from '../../../types';
import { ArtisItemType, STROKE_KEYS } from '../../../item';

/** The public parameter of `item.updatePropertyBySchema`. */
export type ItemUpdatePropertyBySchemaCommandInput = {
  /** Element Schema. */
  schema: ItemSchema | ItemSchema[];
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ItemUpdatePropertyBySchemaCommandArgs = ItemUpdatePropertyBySchemaCommandInput & {
  itemService: ItemService;
}

/**
 * The command to batch update element properties of an ItemSchema is reversible.
 */
export class ItemUpdatePropertyBySchemaCommand implements Command {
  readonly id: string;
  readonly commandId = 'item.updatePropertyBySchema';
  readonly syncSource = 'store';
  completion: Promise<void> = Promise.resolve();
  readonly deferHistoryUntilCompletion = true;

  private schemas: ItemSchema[];
  private itemService: ItemService;
  private oldSchemas: ItemSchema[] | undefined;
  /** Details of the last time a Schema attribute failed to apply. */
  private readonly failureSlot = new CommandFailureSlot();

  /**
   * Construct a Command for updating properties according to a Schema.
   * @param args Include a single or multiple ItemSchema with ItemService
   * @internal
   */
  constructor (args: ItemUpdatePropertyBySchemaCommandArgs) {
    this.id = `item.updatePropertyBySchema_${Date.now()}`;
    this.schemas = Array.isArray(args.schema) ? args.schema : [args.schema];
    this.itemService = args.itemService;
  }

  /** Take a snapshot of the current Schema of affected elements and apply new attributes. */
  execute (): void {
    this.oldSchemas ??= this.snapshotCurrent();
    this.completion = this.applySchemas(this.schemas);
  }

  /** Revert: Restore attribute values using the old Schema from a snapshot. */
  undo (): void {
    if (!this.oldSchemas) {
      return;
    }
    this.completion = this.applySchemas(this.oldSchemas);
  }

  /** Re-run: Apply the new Schema again */
  redo (): void {
    this.completion = this.applySchemas(this.schemas);
  }

  /** The latest failure detail for the Schema attribute application; the resolve/reject semantics of the `completion` property remain unchanged. */
  get failure (): CommandFailureInfo | undefined {
    return this.failureSlot.failure;
  }

  /** Failed details from the last Schema attribute application stage. */
  get failures (): readonly CommandFailureInfo[] {
    return this.failureSlot.failures;
  }

  /**
   * Start attribute application in a synchronous Command contract and aggregate async failure notifications into an error event.
   * @param schemas Apply the target schema snapshot.
   */
  private applySchemas (schemas: ItemSchema[]): Promise<void> {
    const recorder = this.failureSlot.reset();
    const completion = captureItemFailures(this.itemService, recorder,
      () => this.itemService.changeItemPropertyBySchema(schemas)).then(() => undefined).catch((error: unknown) => {
      const context = schemas.length === 1 ? { itemId: schemas[0].id } : {};
      const reported = getReportedFailure(recorder, error)
        ?? this.itemService.emitError?.(error, 'command-execute', { commandId: this.commandId });

      recorder.record(error, context, reported);
    });

    return trackCommandCompletion(completion, recorder);
  }

  /**
   * Snapshot current Schemas for all items that this operation will modify, retaining only existing items.
   * @returns List of current Schema for affected elements.
   */
  private snapshotCurrent (): ItemSchema[] {
    const snapshots: ItemSchema[] = [];

    for (const schema of this.schemas) {
      if (schema.id == null || schema.id === '') {
        continue;
      }
      const current = this.itemService.getItemSchema(schema.id, true);

      if (current) {
        if (current.type === ArtisItemType.RICH_TEXT && schema.type === ArtisItemType.RICH_TEXT) {
          // When patching the schema, fields that are omitted are preserved with their current values. When reverting the addition of styles, they must be explicitly set to `undefined`.
          current.property = {
            ...Object.fromEntries(Object.keys(schema.property).map(key => [key, undefined])),
            ...current.property,
          };
        }
        if (current.type === ArtisItemType.SHAPE || current.type === ArtisItemType.PEN) {
          for (const key of STROKE_KEYS) {
            if (Object.hasOwn(schema.property, key) && !Object.hasOwn(current.property, key)) {
              current.property[key] = undefined;
            }
          }
        }
        if (current.type === ArtisItemType.SPRITE && Object.hasOwn(schema.property, 'frameAnimation')) {
          current.property.frameAnimation ??= null;
        }
        snapshots.push(current);
      }
    }

    return snapshots;
  }
}
