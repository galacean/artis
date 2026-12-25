import type { CardTypeConfig, ItemInitPositionNode, ItemInitPositionResult, ItemPlacementOptions, ItemPropertyMap, ReorderType, SetItemPropertyParam, SpriteColorAdjustment } from '../../core';
import { isEffectsItem } from '../../core';
import { getItemChildren, Vector2 } from '../../shared';
import type { VFXItem } from '../../shared';
import type { ArtisServicePorts } from '../types';

/** The attributes of the generated media element. */
export type GeneratorResourceOverrides = {
  /** The name of the converted element. */
  name?: string;
  /** Extension properties after conversion. */
  extension?: Record<string, unknown>;
}
/** ItemOperations command and runtime behavior, assembled by the Operations facade. @internal */
export class ItemOperations {
  /** Bind the required host capabilities.
   * @param artis Domain-specific operations rely on.
   */
  constructor (private readonly artis: Pick<ArtisServicePorts, 'item' | 'command' | 'preferences' | 'store' | 'htmlCard'>) { }

  /**
   * Batch calculation of non-overlapping initial positions for new elements.
   * @param nodes New Element ID and Size List
   * @param options Positioning Layout Options
   * @returns Return the ID of the element corresponding to the input element ID in the order of [x, y].
   */
  getInitPosition (
    nodes: ItemInitPositionNode[],
    options?: ItemPlacementOptions,
  ): ItemInitPositionResult[] {
    // Business side sends [number, number] more conveniently. ItemService uses Vector2: this is the conversion for rowAnchor/rowScale within the boundary.
    const svcOptions = options ? {
      layout: options.layout,
      wrapMode: options.wrapMode,
      wrapThreshold: options.wrapThreshold,
      excludeIds: options.excludeIds,
      rowAnchor: options.rowAnchor ? new Vector2(options.rowAnchor[0], options.rowAnchor[1]) : undefined,
      rowScale: options.rowScale ? new Vector2(options.rowScale[0], options.rowScale[1]) : undefined,
      shift: options.shift,
    } : undefined;

    return this.artis.item.getInitPosition(nodes.map(({ id, nodeSize }) => ({
      id,
      nodeSize: new Vector2(nodeSize.width, nodeSize.height),
    })), svcOptions);
  }

  /**
   * Delete an individual element and record a revocable history via command.
   * @param id The ID of the element to be deleted.
   */
  deleteItem (id: string): void {
    this.artis.command.execute('item.delete', { itemIds: [id] });
  }

  /**
   * Batch deletion of elements, aggregating all deletions into a single historical record.
   * @param ids List of IDs to be deleted
   */
  deleteItems (ids: string[]): void {
    if (ids.length === 0) {
      return;
    }
    this.artis.command.execute('item.delete', { itemIds: ids });
  }

  /** Batch visibility settings for elements are achieved through the visibility command.
   * @param itemIds IDs of the items to modify
   * @param visible Target visibility state
   */
  setItemVisibility (itemIds: string[], visible: boolean): void {
    if (itemIds.length === 0) {
      return;
    }
    this.artis.command.execute('item.setVisibility', { itemIds, visible });
  }

  /** Clone elements and their descendants by copying the command, returning a stable ID mapping.
   * @param itemIds List of IDs for the source element to be copied
   * @param placement Placement of New Elements
   * @param selectCreated Is the new element selected?
   */
  duplicateItems (
    itemIds: string[],
    placement?: { type: 'offset'; delta: [number, number] } | { type: 'auto' },
    selectCreated = true,
  ): { createdIds: string[]; idMap: Record<string, string> } {
    if (itemIds.length === 0) {
      return {
        createdIds: [],
        idMap: {},
      };
    }
    const command = this.artis.command.execute('item.duplicate', { itemIds, placement, selectCreated });

    return command.result;
  }

  /**
   * Adjust the hierarchy order of elements within the same list according to the specified strategy.
   * @param id The ID of the element to be adjusted.
   * @param reorderType Top, Bottom, or Step-by-Step Strategy
   */
  updateItemOrder (id: string, reorderType: ReorderType): void {
    this.artis.command.execute('item.reorder', { itemId: id, reorderType: reorderType });
  }

  /**
   * Aggregate the given element(s) using the command into a combination.
   * @param childrenIds List of element IDs as the constituent elements of a composite item.
   */
  groupItems (childrenIds: string[]): void {
    if (childrenIds.length === 0) {
      console.warn('[Artis.operations] groupItems：缺少 children，已忽略。');

      return;
    }
    this.artis.command.execute('item.group', { childrenIds });
  }

