import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { GroupItemSchema } from '../../../types';
import { ArtisItemType } from '../../../item';
import { deepClone } from '../../../../utils/common-utils';
import { captureItemHierarchy, restoreItemHierarchy } from './item-hierarchy-snapshot';

/** The public parameters of `item.ungroup`. */
export type ItemUngroupCommandInput = {
  /** Target combination ID. */
  groupId: string;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ItemUngroupCommandArgs = ItemUngroupCommandInput & {
  itemService: ItemService;
}

/**
 * Supports reversible commands to ungroup and restore.
 */
export class ItemUngroupCommand implements Command {
  readonly id: string;
  readonly commandId = 'item.ungroup';
  isHistorical = true;

  private groupId: string;
  private snapshotGroupId: string;
  private itemService: ItemService;
  private groupSchema: GroupItemSchema | undefined;
  private hierarchySnapshot: ReturnType<typeof captureItemHierarchy> | undefined;
  private snapshotCaptured = false;

  /**
   * Construct a Cancel Group Command
   * @param args Include the target Group element ID and ItemService.
   * @internal
   */
  constructor (args: ItemUngroupCommandArgs) {
    this.id = `item.ungroup_${Date.now()}`;
    this.groupId = args.groupId;
    this.snapshotGroupId = args.groupId;
    this.itemService = args.itemService;
  }

  /** Firstly, read and freeze the complete Group schema, then delete the current Group. */
  execute (): void {
    if (this.snapshotCaptured) {
      return;
    }
    const schema = this.itemService.getItemSchema(this.groupId, true);

    this.groupSchema = schema?.type === ArtisItemType.GROUP
      ? deepClone(schema)
      : undefined;
    if (this.groupSchema) {
      this.hierarchySnapshot = captureItemHierarchy(
        [this.groupId],
        this.itemService,
        new Map([[this.groupId, this.groupSchema.parentId]]),
      );
    }
    this.snapshotCaptured = true;
    this.isHistorical = this.groupSchema !== undefined;
    if (!this.groupSchema) {
      return;
    }
    this.itemService.removeItem(this.groupId);
  }

  /** Revert: Restore Group element with original children, synchronize with the real ID. */
  undo (): void {
    if (this.groupSchema) {
      this.groupId = this.itemService.createItemCore(deepClone(this.groupSchema)).id;
      if (this.hierarchySnapshot) {
        restoreItemHierarchy(
          this.hierarchySnapshot,
          this.itemService,
          new Map([[this.snapshotGroupId, this.groupId]]),
        );
      }
    }
  }

  /** Remove the Group element again. */
  redo (): void {
    if (this.groupSchema) {
      this.itemService.removeItem(this.groupId);
    }
  }
}
