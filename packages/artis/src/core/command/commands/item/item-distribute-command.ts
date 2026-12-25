import { Vector2 } from '../../../../shared';
import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { DistributeType } from '../../../predict';
import { computeDistributedPositions } from '../../../predict/distribute-predict';

/** Public parameters for `item.distribute`. */
export type ItemDistributeCommandInput = {
  /** Distribution type. */
  distributeType: DistributeType;
  /** List of target element IDs. */
  itemIds: string[];
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ItemDistributeCommandArgs = ItemDistributeCommandInput & {
  itemService: ItemService;
}

/**
 * Create a command to distribute multiple elements evenly and allow for revocation.
 */
export class ItemDistributeCommand implements Command {
  readonly id: string;
  readonly commandId = 'item.distribute';

  private distributeType: DistributeType;
  private itemIds: string[];
  private itemService: ItemService;
  /** The old center position of the snapshot when the first execution occurs: itemId → [x, y] */
  private oldPositions: Map<string, [number, number]> | undefined;
  /** The new center position calculated: itemId → [x, y] */
  private newPositions: Map<string, [number, number]> | undefined;

  /**
   * Initialize the distribution command, specifying the distribution type and target element list.
   * @param args Distribution type, element ID list, and dependent service.
   * @internal
   */
  constructor (args: ItemDistributeCommandArgs) {
    this.id = `item.distribute_${Date.now()}`;
    this.distributeType = args.distributeType;
    this.itemIds = args.itemIds;
    this.itemService = args.itemService;
  }

  /** Skip if the element count is less than 3. Otherwise, snapshot the old position and apply the new position based on the distribution type. */
  execute (): void {
    if (this.itemIds.length < 3) {
      return;
    }

    if (!this.newPositions) {
      this.oldPositions = this.snapshotCurrentPositions();
      this.newPositions = computeDistributedPositions(
        this.collectItemCenters().map(({ itemId, center }) => ({ id: itemId, center: [center.x, center.y] })),
        this.distributeType,
      );
    }

    this.applyPositions(this.newPositions);
  }

  /** Restore the distribution to its state before the old snapshot was applied. */
  undo (): void {
    if (this.oldPositions) {
      this.applyPositions(this.oldPositions);
    }
  }

  /** Reapply the position after the distribution is applied. */
  redo (): void {
    if (this.newPositions) {
      this.applyPositions(this.newPositions);
    }
  }

  /**
   * Collect snapshots of the current center positions of all elements.
   * @returns Element ID to current center position [x, y] mapping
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

  /** Collect the IDs and center points of all non-empty bounding box elements. */
  private collectItemCenters (): { itemId: string; center: Vector2 }[] {
    const itemCenters: { itemId: string; center: Vector2 }[] = [];

    for (const itemId of this.itemIds) {
      const box = this.itemService.getPixelBox(itemId);

      if (!box.isEmpty()) {
        itemCenters.push({ itemId, center: box.getCenter(new Vector2()) });
      }
    }

    return itemCenters;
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
