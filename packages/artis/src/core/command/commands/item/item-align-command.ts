import type { Box2 } from '../../../../shared';
import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { AlignType } from '../../../predict';
import { computeAlignedPositions } from '../../../predict/align-predict';

/** The public parameter of `item.align`. */
export type ItemAlignCommandInput = {
  /** Align the type. */
  alignType: AlignType;
  /** List of target element IDs. */
  itemIds: string[];
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ItemAlignCommandArgs = ItemAlignCommandInput & {
  itemService: ItemService;
}

/**
 * Align multiple elements using an undoable command that aligns them by the overall bounding box.
 */
export class ItemAlignCommand implements Command {
  readonly id: string;
  readonly commandId = 'item.align';

  private alignType: AlignType;
  private itemIds: string[];
  private itemService: ItemService;
  /** The old center position of the snapshot when the first execution occurs: itemId → [x, y] */
  private oldPositions: Map<string, [number, number]> | undefined;
  /** The new center position calculated: itemId → [x, y] */
  private newPositions: Map<string, [number, number]> | undefined;

  /**
   * Initialize the alignment command, saving the alignment type and target element list.
   * @param args Align type, element ID list, and dependent service.
   * @internal
   */
  constructor (args: ItemAlignCommandArgs) {
    this.id = `item.align_${Date.now()}`;
    this.alignType = args.alignType;
    this.itemIds = args.itemIds;
    this.itemService = args.itemService;
  }

  /** When the element count is less than 2, skip; otherwise, snapshot the old position and apply the new position according to the alignment type. */
  execute (): void {
    if (this.itemIds.length < 2) {
      return;
    }

    if (!this.newPositions) {
      this.oldPositions = this.snapshotCurrentPositions();
      this.newPositions = computeAlignedPositions(
        this.collectItemBoxes().map(({ itemId, box }) => ({ id: itemId, box })),
        this.alignType,
      );
    }

    this.applyPositions(this.newPositions);
  }

  /** Restore the entire state to its original position by applying the old snapshot. */
  undo (): void {
    if (this.oldPositions) {
      this.applyPositions(this.oldPositions);
    }
  }

  /** Realign after repositioning. */
  redo (): void {
    if (this.newPositions) {
      this.applyPositions(this.newPositions);
    }
  }

  /**
   * Collect snapshots of the current center positions of all elements.
   * @returns Element ID to current center position [x, y] mapping; missing elements are skipped.
   */
  private snapshotCurrentPositions (): Map<string, [number, number]> {
    const positions = new Map<string, [number, number]>();

    for (const itemId of this.itemIds) {
      const artisItem = this.itemService.getArtisItem(itemId);

      if (artisItem) {
        positions.set(itemId, [...artisItem.property.position] as [number, number]);
      }
    }

    return positions;
  }

  /** Collect the elements of all non-empty pixels bounding boxes. */
  private collectItemBoxes (): { itemId: string; box: Box2 }[] {
    const itemBoxes: { itemId: string; box: Box2 }[] = [];

    for (const itemId of this.itemIds) {
      const box = this.itemService.getPixelBox(itemId);

      if (!box.isEmpty()) {
        itemBoxes.push({ itemId, box });
      }
    }

    return itemBoxes;
  }

  /**
   * Apply item center positions in a batch.
   * @param positions Element ID to position mapping
   */
  private applyPositions (positions: Map<string, [number, number]>): void {
    for (const [itemId, position] of positions) {
      this.itemService.updateItemTransform(itemId, { position });
    }
  }
}
