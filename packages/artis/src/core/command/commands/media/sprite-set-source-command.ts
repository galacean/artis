import { CommandResourceStage } from '../../types';
import { CommandFailureSlot } from '../../failure';
import type { Command, CommandFailureInfo } from '../../types';
import type { ItemService, SpriteSourceOptions } from '../../../service';
import type { BaseStore } from '../../../store';
import type { SpriteColorAdjustment, SpriteItemProperty } from '../../../types';

/** The public parameters of `sprite.setSource`. */
export type SpriteSetSourceCommandInput = {
  /** The ID of the target element. */
  itemId: string;
  /** New image resource address. */
  newImageUrl: string;
  /** Clear color adjustments. */
  clearColorAdjustment?: boolean;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type SpriteSetSourceCommandArgs = SpriteSetSourceCommandInput & {
  itemService: ItemService;
  store: BaseStore;
}

/**
 * Modify the command to revoke Sprite image resources.
 */
export class SpriteSetSourceCommand implements Command {
  readonly id: string;
  readonly commandId = 'sprite.setSource';
  readonly syncSource = 'store';
  completion: Promise<void> = Promise.resolve();
  readonly deferHistoryUntilCompletion = true;

  private itemId: string;
  private newImageUrl: string;
  private oldImageUrl: string;
  private itemService: ItemService;
  private store: BaseStore;
  private clearColorAdjustment: boolean;
  private oldColorAdjustment: SpriteColorAdjustment;
  /** Details of the last source switch failure. */
  private readonly failureSlot = new CommandFailureSlot();

  /**
   * Construct a command to modify the texture, and snapshot the old texture URL from the store.
   * @param args The command parameters (including the ID, new texture URL, ItemService, and Store).
   * @internal
   */
  constructor (args: SpriteSetSourceCommandArgs) {
    this.id = `sprite.setSource_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.itemId = args.itemId;
    this.newImageUrl = args.newImageUrl;
    this.itemService = args.itemService;
    this.store = args.store;
    this.clearColorAdjustment = args.clearColorAdjustment ?? false;

    // Set the old texture URL for the snapshot.
    const item = this.store.items.find(i => i.id === this.itemId);
    const itemProperty = item?.property as SpriteItemProperty | undefined;

    this.oldImageUrl = itemProperty?.image ?? '';
    this.oldColorAdjustment = { ...(itemProperty?.colorAdjustment ?? { hue: 0, saturation: 0, brightness: 0, contrast: 0 }) };
  }

  /** Replace the element's texture with a new URL. */
  execute (): void {
    this.completion = this.replaceSource(this.newImageUrl, {
      clearColorAdjustment: this.clearColorAdjustment,
      colorAdjustment: this.oldColorAdjustment,
    });
  }

  /** Restore old textures */
  undo (): void {
    this.completion = this.replaceSource(this.oldImageUrl, { colorAdjustment: this.oldColorAdjustment });
  }

  /** Reapply the new texture */
  redo (): void {
    this.execute();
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
   * Replace the image source using the resource transaction; call updateSpriteImage() when the service does not provide replaceSpriteSource().
   * @param url The URL of the image to be applied.
   * @param options Clear the option when switching sources or applying a tint snapshot.
   */
  private replaceSource (url: string, options: SpriteSourceOptions): Promise<void> {
    const context = { stage: CommandResourceStage.REPLACE, itemId: this.itemId, resourceUrl: url };

    return this.failureSlot.run(this.itemService, () =>
      this.itemService.replaceSpriteSource !== undefined
        ? this.itemService.replaceSpriteSource(this.itemId, url, options)
        : this.itemService.updateSpriteImage(this.itemId, url), context);
  }
}
