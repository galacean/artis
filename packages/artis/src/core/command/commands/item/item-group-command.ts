import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { GroupItemSchema } from '../../../types';
import { ArtisItemType } from '../../../item';
import { Box2, Vector2, generateGUID } from '../../../../shared';
import { deepClone } from '../../../../utils/common-utils';
import { captureItemHierarchy, restoreItemHierarchy } from './item-hierarchy-snapshot';

/** "Common parameters of the item.group." */
export type ItemGroupCommandInput = {
  /** List of child element IDs. */
  childrenIds: string[];
  /** Name. */
  name?: string;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ItemGroupCommandArgs = ItemGroupCommandInput & {
  itemService: ItemService;
}

const DEFAULT_GROUP_POSITION: [number, number] = [540, 960];

/**
 * Create a command to combine multiple elements into a Group, with the option to undo.
 */
export class ItemGroupCommand implements Command {
  readonly id: string;
  readonly commandId = 'item.group';

  private childrenIds: string[];
  private name?: string;
  private itemService: ItemService;
  private _groupId: string | undefined;
  private groupSchema: GroupItemSchema | undefined;
  private hierarchySnapshot: ReturnType<typeof captureItemHierarchy> | undefined;

  /**
   * Construct a group command.
   * @param args Child item IDs to group, plus ItemService
   * @internal
   */
  constructor (args: ItemGroupCommandArgs) {
    this.id = `item.group_${Date.now()}`;
    this.childrenIds = [...args.childrenIds];
    this.name = args.name;
    this.itemService = args.itemService;
  }

  /** The ID of the newly created Group element. */
  get groupId (): string | undefined {
    return this._groupId;
  }

  /** Create a `Group` element and attach the selected element as a child. Ensure that the real ID is captured synchronously. */
  execute (): void {
    this.hierarchySnapshot ??= captureItemHierarchy(this.childrenIds, this.itemService);
    this.createGroup();
  }

  /** Undo grouping: delete the created Group item. */
  undo (): void {
    if (this._groupId != null && this._groupId !== '') {
      this.itemService.removeItem(this._groupId);
      if (this.hierarchySnapshot) {
        restoreItemHierarchy(this.hierarchySnapshot, this.itemService);
      }
    }
  }

  /** Recreate the Group element using the previously generated ID as the seed, ensuring synchronization with the real ID. */
  redo (): void {
    this.createGroup();
  }

  /** Generate the initial Group schema and use independent copies for subsequent reboots. */
  private createGroup (): void {
    this.groupSchema ??= {
      type: ArtisItemType.GROUP,
      id: generateGUID(),
      name: this.name ?? `组_${Date.now()}`,
      property: {
        position: this.resolveGroupPosition(),
        children: [...this.childrenIds],
      },
    };
    this._groupId = this.itemService.createItemCore(deepClone(this.groupSchema)).id;
  }

  /**
   * Determine the new group position by enclosing the child elements' bounding boxes with a center point, replacing the hard-coded [540,960].
   * When a child element has no valid box (i.e., an empty node), revert to the default position. When the group is an empty node, the position is only used as the origin.
   * The final position of the child element is ensured by the createGroupItem's world transform.
   * @returns [ x, y ] represents the pixel position.
   */
  private resolveGroupPosition (): [number, number] {
    const unionBox = new Box2();
    let hasAny = false;

    for (const childId of this.childrenIds) {
      const box = this.itemService.getPixelBox(childId);

      if (!box.isEmpty()) {
        unionBox.union(box);
        hasAny = true;
      }
    }
    if (!hasAny) {
      return DEFAULT_GROUP_POSITION;
    }
    const center = unionBox.getCenter(new Vector2());

    return [center.x, center.y];
  }
}
