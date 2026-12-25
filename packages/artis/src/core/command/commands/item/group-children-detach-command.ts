import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { BaseStore } from '../../../store';
import { isGroupItem } from '../../../item';

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type GroupChildrenDetachCommandArgs = {
  groupId: string;
  itemIds: string[];
  itemService: ItemService;
  store: BaseStore;
}

/**
 * @internal
 * Undoable command detaching a Group's direct children to the scene root.
 */
export class GroupChildrenDetachCommand implements Command {
  readonly id: string;
  readonly commandId = 'group.detachChildren';

  private readonly groupId: string;
  private readonly itemIds: string[];
  private readonly itemService: ItemService;
  private readonly store: BaseStore;
  private oldChildren: string[] | undefined;

  /**
   * Initialize the command to separate child elements, and save the service dependencies needed to restore the parent-child relationship.
   * @param args The target is Group, the separated child element, and Store/ItemService.
   */
  constructor (args: GroupChildrenDetachCommandArgs) {
    this.id = `group.detachChildren_${Date.now()}`;
    this.groupId = args.groupId;
    this.itemIds = [...args.itemIds];
    this.itemService = args.itemService;
    this.store = args.store;
  }

  /** When first executed, the snapshot maintains the original order of children. Then, the specified direct child element is separated to the root node. */
  execute (): void {
    if (!this.oldChildren) {
      const group = this.store.items.find(item => item.id === this.groupId);

      this.oldChildren = group && isGroupItem(group) ? [...group.property.children] : [];
    }
    this.itemService.detachGroupChildrenToRoot(this.groupId, this.itemIds);
  }

  /** Restore children in order by snapshot, compensate world transformations between `ItemService` reparenting. */
  undo (): void {
    if (this.oldChildren) {
      this.itemService.restoreGroupChildren(this.groupId, this.oldChildren, this.itemIds);
    }
  }

  /** Again, separate the specified direct child element into the root node. */
  redo (): void {
    this.itemService.detachGroupChildrenToRoot(this.groupId, this.itemIds);
  }
}
