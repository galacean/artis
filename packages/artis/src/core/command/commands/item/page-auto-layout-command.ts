import type { Command } from '../../types';
import type { ItemService } from '../../../service';
import type { BaseStore } from '../../../store';
import type { PageAutoLayoutParam } from '../../../types';

/** Public parameters for `page.autoLayout`. */
export type PageAutoLayoutCommandInput = {
  /** Set the attribute parameters. */
  param: PageAutoLayoutParam;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type PageAutoLayoutCommandArgs = PageAutoLayoutCommandInput & {
  itemService: ItemService;
  store: BaseStore;
}

/**
 * Undoable command for automatically arranging page element positions.
 */
export class PageAutoLayoutCommand implements Command {
  readonly id: string;
  readonly commandId = 'page.autoLayout';

  private param: PageAutoLayoutParam;
  private itemService: ItemService;
  private store: BaseStore;
  private oldPositions: Map<string, [number, number]> | undefined;

  /**
   * Construct a command to automatically arrange the page, cache parameters, and context.
   * @param args Command parameters (including layout configuration, ItemService, Store)
   * @internal
   */
  constructor (args: PageAutoLayoutCommandArgs) {
    this.id = `page.autoLayout_${Date.now()}`;
    this.param = args.param;
    this.itemService = args.itemService;
    this.store = args.store;
  }

  /**
   * Record the old position of the top-level element on the first execution, then reposition it automatically on subsequent executions.
   */
  execute (): void {
    this.oldPositions ??= this.collectTopLevelPositions();
    this.itemService.autoLayoutPage(this.param);
  }

  /**
   * Restore the position of affected elements to their previous layout state; do not apply the snapshot.
   */
  undo (): void {
    if (!this.oldPositions) {
      return;
    }
    for (const [id, position] of this.oldPositions) {
      this.itemService.updateItemTransform(id, { position });
    }
  }

  /**
   * Re-run the automatic layout
   */
  redo (): void {
    this.itemService.autoLayoutPage(this.param);
  }

  /**
   * Collect the current position of the arranged elements as a snapshot for undo, maintaining the range.
   * Keep consistent with ItemService.autoLayoutPage:
   * - When specifying the `parentId`, record the direct child elements of that container (filtered by IDs).
   * - Otherwise record top-level items without parentId, filtered by ids.
   * @returns A snapshot mapping from the affected element's ID to its position.
   */
  private collectTopLevelPositions (): Map<string, [number, number]> {
    const positions = new Map<string, [number, number]>();
    const targetIds = this.param.ids;
    const isPartial = targetIds != null && targetIds.length > 0;
    const parentId = this.param.parentId;
    const isScoped = parentId !== undefined;

    for (const item of this.store.items) {
      if (isScoped) {
        if (item.parentId !== parentId) {
          continue;
        }
      } else if (item.parentId != null && item.parentId !== '') {
        continue;
      }
      if (isPartial && !(targetIds?.includes(item.id) ?? false)) {
        continue;
      }
      positions.set(item.id, [...item.property.position] as [number, number]);
    }

    return positions;
  }
}
