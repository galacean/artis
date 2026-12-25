import { CommandResourceStage } from '../../types';
import { CommandFailureSlot } from '../../failure';
import type { Command, CommandFailureInfo } from '../../types';
import type { ItemService } from '../../../service';
import type { BaseStore } from '../../../store';
import { ArtisItemType } from '../../../item';

/** The public parameters of `item.replaceSource`. */
export type ItemReplaceSourceCommandInput = {
  /** The ID of the target element. */
  itemId: string;
  /** New resource address. */
  newUrl: string;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ItemReplaceSourceCommandArgs = ItemReplaceSourceCommandInput & {
  itemService: ItemService;
  store: BaseStore;
}

/**
 * Silent command to replace online resources by type without writing history.
 */
export class ItemReplaceSourceCommand implements Command {
  readonly id: string;
  readonly commandId = 'item.replaceSource';
  readonly syncSource = 'store';
  readonly isHistorical = false;
  readonly params: Record<string, unknown>;
  completion: Promise<void> = Promise.resolve();

  private itemId: string;
  private newUrl: string;
  private oldUrl: string;
  private itemService: ItemService;
  private store: BaseStore;
  /** Details of the last source switch failure. */
  private readonly failureSlot = new CommandFailureSlot();

  /**
   * Initialize a silent source switch command and snapshot the current resource URL as a fallback anchor by element type.
   * @param args Target element, new resource URL, and Store/ItemService
   * @internal
   */
  constructor (args: ItemReplaceSourceCommandArgs) {
    this.id = `item.replaceSource_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.itemId = args.itemId;
    this.newUrl = args.newUrl;
    this.itemService = args.itemService;
    this.store = args.store;

    // Take the old resource URL by type for undo anchor: sprite→image, video→video, effects→effects.
    const item = this.store.items.find(i => i.id === this.itemId);
    const prop = item?.property as Record<string, unknown> | undefined;

    if (item) {
      switch (item.type) {
        case ArtisItemType.SPRITE:
          this.oldUrl = typeof prop?.image === 'string' ? prop.image : '';

          break;
        case ArtisItemType.VIDEO:
          this.oldUrl = typeof prop?.video === 'string' ? prop.video : '';

          break;
        case ArtisItemType.EFFECTS:
          this.oldUrl = typeof prop?.effects === 'string' ? prop.effects : '';

          break;
        default:
          this.oldUrl = '';
      }
    } else {
      this.oldUrl = '';
    }
    this.params = { itemId: this.itemId, newUrl: this.newUrl, oldUrl: this.oldUrl };
  }

  /** Replace with new resource (async, execute is equivalent to void, so fire-and-forget). */
  execute (): void {
    this.completion = this.replaceSource(this.newUrl);
  }

  /** Roll back to the old resource. */
  undo (): void {
    this.completion = this.replaceSource(this.oldUrl);
  }

  /** Reapply the new resource */
  redo (): void {
    this.completion = this.replaceSource(this.newUrl);
  }

  /** Detailed structure details of the last failed source migration; retain the original exception even on completion reject. */
  get failure (): CommandFailureInfo | undefined {
    return this.failureSlot.failure;
  }

  /** Unified Command Failure Details Export. */
  get failures (): readonly CommandFailureInfo[] {
    return this.failureSlot.failures;
  }

  /**
   * Wait for the underlying resource transaction to complete; resume the video or animation to the paused state upon success.
   * @param url The resource address to be applied or revoked during the replacement or cancellation.
   */
  private replaceSource (url: string): Promise<void> {
    const context = { stage: CommandResourceStage.REPLACE, itemId: this.itemId, resourceUrl: url };

    return this.failureSlot.run(this.itemService,
      () => this.itemService.replaceSourceSilent(this.itemId, url).then(replaced => {
        if (!replaced) {
          return;
        }
        const item = this.store.items.find(candidate => candidate.id === this.itemId);

        if (item?.type === ArtisItemType.VIDEO) {
          this.itemService.pauseVideoItem(this.itemId);
        } else if (item?.type === ArtisItemType.EFFECTS) {
          this.itemService.pauseEffectsItem(this.itemId);
        }
      }), context);
  }

  /** Mark the online source as non-replayable to avoid reprocessing workflows that rely on external resource timing. */
  serializeReplay (): { args: Record<string, unknown>; replayable: false } {
    return { args: { itemId: this.itemId, newUrl: this.newUrl }, replayable: false };
  }
}
