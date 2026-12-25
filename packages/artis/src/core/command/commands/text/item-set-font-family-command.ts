import { CommandResourceStage } from '../../types';
import { CommandFailureSlot } from '../../failure';
import type { Command, CommandFailureInfo } from '../../types';
import type { ItemService } from '../../../service';
import { ArtisItemType } from '../../../item';

/** The public parameter for `item.setFontFamily`. */
export type ItemSetFontFamilyCommandInput = {
  /** The ID of the target element. */
  itemId: string;
  /** Font name. */
  fontFamily: string;
  /** Font resource address. */
  fontUrl?: string;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ItemSetFontFamilyCommandArgs = ItemSetFontFamilyCommandInput & {
  itemService: ItemService;
}

/**
 * Modify the font information of text elements with an undoable command.
 */
export class ItemSetFontFamilyCommand implements Command {
  readonly id: string;
  readonly commandId = 'item.setFontFamily';
  completion: Promise<void> = Promise.resolve();

  private itemId: string;
  private fontFamily: string;
  private fontUrl: string | undefined;
  private itemService: ItemService;
  private oldFontFamily: string | undefined;
  private oldFontUrl: string | undefined;
  private captured = false;
  /** Details of the last time a font application failed. */
  private readonly failureSlot = new CommandFailureSlot();

  /**
   * Construct a command to modify the font.
   * @param args Include the target text element ID, new fontFamily, optional fontUrl, and ItemService.
   * @internal
   */
  constructor (args: ItemSetFontFamilyCommandArgs) {
    this.id = `item.setFontFamily_${Date.now()}`;
    this.itemId = args.itemId;
    this.fontFamily = args.fontFamily;
    this.fontUrl = args.fontUrl;
    this.itemService = args.itemService;
  }

  /** Apply a new font and take a snapshot of the old value. */
  execute (): void {
    const item = this.itemService.getArtisItem(this.itemId);

    if (item?.type !== ArtisItemType.TEXT && item?.type !== ArtisItemType.RICH_TEXT) {
      return;
    }
    if (!this.captured) {
      const property = item.property;

      this.oldFontFamily = property.fontFamily;
      this.oldFontUrl = property.fontUrl;
      this.captured = true;
    }
    this.completion = this.apply(this.fontFamily, this.fontUrl);
  }

  /** Undo: restore the old fontFamily / fontUrl from the snapshot. */
  undo (): void {
    this.completion = this.apply(this.oldFontFamily, this.oldFontUrl);
  }

  /** Re-do: Apply the new `fontFamily` / `fontUrl` again. */
  redo (): void {
    this.completion = this.apply(this.fontFamily, this.fontUrl);
  }

  /** The detailed information about the last time font resources failed to apply; the completion still maintains the original reject semantics. */
  get failure (): CommandFailureInfo | undefined {
    return this.failureSlot.failure;
  }

  /** Details of the failure during the last font resource application phase. */
  get failures (): readonly CommandFailureInfo[] {
    return this.failureSlot.failures;
  }

  /**
   * Apply the specified font to the target item and write fontUrl.
   * @param fontFamily Set the new `fontFamily` to `undefined` and skip the synchronous operation if `undefined`.
   * @param fontUrl Set the new fontUrl.
   */
  private apply (fontFamily: string | undefined, fontUrl: string | undefined): Promise<void> {
    const context = { stage: CommandResourceStage.REPLACE, itemId: this.itemId, resourceUrl: fontUrl };

    return this.failureSlot.run(this.itemService, () => {
      const item = this.itemService.getArtisItem(this.itemId);

      if (item?.type === ArtisItemType.RICH_TEXT && fontFamily !== undefined) {
        return this.itemService.updateRichTextContent(this.itemId, { fontFamily, fontUrl });
      }

      return item?.type === ArtisItemType.TEXT && fontFamily !== undefined
        ? this.itemService.updateTextContent(this.itemId, { fontFamily, fontUrl })
        : Promise.resolve();
    }, context);
  }
}