  /**
   * Move a group of elements to a specified canvas.
   * @param itemIds List of IDs of elements to be moved in.
   * @param frameId Target canvas ID
   */
  moveItemsToFrame (itemIds: string[], frameId: string): void {
    this.artis.command.execute('frame.moveIn', { itemIds, frameId });
  }

  /**
   * Move a group of elements from the current canvas to the root of the page.
   * @param itemIds List of IDs of elements to be moved out
   */
  moveItemsOutOfFrame (itemIds: string[]): void {
    this.artis.command.execute('frame.moveOut', { itemIds });
  }

  /**
   * Move a single element into a specified parent.
   * @param id The ID of the element to be moved.
   * @param parentId Target parent element ID
   */
  setItemParent (id: string, parentId: string): void {
    this.artis.command.execute('frame.moveIn', { itemIds: [id], frameId: parentId });
  }

  /**
   * Remove the relationship between a single element and a specified parent.
   * @param id The ID of the elements to be moved out.
   * @param parentId The ID of the current parent element.
   */
  deleteItemParent (id: string, parentId: string): void {
    this.artis.command.execute('frame.moveOut', { itemIds: [id], frameId: parentId });
  }

  /**
   * Retrieve the element by ID; return `undefined` if the target does not exist.
   * @param id Item ID
   */
  getItem (id: string) {
    return this.artis.item.getArtisItem(id);
  }

  /**
   * Retrieve specified or all elements, filtering out names configured to ignore user interaction.
   * @param ids A list of optional target element IDs; default is to read all elements.
   */
  getItems (ids?: string[]) {
    const ignoredNames = this.artis.preferences.page.ignoredInteractionNames;
    const targetIds = ids ?? this.artis.store.items.map(item => item.id);
    const result: NonNullable<ReturnType<typeof this.artis.item.getArtisItem>>[] = [];

    for (const id of targetIds) {
      const artisItem = this.artis.item.getArtisItem(id);

      if (artisItem && !ignoredNames.includes(artisItem.name)) {
        result.push(artisItem);
      }
    }

    return result;
  }

  /**
   * Retrieve the element schema by ID; return undefined if the target does not exist.
   * @param id Item ID
   */
  getItemSchema (id: string) {
    return this.artis.item.getItemSchema(id);
  }

  /** Get element error state; undefined if not found. @param id Element ID */
  getItemErrorState (id: string): boolean | undefined {
    return this.artis.item.getItemErrorState(id);
  }

  /** Set runtime error state and synchronize loading without triggering creation failure events. @param id Element ID @param state Error state switch */
  setItemErrorState (id: string, state: boolean): boolean {
    return this.artis.item.setItemErrorState(id, state);
  }

  /** Retrieve the effective error message; use the default message if not configured. @param id Element ID */
  getItemErrorText (id: string): string | undefined {
    return this.artis.item.getItemErrorText(id);
  }

  /** Set revocable error message; undefined returns false upon restoration to default. @param id Element ID @param text Error message */
  setItemErrorText (id: string, text?: string): boolean {
    if (!this.artis.item.getArtisItem(id)) {
      return false;
    }
    this.artis.command.execute('item.updateProperty', { itemId: id, property: { errorText: text } });

    return true;
  }

  /**
   * Retrieve the Schema for specified or all elements.
   * @param ids A list of optional target element IDs; default is to read all elements.
   */
  getItemSchemas (ids?: string[]) {
    return this.artis.item.getItemSchemas(ids);
  }

  /**
   * Read the list of IDs of the child elements declared in the combination or drawing board element.
   * @param id Parent element ID
   */
  getChildrenIds (id: string): string[] {
    const artisItem = this.artis.item.getArtisItem(id);
    const property = artisItem?.property as { children?: string[] } | undefined;

    return property?.children ?? [];
  }

  /** Retrieve all descendant elements of a `PlayerItem` recursively, excluding itself, given its ID.
   * @param id The selected element ID; supports Artis elementId, but does not require the PlayerItem instanceId to be passed.
   * @returns List of child elements under the PlayerItem hierarchy; return an empty array if no elements exist or have no children.
   */
  getItemChildren (id: string): VFXItem[] {
    const playerItem = this.artis.item.findPlayerItemById(id);

    return playerItem ? getItemChildren(playerItem) : [];
  }

