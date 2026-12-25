import { Vector2 } from '../../shared';
import { ArtisItemType } from '../../core/item';
import type { ArtisServicePorts } from '../types';
/** SelectionOperations command and runtime behavior, assembled by the Operations facade. @internal */
export class SelectionOperations {
  /** Bind the required host capabilities.
   * @param artis Domain-specific operations rely on.
   */
  constructor (private readonly artis: Pick<ArtisServicePorts, 'command' | 'selection' | 'item' | 'preferences'>) {}

  /**
   * Set the element selection area via command and record the revertible history.
   * @param itemIds List of IDs of elements in the new district.
   */
  setSelectedItems (itemIds: string[]): boolean {
    if (!this.validateInteractiveItems(itemIds)) {
      return false;
    }
    this.artis.selection.setHoverOverlayTarget(undefined);
    this.artis.command.execute('selection.set', { newSelectedIds: itemIds });

    return true;
  }

  /**
   * Set the hover state of a one-time element; the result is covered by the pointer hit on the next mouse move.
   * @param itemId Element ID or Player instanceId of the child node's effect; pass an empty value to clear hover.
   * @returns Whether setting succeeded; clear old hover and return false if the target is absent or not interactive
   */
  setHoverItem (itemId?: string): boolean {
    if (itemId === undefined) {
      this.artis.selection.setHoverOverlayTarget(undefined);

      return true;
    }
    if (!this.validateHoverItem(itemId)) {
      this.artis.selection.setHoverOverlayTarget(undefined);

      return false;
    }
    this.artis.selection.setHoverOverlayTarget(this.artis.item.toVfxItemId(itemId));

    return true;
  }

  /**
   * Set the hover state of a one-time runtime-only node; the target is not a Store, and no element ID conversion is involved.
   * @param runtimeId Player VFXItem instanceId; clear hover when null.
   * @returns Whether setting succeeded; clear old hover and return false if the target is absent or invisible
   */
  setHoverRuntimeItem (runtimeId?: string): boolean {
    if (runtimeId === undefined) {
      this.artis.selection.setHoverOverlayTarget(undefined);

      return true;
    }
    const playerItem = this.artis.item.findPlayerItemById(runtimeId);

    if (playerItem?.isVisible !== true) {
      this.artis.selection.setHoverOverlayTarget(undefined);

      return false;
    }
    this.artis.selection.setHoverOverlayTarget(runtimeId);

    return true;
  }

  /** Clear the current hover state. */
  clearHoverItem (): void {
    this.artis.selection.setHoverOverlayTarget(undefined);
  }

  /** Get the current focus within the group. */
  getFocusedGroupId (): string | undefined {
    const focusGroupId = this.artis.selection.getFocusedGroupId();

    return focusGroupId === undefined ? undefined : this.artis.item.toElementId(focusGroupId);
  }

  /** Get the ID of the effects container item currently being viewed internally. */
  getEffectsEditRootId (): string | undefined {
    const runtimeId = this.artis.selection.getEffectsEditItemId();

    return runtimeId === undefined ? undefined : this.artis.item.toElementId(runtimeId);
  }

  /** Retrieve the list of IDs of the currently selected element (elementId semantics). */
  getActiveItemIds (): string[] {
    return this.artis.selection.getSelectedIds().map(id => this.artis.item.toElementId(id));
  }

  /** When the animation is enabled, the child nodes should be independent of hover, and the visibility between them and the editing element should be verified. @param itemId The ID or runtime instance ID of the element to be verified. */
  private validateHoverItem (itemId: string): boolean {
    const { item: itemService, preferences } = this.artis;
    const elementId = itemService.toElementId(itemId);

    if (itemService.getArtisItem(elementId)) {
      return this.validateInteractiveItems([elementId]);
    }
    let playerItem = itemService.findPlayerItemById(itemId);

    while (playerItem) {
      if (!playerItem.isVisible || preferences.page.ignoredInteractionNames.includes(playerItem.name)) {
        return false;
      }
      const ancestorId = itemService.toElementId(playerItem.getInstanceId());
      const ancestor = itemService.getArtisItem(ancestorId);

      if (ancestor) {
        return ancestor.type === ArtisItemType.EFFECTS && this.validateInteractiveItems([ancestorId]);
      }
      playerItem = playerItem.parent;
    }

    return false;
  }

  /** Verify that the elements exist and are currently allowed to participate in canvas interaction; illegal targets return false. @param itemIds List of IDs of the elements to be verified. */
  private validateInteractiveItems (itemIds: string[]): boolean {
    const ignoredNames = this.artis.preferences.page.ignoredInteractionNames;

    for (const id of itemIds) {
      const item = this.artis.item.getArtisItem(id);

      if (!item) {
        return false;
      }
      const playerItem = this.artis.item.findPlayerItemById(id);

      if (!item.visible || playerItem?.isVisible !== true || ignoredNames.includes(item.name)) {
        return false;
      }
    }

    return true;
  }

  /**
   * Retrieve a list of element IDs hit by a specified pixel position, ordered from left to right.
   * @param x Canvas pixel coordinates X
   * @param y Canvas pixel coordinates Y
   */
  hitTest (x: number, y: number): string[] {
    return this.artis.selection.hitTest(new Vector2(x, y)).map(id => this.artis.item.toElementId(id));
  }
}
