import { CommandResourceStage } from '../../types';
import { CommandFailureSlot, captureItemFailures, trackCommandCompletion } from '../../failure';
import type { Command, CommandFailureInfo } from '../../types';
import type { ItemService } from '../../../service';
import type { GeneratorItemSchema } from '../../../types';
import type { GeneratorMediaOverrides } from '../../../service/item/types';
import { ArtisItemType } from '../../../item';

/** The public parameter of `item.setGeneratorResource`. */
export type ItemSetGeneratorResourceCommandInput = {
  /** The ID of the target element. */
  itemId: string;
  /** Resource address. */
  resourceUrl: string;
  /** Configuration for resource coverage. */
  mediaOverrides?: GeneratorMediaOverrides;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ItemSetGeneratorResourceCommandArgs = ItemSetGeneratorResourceCommandInput & {
  itemService: ItemService;
}

/**
 * Undoable command converting generator resources into corresponding media items.
 */
export class ItemSetGeneratorResourceCommand implements Command {
  readonly id: string;
  readonly commandId = 'item.setGeneratorResource';
  readonly isHistorical = true;
  readonly params: Record<string, unknown>;
  completion: Promise<void> = Promise.resolve();

  private itemId: string;
  private resourceUrl: string;
  private itemService: ItemService;
  private generatorSnapshot: GeneratorItemSchema | undefined;
  private mediaOverrides?: GeneratorMediaOverrides;
  /** Details of the last failed conversion or recovery attempt. */
  private readonly failureSlot = new CommandFailureSlot();

  /**
   * "Construct a generator resource for command settings."
   * @param args Include the target generator element ID, resource URL, and ItemService.
   * @internal
   */
  constructor (args: ItemSetGeneratorResourceCommandArgs) {
    this.id = `item.setGeneratorResource_${Date.now()}`;
    this.itemId = args.itemId;
    this.resourceUrl = args.resourceUrl;
    this.mediaOverrides = args.mediaOverrides;
    this.params = { itemId: args.itemId, resourceUrl: args.resourceUrl, mediaOverrides: args.mediaOverrides };
    this.itemService = args.itemService;
  }

  /** Create a snapshot of the generator schema and replace it with sprite/video elements. Ensure that the real ID is synchronized. */
  execute (): void {
    if (this.generatorSnapshot === undefined) {
      const schema = this.itemService.getItemSchema(this.itemId, true);

      if (schema?.type === ArtisItemType.GENERATOR) {
        this.generatorSnapshot = schema;
      }
    }
    this.executeConversion();
  }

  /** Undo: Remove the converted element and rebuild the original generator using the snapshot, synchronously re-capturing the true ID. */
  undo (): void {
    if (!this.generatorSnapshot) {
      return;
    }
    const recorder = this.failureSlot.reset();

    try {
      this.itemService.removeItem(this.itemId);
      const result = captureItemFailures(this.itemService, recorder,
        () => this.itemService.createItemCore(this.generatorSnapshot!), { stage: CommandResourceStage.LOAD });

      this.itemId = result.id;
      const property = this.generatorSnapshot.property as Record<string, unknown>;
      const replayUrl = typeof property.resourceUrl === 'string' ? property.resourceUrl : undefined;

      this.completion = trackCommandCompletion(result.resourcePromise ?? Promise.resolve(), recorder,
        { stage: CommandResourceStage.LOAD, itemId: result.id, resourceUrl: replayUrl });
    } catch (error) {
      // The synchronous rebuild fails after the `removeItem` method, with `this.itemId` pointing to the old media element that has been removed.
      // The failure should be attributed to the current generator's snapshot ID.
      recorder.record(error, {
        stage: CommandResourceStage.LOAD,
        itemId: this.generatorSnapshot.id ?? this.itemId,
      });
      throw error;
    }
  }

  /** Re-run: Apply resource conversion again and synchronize the real ID. */
  redo (): void {
    this.executeConversion();
  }

  /** Details of the primary failure during the last generator resource generation or recovery attempt. */
  get failure (): CommandFailureInfo | undefined {
    return this.failureSlot.failure;
  }

  /** Failed details from the last generator resource generation stage. */
  get failures (): readonly CommandFailureInfo[] {
    return this.failureSlot.failures;
  }

  /** The ID of the converted element, available for use after execution. */
  get currentItemId (): string | undefined {
    return this.itemId;
  }

  /** Convert the generator to an element and complete the conversion with the resource task of the converted element's completion. */
  private executeConversion (): void {
    const recorder = this.failureSlot.reset();

    try {
      const conversion = captureItemFailures(this.itemService, recorder, () => this.mediaOverrides === undefined
        ? this.itemService.setGeneratorResourceCoreConversion(this.itemId, this.resourceUrl)
        : this.itemService.setGeneratorResourceCoreConversion(this.itemId, this.resourceUrl, this.mediaOverrides), { stage: CommandResourceStage.REPLACE });

      if (conversion?.id !== undefined) {
        this.itemId = conversion.id;
      }
      this.completion = trackCommandCompletion(conversion?.resourcePromise ?? Promise.resolve(), recorder,
        { stage: CommandResourceStage.REPLACE, itemId: this.itemId, resourceUrl: this.resourceUrl });
    } catch (error) {
      recorder.record(error, {
        stage: CommandResourceStage.REPLACE,
        itemId: this.itemId,
        resourceUrl: this.resourceUrl,
      });
      throw error;
    }
  }

  /** Serialize the final resource parameters for replay purposes. */
  serializeReplay (): { args: { itemId: string; resourceUrl: string; mediaOverrides?: GeneratorMediaOverrides }; replayable: true } {
    return { args: { itemId: this.itemId, resourceUrl: this.resourceUrl, mediaOverrides: this.mediaOverrides }, replayable: true };
  }
}