  /** Get all running descendants of a motion element (recursive, excluding the motion container itself).
   * @param id Effect element Artis elementId
   * @returns Elements under the Player hierarchy, returning an empty array for non-interactive, non-loaded, or non-existent elements.
   */
  getEffectsChildren (id: string): VFXItem[] {
    const item = this.artis.item.getArtisItem(id);

    if (!item || !isEffectsItem(item)) {
      return [];
    }
    const playerItem = this.artis.item.findPlayerItemById(id);
    const descendants: VFXItem[] = [];
    /** Recursively collect animation nodes within the effect's internal structure, not reusing Gizmo's interaction traversal. @param children The running time child nodes of the current layer. */
    const collect = (children: readonly VFXItem[]): void => {
      for (const child of children) {
        descendants.push(child);
        collect(child.children ?? []);
      }
    };

    collect(playerItem?.children ?? []);

    return descendants;
  }

  /**
   * Get the element lock status; returns false if the target does not exist or is not declared.
   * @param id Item ID
   */
  getItemLockState (id: string): boolean {
    return this.artis.item.getArtisItem(id)?.isLocked ?? false;
  }

  /**
   * Set the properties of an element or multiple properties, with multi-property updates completing as a single Command History.
   * @param param Element ID and update descriptions for single attribute or attribute sets.
   */
  setItemProperty<T extends keyof ItemPropertyMap> (param: SetItemPropertyParam<T>): void {
    const { itemId } = param;

    if ('property' in param) {
      if (Object.keys(param.property).length === 0) {
        return;
      }
      this.artis.command.execute('item.updateProperty', { itemId, property: param.property });

      return;
    }
    this.artis.command.execute('item.updateProperty', {
      itemId,
      property: { [String(param.propertyName)]: param.propertyValue },
    });
  }

  /**
   * Replace the image source; default color adjustment is retained when clearColorAdjustment is true, otherwise, the default color adjustment is restored.
   * @param id Image element ID
   * @param newImageUrl New image address
   * @param clearColorAdjustment Do you restore the color parameters to their default values simultaneously?
   */
  async setSpriteSource (id: string, newImageUrl: string, clearColorAdjustment = false): Promise<void> {
    const command = this.artis.command.execute('sprite.setSource', { itemId: id, newImageUrl, clearColorAdjustment });

    await command.completion;
  }

  /** Set image tinting and wait for texture to generate. @param id Image element ID @param adjustment Incremental value to be combined with the current tinting parameters. */
  async setSpriteColorAdjustment (id: string, adjustment: Partial<SpriteColorAdjustment>): Promise<void> {
    const command = this.artis.command.execute('item.updateProperty', { itemId: id, property: { colorAdjustment: adjustment } });

    await command.completion;
  }

  /** Restore the image to its initial value. @param id Image element ID */
  async resetSpriteColorAdjustment (id: string): Promise<void> {
    await this.setSpriteColorAdjustment(id, { hue: 0, saturation: 0, brightness: 0, contrast: 0 });
  }

  /** General Alias: Set image layer tinting. @param id Image element ID @param adjustment Incremental adjustment to the current tinting parameters. */
  setItemColorAdjustment (id: string, adjustment: Partial<SpriteColorAdjustment>): Promise<void> {
    return this.setSpriteColorAdjustment(id, adjustment);
  }

  /** General Alias: Restore Layer Color. @param id Image Element ID */
  resetItemColorAdjustment (id: string): Promise<void> {
    return this.resetSpriteColorAdjustment(id);
  }

  /** Short alias for restoring image tinting. @param id Image element ID */
  resetColorAdjustment (id: string): Promise<void> {
    return this.resetSpriteColorAdjustment(id);
  }

  /**
   * Set the element name through attribute commands.
   * @param id Item ID
   * @param name New name
   */
  setItemName (id: string, name: string): void {
    this.artis.command.execute('item.updateProperty', { itemId: id, property: { name } });
  }

  /**
   * Set the element's lock state through attribute commands.
   * @param id Item ID
   * @param state Is it locked?
   */
  setItemLockState (id: string, state: boolean): void {
    this.artis.command.execute('item.updateProperty', { itemId: id, property: { isLocked: state } });
  }

  /**
   * Asynchronous replacement of animation elements by changing their resource addresses.
   * @param id Effect Element ID
   * @param effects New animation resource address
   */
  setEffectsResource (id: string, effects: string): void {
    void this.artis.item.updateEffectsSource(id, effects);
  }

