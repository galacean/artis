import type { ItemService } from '../../../service';
import type { Command } from '../../types';

/** The public parameter of `item.setVisibility`. */
export type ItemSetVisibilityCommandInput = {
  /** List of element IDs with visibility to be modified. */
  itemIds: string[];
  /** Set the visibility state. */
  visible: boolean;
}
/** A snapshot of the visible state of each element before the command is executed. */
type VisibilitySnapshot = Record<string, boolean>

/** @internal */
export type ItemSetVisibilityCommandArgs = ItemSetVisibilityCommandInput & {
  /** ItemService - Domain service. */
  itemService: ItemService;
}

/**
 * Set the visibility of multiple elements, restoring the original visibility of each element when visibility is revoked.
 */
export class ItemSetVisibilityCommand implements Command {
  readonly id = `item.setVisibility_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  readonly commandId = 'item.setVisibility';
  readonly syncSource = 'store';
  readonly isHistorical: boolean;
  readonly params: Record<string, unknown>;
  private readonly oldValues: VisibilitySnapshot;

  /** Create a visibility command to save the old value for each element independently.
   * @param args The command-line arguments and the ItemService dependency.
   * @internal
   */
  constructor (private readonly args: ItemSetVisibilityCommandArgs) {
    if (args.itemIds.length === 0) {
      throw new Error('[Artis] item.setVisibility 至少需要一个 itemId');
    }
    this.oldValues = Object.fromEntries(args.itemIds.map(id => {
      const item = args.itemService.getArtisItem(id);

      if (!item || !args.itemService.findPlayerItemById(id)) {
        throw new Error(`[Artis] 找不到元素: ${id}`);
      }

      return [id, item.visible];
    }));
    this.isHistorical = Object.values(this.oldValues).some(value => value !== args.visible);
    this.params = { itemIds: [...args.itemIds], visible: args.visible };
  }

  /** Set the application target visibility. */
  execute (): void {
    this.apply(Object.fromEntries(this.args.itemIds.map(id => [id, this.args.visible])));
  }
  /** Restore the visibility state of each element before execution. */
  undo (): void {
    this.apply(this.oldValues);
  }
  /** Re-enable the target visibility status again. */
  redo (): void {
    this.execute();
  }

  /** Get the ID of the element involved in the command. */
  get affectedItemIds (): string[] {
    return [...this.args.itemIds];
  }

  /** Serializing replayable parameters. */
  serializeReplay (): { args: ItemSetVisibilityCommandInput; replayable: true } {
    return { args: { itemIds: [...this.args.itemIds], visible: this.args.visible }, replayable: true };
  }

  /** Write to Artis Item, Player, and mutation records simultaneously.
   * @param snapshot The visibility state of each element to be applied.
   */
  private apply (snapshot: VisibilitySnapshot): void {
    for (const [id, visible] of Object.entries(snapshot)) {
      const item = this.args.itemService.getArtisItem(id);
      const player = this.args.itemService.findPlayerItemById(id);

      if (!item || !player) {
        throw new Error(`[Artis] 找不到元素: ${id}`);
      }
      if (item.visible !== visible) {
        this.args.itemService.setItemVisibility(id, visible);
      }
    }
  }
}