  /**
   * Set the text font name and resource address via command, and log a revocable history.
   * @param id Text element ID
   * @param fontFamilyName New Font Family Name
   * @param url New font resource address
   */
  setItemFontFamily (id: string, fontFamilyName: string, url: string): Promise<void> {
    const command = this.artis.command.execute('item.setFontFamily', { itemId: id, fontFamily: fontFamilyName, fontUrl: url });

    return command.completion;
  }

  /**
   * Batch merge element attributes; returns false if the target does not exist.
   * @param id Item ID
   * @param extension Set of extended attributes to be written
   */
  setItemExtension (id: string, extension: Record<string, unknown>): boolean {
    const artisItem = this.artis.item.getArtisItem(id);

    if (!artisItem) {
      console.warn(`[Artis.operations] setItemExtension：元素 ${id} 不存在。`);

      return false;
    }
    artisItem.setExtensions(extension);

    return true;
  }

  /**
   * Retrieve the specified extended attribute; return all extended attributes when no key list is provided.
   * @param id Item ID
   * @param keys List of optional extended attribute keys
   */
  getItemExtension (id: string, keys?: string[]): Record<string, unknown> | undefined {
    const artisItem = this.artis.item.getArtisItem(id);

    if (!artisItem) {
      console.warn(`[Artis.operations] getItemExtension：元素 ${id} 不存在。`);

      return undefined;
    }
    if (!keys || keys.length === 0) {
      return artisItem.getAllExtension();
    }
    const result: Record<string, unknown> = {};

    for (const key of keys) {
      if (artisItem.hasExtension(key)) {
        result[key] = artisItem.getExtension(key);
      }
    }

    return result;
  }

  /**
   * Batch deletion of a specific extension attribute of elements.
   * @param id Item ID
   * @param keys List of deleted extended attribute keys
   */
  deleteItemExtensions (id: string, keys: string[]): boolean {
    const artisItem = this.artis.item.getArtisItem(id);

    if (!artisItem) {
      console.warn(`[Artis.operations] deleteItemExtensions：元素 ${id} 不存在。`);

      return false;
    }
    for (const key of keys) {
      artisItem.deleteExtension(key);
    }

    return true;
  }

  /**
   * Check if an element declares a specified extension attribute.
   * @param id Item ID
   * @param key Extend attribute key
   */
  hasItemExtension (id: string, key: string): boolean {
    const artisItem = this.artis.item.getArtisItem(id);

    return artisItem?.hasExtension(key) ?? false;
  }

  /**
   * Retrieve all extended attribute keys of an element; return `undefined` if the target does not exist.
   * @param id Item ID
   */
  getItemExtensionKeys (id: string): string[] | undefined {
    const artisItem = this.artis.item.getArtisItem(id);

    if (!artisItem) {
      console.warn(`[Artis.operations] getItemExtensionKeys：元素 ${id} 不存在。`);

      return undefined;
    }

    return artisItem.getExtensionKeys();
  }

  /**
   * Replace the generator with an image or video element, reuse the element ID, and record history.
   * @param id Generator Element ID
   * @param resourceUrl New resource address
   * @param mediaOverrides The cover attribute of the transformed media element.
   * @returns The ID of the transformed element.
   */
  setGeneratorResource (id: string, resourceUrl: string, mediaOverrides?: GeneratorResourceOverrides): Promise<string> {
    const command = mediaOverrides === undefined
      ? this.artis.command.execute('item.setGeneratorResource', { itemId: id, resourceUrl })
      : this.artis.command.execute('item.setGeneratorResource', { itemId: id, resourceUrl, mediaOverrides });

    return Promise.resolve(command.currentItemId ?? id);
  }

  /**
   * Register a single HTML Card type.
   * @param config Card type identifier and display configuration
   */
  registerCardType (config: CardTypeConfig): boolean {
    return this.artis.htmlCard.registry.register(config);
  }

  /**
   * Batch registration of HTML Card type.
   * @param configs List of Card Types Configuration
   */
  registerCardTypes (configs: CardTypeConfig[]): number {
    return this.artis.htmlCard.registry.registerMany(configs);
  }

  /**
   * Delete the specified HTML Card type.
   * @param type Card type identifier
   */
  unregisterCardType (type: string): boolean {
    return this.artis.htmlCard.registry.unregister(type);
  }

  /** Retrieve all registered card types. */
  getRegisteredCardTypes (): CardTypeConfig[] {
    return this.artis.htmlCard.registry.getAll();
  }

  /**
   * Check if a specified card type has been registered.
   * @param type Card type identifier
   */
  isCardTypeRegistered (type: string): boolean {
    return this.artis.htmlCard.registry.has(type);
  }
}
