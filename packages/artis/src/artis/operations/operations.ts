import type { LoadingTipsOptions, LoadingTipsUpdate } from '../../core/types';
import type { RulerSceneData } from '../../core/types/page';
import type { PenEditingMode } from '../../core/types/item-property';
import type { ShapePrimitive, HandleMirrorMode, Box2, MaskConfig, Vector2, VFXItem } from '../../shared';
import type {
  ReorderType,
  AlignType,
  CardTypeConfig,
  DistributeType,
  ItemPropertyMap,
  ItemInitPositionNode,
  ItemInitPositionResult,
  ItemPlacementOptions,
  PageAutoLayoutParam,
  SetItemPropertyParam,
  SpriteColorAdjustment,
  StatsReport,
  ViewportFitShiftParam,
  ViewportRange,
} from '../../core';
import type { ScreenshotOptions } from '../../features';
import type { BaseArtis } from '../base-artis';
import { EditingOperations } from './editing-operations';
import { ExportOperations } from './export-operations';
import { ItemOperations } from './item-operations';
import type { GeneratorResourceOverrides } from './item-operations';
import { PlaybackOperations } from './playback-operations';
import { SelectionOperations } from './selection-operations';
import { TransformOperations } from './transform-operations';
import type { ViewportFitParam } from './types';
import { ViewportOperations } from './viewport-operations';
/** By calling the `operations` attribute of the editor, you can perform element, selection, viewport, and media operations. To undo the changes, ensure that the specific operation has been recorded in history. */
export class Operations {
  /** Host instances extend the interface for variant operations. */
  protected readonly artis: BaseArtis;
  private readonly itemOperations: ItemOperations;
  private readonly transformOperations: TransformOperations;
  private readonly playbackOperations: PlaybackOperations;
  private readonly viewportOperations: ViewportOperations;
  private readonly selectionOperations: SelectionOperations;
  private readonly exportOperations: ExportOperations;
  private readonly editingOperations: EditingOperations;
  /** Assembly operation capability.
   * @param artis Host instance
   */
  constructor (artis: BaseArtis) {
    this.artis = artis;
    this.itemOperations = new ItemOperations(artis);
    this.transformOperations = new TransformOperations(artis);
    this.playbackOperations = new PlaybackOperations(artis);
    this.viewportOperations = new ViewportOperations(artis);
    this.selectionOperations = new SelectionOperations(artis);
    this.exportOperations = new ExportOperations(artis);
    this.editingOperations = new EditingOperations(artis);
  }

  openShapeGizmo (primitive?: ShapePrimitive): void { this.editingOperations.openShapeGizmo(primitive); }
  openPenGizmo (edit = false): void { this.editingOperations.openPenGizmo(edit); }
  /** Switch between pen creation, node editing, and selection by maintaining the current path. */
  setPenMode (mode: PenEditingMode): void { this.editingOperations.setPenMode(mode); }
  closeGeometryGizmo (): void { this.editingOperations.closeGeometryGizmo(); }
  setPenHandleMirrorMode (mode: HandleMirrorMode): void { this.editingOperations.setPenHandleMirrorMode(mode); }
  get rulerData (): RulerSceneData { return this.artis.store.ruler; }
  setRulerData (data: Partial<RulerSceneData>): void { this.artis.command.execute('ruler.update', { data }); }

  /** Batch calculation of non-overlapping initial positions for new elements.
   * @param nodes New Element ID and Size List
   * @param options Positioning Layout Options
   */
  getInitPosition (nodes: ItemInitPositionNode[], options?: ItemPlacementOptions): ItemInitPositionResult[] {
    return this.itemOperations.getInitPosition(nodes, options);
  }

  /** Delete a single element and log a revocable history via command. @param id The ID of the element to be deleted. */
  deleteItem (id: string): void {
    this.itemOperations.deleteItem(id);
  }

  /** Batch deletion of elements, aggregating all deletions into a single historical record. @param ids List of IDs of elements to be deleted. */
  deleteItems (ids: string[]): void {
    this.itemOperations.deleteItems(ids);
  }

  /** Batch visibility settings for elements are achieved through the visibility command.
   * @param itemIds IDs of the items to modify
   * @param visible Target visibility state
   */
  setItemVisibility (itemIds: string[], visible: boolean): void {
    this.itemOperations.setItemVisibility(itemIds, visible);
  }

  /** Copy the element and its descendants and return an ID mapping to the new elements.
   * @param itemIds List of IDs for the source element to be copied
   * @param placement Placement of New Elements
   * @param selectCreated Is the new element selected?
   */
  duplicateItems (
    itemIds: string[],
    placement?: { type: 'offset'; delta: [number, number] } | { type: 'auto' },
    selectCreated = true,
  ): { createdIds: string[]; idMap: Record<string, string> } {
    return this.itemOperations.duplicateItems(itemIds, placement, selectCreated);
  }

  /** Adjust the hierarchy order of elements within the same list according to the specified strategy. @param id The ID of the element to be adjusted @param reorderType The strategy to place the element on top, bottom, or move it step by step */
  updateItemOrder (id: string, reorderType: ReorderType): void {
    this.itemOperations.updateItemOrder(id, reorderType);
  }

  /** Aggregate the given element into a combination. @param childrenIds A list of ID values for the child elements in the combination. */
  groupItems (childrenIds: string[]): void {
    this.itemOperations.groupItems(childrenIds);
  }

  /** Move a group of elements to a specified canvas. @param itemIds The ID list of elements to be moved @param frameId The ID of the target canvas */
  moveItemsToFrame (itemIds: string[], frameId: string): void {
    this.itemOperations.moveItemsToFrame(itemIds, frameId);
  }

  /** Move a group of elements from the current canvas to the root of the page. @param itemIds A list of IDs of the elements to be moved out. */
  moveItemsOutOfFrame (itemIds: string[]): void {
    this.itemOperations.moveItemsOutOfFrame(itemIds);
  }

  /** Move a single element into a specified parent. @param id The ID of the element to be moved @param parentId The ID of the target parent element */
  setItemParent (id: string, parentId: string): void {
    this.itemOperations.setItemParent(id, parentId);
  }

  /** Unlink a single element from its specified parent. @param id The ID of the element to be removed from the parent. @param parentId The ID of the current parent element. */
  deleteItemParent (id: string, parentId: string): void {
    this.itemOperations.deleteItemParent(id, parentId);
  }

  /** Set the selection area via command and record the revert history; the interaction target returns false. @param itemIds A list of ID values of the elements in the selected area. */
  setSelectedItems (itemIds: string[]): boolean {
    return this.selectionOperations.setSelectedItems(itemIds);
  }

  /** Set the hover state of a one-time element; replace the pointer hit result with the next mouse movement. @param itemId Target element ID, clear hover when omitted. */
  setHoverItem (itemId?: string): boolean {
    return this.selectionOperations.setHoverItem(itemId);
  }

  /** Set the hover state of a one-time runtime-only node; the target node does not participate in the ID conversion of the Store element. @param runtimeId The ID of the runtime node instance, cleared if omitted. */
  setHoverRuntimeItem (runtimeId?: string): boolean {
    return this.selectionOperations.setHoverRuntimeItem(runtimeId);
  }

  /** Clear the current hover state. */
  clearHoverItem (): void {
    this.selectionOperations.clearHoverItem();
  }

  /** Get the current focus within the group. */
  getFocusedGroupId (): string | undefined {
    return this.selectionOperations.getFocusedGroupId();
  }

  /** Get the ID of the effects container item currently being viewed internally. */
  getEffectsEditRootId (): string | undefined {
    return this.selectionOperations.getEffectsEditRootId();
  }

  /** Retrieve the list of IDs of the currently selected element (elementId semantics). */
  getActiveItemIds (): string[] {
    return this.selectionOperations.getActiveItemIds();
  }

  /** Return a list of element IDs hit by the specified pixel position, ordered from left to right. @param x Canvas pixel coordinate X @param y Canvas pixel coordinate Y */
  hitTest (x: number, y: number): string[] {
    return this.selectionOperations.hitTest(x, y);
  }

  /** Get element by ID; return undefined if the target element does not exist. @param id Element ID */
  getItem (id: string) {
    return this.itemOperations.getItem(id);
  }

  /** Retrieve specified or all elements, filtering out names configured to ignore interaction. @param ids Optional target element ID list; default to reading all elements. */
  getItems (ids?: string[]) {
    return this.itemOperations.getItems(ids);
  }

  /** Get element by ID; return undefined if the schema does not exist. @param id Element ID */
  getItemSchema (id: string) {
    return this.itemOperations.getItemSchema(id);
  }

  /** Get element error state; undefined if not found. @param id Element ID */
  getItemErrorState (id: string): boolean | undefined {
    return this.itemOperations.getItemErrorState(id);
  }

  /** Set runtime error state and synchronize loading without triggering creation failure events. @param id Element ID @param state Error state switch */
  setItemErrorState (id: string, state: boolean): boolean {
    return this.itemOperations.setItemErrorState(id, state);
  }

  /** Retrieve the effective error message; use the default message if not configured. @param id Element ID */
  getItemErrorText (id: string): string | undefined {
    return this.itemOperations.getItemErrorText(id);
  }

  /** Set revocable error message; undefined returns false upon restoration to default. @param id Element ID @param text Error message */
  setItemErrorText (id: string, text?: string): boolean {
    return this.itemOperations.setItemErrorText(id, text);
  }

  /** Retrieve the Schema of specified or all elements. @param ids A list of target element IDs; default to reading all elements. */
  getItemSchemas (ids?: string[]) {
    return this.itemOperations.getItemSchemas(ids);
  }

  /** Retrieve the list of IDs of child elements declared in a composite or drawing board element. @param id Parent element ID */
  getChildrenIds (id: string): string[] {
    return this.itemOperations.getChildrenIds(id);
  }

  /** Get all recursive PlayerItem children for the selected item ID, excluding the item itself.
   * @param id The ID of the selected element.
   */
  getItemChildren (id: string): VFXItem[] {
    return this.itemOperations.getItemChildren(id);
  }

  /** Get all running descendants of a motion element (recursive, excluding the motion container itself).
   * @param id Effect element Artis elementId
   * @returns Elements under the Player hierarchy, returning an empty array for non-interactive, non-loaded, or non-existent elements.
   */
  getEffectsChildren (id: string): VFXItem[] {
    return this.itemOperations.getEffectsChildren(id);
  }

  /** Get the bounding box of an element in the viewport coordinate system. @param id Element ID */
  getViewBox (id: string) {
    return this.transformOperations.getViewBox(id);
  }

  /** Retrieve the bounding box of the specified or all interactive elements. @param ids A list of target element IDs; default to reading all interactive elements. */
  getViewBoxes (ids?: string[]) {
    return this.transformOperations.getViewBoxes(ids);
  }

  /** Merge the bounding boxes of specified or all interactive elements. @param ids A list of target element IDs; defaults to merging all interactive elements. */
  getUnionViewBox (ids?: string[]): Box2 {
    return this.transformOperations.getUnionViewBox(ids);
  }

  /** Retrieve the bounding box of an element in the canvas pixel coordinate system. @param id Element ID */
  getPixelBox (id: string) {
    return this.transformOperations.getPixelBox(id);
  }

  /** Retrieve the bounding box of specified or all interactive elements. @param ids A list of target element IDs; by default, all interactive elements are read. */
  getPixelBoxes (ids?: string[]) {
    return this.transformOperations.getPixelBoxes(ids);
  }

  /** Merge the bounding boxes of specified or all interactive elements. @param ids A list of target element IDs; default is to merge all interactive elements. */
  getUnionPixelBox (ids?: string[]): Box2 {
    return this.transformOperations.getUnionPixelBox(ids);
  }

  /** Calculate the suitable focusable pixel bounding box based on the pixel bounding box of the elements and the current visible area. @param ids IDs of the elements participating in the focus @param viewShiftParam parameters for the visible area shift and the overall scaling of the bounding box @param minShortAxisRatio minimum threshold for short-axis focusing, default 1 */
  getFocusPixelBox (ids: string[], viewShiftParam?: ViewportFitShiftParam, minShortAxisRatio = 1): Box2 {
    return this.transformOperations.getFocusPixelBox(ids, viewShiftParam, minShortAxisRatio);
  }

  /** Merge the viewport parameters used for subsequent focusing on the updated HTML card. @param cardFocusShiftParam The field to cover the offset with the box scaling. */
  setCardFocusShiftParam (cardFocusShiftParam: ViewportFitShiftParam): void {
    this.transformOperations.setCardFocusShiftParam(cardFocusShiftParam);
  }

  /** Get the element lock status; returns false if the target element does not exist or is not declared. @param id Element ID */
  getItemLockState (id: string): boolean {
    return this.itemOperations.getItemLockState(id);
  }

  /** Set the properties of an element or update multiple properties as a single Command History completion. @param param Element ID and description of the property update. */
  setItemProperty<T extends keyof ItemPropertyMap> (param: SetItemPropertyParam<T>): void {
    this.itemOperations.setItemProperty(param);
  }

  /**
   * Replace the image source and wait for resource processing to complete.
   * @param id Image element ID
   * @param newImageUrl New image address
   * @param clearColorAdjustment Do you restore the color parameters to their default values simultaneously?
   */
  setSpriteSource (id: string, newImageUrl: string, clearColorAdjustment = false): Promise<void> {
    return this.itemOperations.setSpriteSource(id, newImageUrl, clearColorAdjustment);
  }

  /** Set image tinting and wait for texture processing to complete. @param id Image element ID @param adjustment Incremental value when combining with the current tinting parameters. */
  setSpriteColorAdjustment (id: string, adjustment: Partial<SpriteColorAdjustment>): Promise<void> {
    return this.itemOperations.setSpriteColorAdjustment(id, adjustment);
  }

  /** Restore the color of the image. @param id The ID of the image element. */
  resetSpriteColorAdjustment (id: string): Promise<void> {
    return this.itemOperations.resetSpriteColorAdjustment(id);
  }

  /** Set the layer for image tinting. @param id ID of the image element @param adjustment Incremental value to be combined with the current tinting parameters. */
  setItemColorAdjustment (id: string, adjustment: Partial<SpriteColorAdjustment>): Promise<void> {
    return this.itemOperations.setItemColorAdjustment(id, adjustment);
  }

  /** Restore the layer of the image to color. @param id ID of the image element. */
  resetItemColorAdjustment (id: string): Promise<void> {
    return this.itemOperations.resetItemColorAdjustment(id);
  }

  /** Short alias for restoring image tinting. @param id Image element ID */
  resetColorAdjustment (id: string): Promise<void> {
    return this.itemOperations.resetColorAdjustment(id);
  }

  /** Set the element name through attribute commands. @param id Element ID @param name New name */
  setItemName (id: string, name: string): void {
    this.itemOperations.setItemName(id, name);
  }

  /** Set the element's lock state through attribute commands. @param id - Element ID @param state - Whether to lock */
  setItemLockState (id: string, state: boolean): void {
    this.itemOperations.setItemLockState(id, state);
  }

  /** Adjust the dimensions of the drawing board elements and update their position simultaneously within the same transformation command. @param id ID of the drawing board element @param size New width and height in pixels @param translation Optional new center position */
  resizeFrameItem (id: string, size: [number, number], translation?: [number, number]): void {
    this.transformOperations.resizeFrameItem(id, size, translation);
  }

  /** Asynchronous replacement of animation effect resources. @param id ID of the animation effect element @param effects New address of the animation effect resource */
  setEffectsResource (id: string, effects: string): void {
    this.itemOperations.setEffectsResource(id, effects);
  }

  /** Set the text font name and resource address using the command, and record the history of revocable changes. @param id Text element ID @param fontFamilyName New font family name @param url New font resource address */
  setItemFontFamily (id: string, fontFamilyName: string, url: string): Promise<void> {
    return this.itemOperations.setItemFontFamily(id, fontFamilyName, url);
  }

  /**
   * Merge the business extension attributes of the elements without recording the history of revocation.
   * @remarks When you need to undo or redo, execute the `item.updateExtension` command.
   * @param id Element ID.
   * @param extension Pending Merging Extended Properties.
   * @returns Returns `false` if an element is not found, otherwise returns `true`.
   */
  setItemExtension (id: string, extension: Record<string, unknown>): boolean {
    return this.itemOperations.setItemExtension(id, extension);
  }

  /** Retrieve the specified extended attribute; return all extended attributes when no key list is provided. @param id Element ID @param keys Optional list of extended attribute keys */
  getItemExtension (id: string, keys?: string[]): Record<string, unknown> | undefined {
    return this.itemOperations.getItemExtension(id, keys);
  }

  /**
   * Delete the specified extended attribute without recording the history of revocation.
   * @param id Element ID.
   * @param keys List of deleted extended attribute keys.
   */
  deleteItemExtensions (id: string, keys: string[]): boolean {
    return this.itemOperations.deleteItemExtensions(id, keys);
  }

  /** Check if an element declares a specified extension attribute. @param id Element ID @param key Extension attribute key */
  hasItemExtension (id: string, key: string): boolean {
    return this.itemOperations.hasItemExtension(id, key);
  }

  /** Retrieve all extended attribute keys of an element; return `undefined` if the target does not exist. @param id Element ID */
  getItemExtensionKeys (id: string): string[] | undefined {
    return this.itemOperations.getItemExtensionKeys(id);
  }

  /** Switch the specified canvas to the auto-layout mode and execute the layout command. @param frameId ID of the target canvas. */
  applyFrameAutoLayout (frameId: string): void {
    this.transformOperations.applyFrameAutoLayout(frameId);
  }

  /** Use optional layout parameters to automatically arrange the entire page. @param param is the automatic layout parameter for the entire page; default values are used when unspecified. */
  autoLayoutPage (param?: PageAutoLayoutParam): void {
    this.transformOperations.autoLayoutPage(param);
  }

  /** Switch the main Player to play or pause state. @param playState target play state */
  setPlayState (playState: 'play' | 'pause'): void {
    this.playbackOperations.setPlayState(playState);
  }

  /** Jump to the main synthesis progress by percentage, maintaining the current playback or pause state. @param progress The target progress percentage; clamped to 0 to 100. */
  setPlayProgress (progress: number): void {
    this.playbackOperations.setPlayProgress(progress);
  }

  /** Read the current playback time of the video element. @param id Video element ID */
  getVideoItemPlayTime (id: string): number {
    return this.playbackOperations.getVideoItemPlayTime(id);
  }

  /** Silent setting of video element playback time without changing its playback state. @param id ID of the video element @param time Target time, unit in seconds */
  setVideoItemPlayTime (id: string, time: number): void {
    this.playbackOperations.setVideoItemPlayTime(id, time);
  }

  /** Pause the specified video element. @param id Video element ID */
  pauseVideoItem (id: string): void {
    this.playbackOperations.pauseVideoItem(id);
  }

  /** Play the specified video element. @param id Video element ID */
  playVideoItem (id: string): void {
    this.playbackOperations.playVideoItem(id);
  }

  /** Read the current playback time of the animation element. @param id ID of the animation element. */
  getEffectsItemPlayTime (id: string): number {
    return this.playbackOperations.getEffectsItemPlayTime(id);
  }

  /** Set the duration of the animation effect. @param id ID of the animation effect element @param time Target time, unit in seconds */
  setEffectsItemPlayTime (id: string, time: number): void {
    this.playbackOperations.setEffectsItemPlayTime(id, time);
  }

  /** Pause the specified animation element. @param id ID of the animation element. */
  pauseEffectsItem (id: string): void {
    this.playbackOperations.pauseEffectsItem(id);
  }

  /** Play the specified animation element. @param id ID of the animation element. */
  playEffectsItem (id: string): void {
    this.playbackOperations.playEffectsItem(id);
  }

  /** Start playing a specified video or Effect element from scratch.
   * @param id Media element ID
   */
  restartMediaItem (id: string): void {
    this.playbackOperations.restartMediaItem(id);
  }

  /**
   * Replace the generator with an image or video element, reuse the element ID, and record history.
   * @param id Generator Element ID
   * @param resourceUrl New resource address
   * @param mediaOverrides The cover attribute of the transformed media element.
   * @returns The ID of the transformed element.
   */
  setGeneratorResource (id: string, resourceUrl: string, mediaOverrides?: GeneratorResourceOverrides): Promise<string> {
    return this.itemOperations.setGeneratorResource(id, resourceUrl, mediaOverrides);
  }

  /** Set the absolute zoom value of the view. @param zoom The target zoom multiplier. @param center Optional center pixel coordinates for zooming. */
  setPageZoom (zoom: number, center?: [number, number]): void {
    this.viewportOperations.setPageZoom(zoom, center);
  }

  /** Set the absolute translation of the canvas. @param targetTranslation X and Y translation amounts for the target. */
  setPageMove (targetTranslation: [number, number]): void {
    this.viewportOperations.setPageMove(targetTranslation);
  }

  /** Set the viewport zoom and pan range. @param range Viewport zoom and pan boundary. */
  setViewportRange (range: ViewportRange): void {
    this.viewportOperations.setViewportRange(range);
  }

  /** Restore the default viewport range. */
  resetViewportRange (): void {
    this.viewportOperations.resetViewportRange();
  }

  /**
   * Calculate the viewport scaling boundary and the range of translation that changes with scaling based on the bounding box and the expansion ratio.
   * @param box Bounding box of the reference pixel coordinate system
   * @param scale Bounding box expansion ratio, default or invalid value returns 1.
   * @param maxScaleOverride The maximum supported zoom level, with no default, is calculated to adapt to the viewport using the expanded bounding box.
   * @param minScaleOverride The minimum allowable zoom level, with the default value using the default minimum zoom level.
   */
  getViewportRangeByBox (box: Box2, scale = 1, maxScaleOverride?: number, minScaleOverride?: number): ViewportRange {
    return this.viewportOperations.getViewportRangeByBox(box, scale, maxScaleOverride, minScaleOverride);
  }

  /** Incrementally scale the view using the command. @param shift The incremental amount of the scaling relative to the current scale. @param center Optional pixel coordinates for the center of the scaling. */
  pageZoom (shift: number, center?: [number, number]): void {
    this.viewportOperations.pageZoom(shift, center);
  }

  /** Incrementally translate the view using the command. @param shift X, Y direction increment for translation. */
  pageMove (shift: [number, number]): void {
    this.viewportOperations.pageMove(shift);
  }

  /** Match the viewport to the bounding box or element set. @param param Adaptation target and offset configuration. */
  viewportFit (param?: ViewportFitParam): void {
    this.viewportOperations.viewportFit(param);
  }

  /** Convert the bounding box of the pixel coordinate system to the viewport coordinate system. @param box Bounding box of the pixel coordinate system. */
  getViewBoxByPixelBox (box: Box2): Box2 {
    return this.viewportOperations.getViewBoxByPixelBox(box);
  }

  /** Convert viewport bounding box to pixel coordinates. @param box viewport bounding box */
  getPixelBoxByViewBox (box: Box2): Box2 {
    return this.viewportOperations.getPixelBoxByViewBox(box);
  }

  /** Convert viewport coordinates to canvas pixel coordinates. @param viewPosition viewport coordinate point */
  getPixelPositionByViewPosition (viewPosition: Vector2): Vector2 {
    return this.viewportOperations.getPixelPositionByViewPosition(viewPosition);
  }

  /** Retrieve page configuration. */
  getPageConfig (): { safeAreaPreview: boolean; zoom: number; adsorption: boolean; asyncMode: boolean; translation: [number, number] } {
    return this.viewportOperations.getPageConfig();
  }

  /** Set page configuration by writing the zoom factor to the viewport and writing the rest of the switches to preferences. @param pageConfig Page switches and optional zoom values. */
  setPageConfig (pageConfig: { safeAreaPreview?: boolean; zoom?: number; adsorption?: boolean; asyncMode?: boolean }): void {
    this.viewportOperations.setPageConfig(pageConfig);
  }

  /** Align multiple elements in the specified manner; default to using the current selection. @param type Alignment method @param ids List of element IDs that are optional */
  makeItemAlign (type: AlignType, ids?: string[]): void {
    this.transformOperations.makeItemAlign(type, ids);
  }

  /** Distribute multiple elements in a specified direction at equal intervals; default to the current selection. @param type Distribution method. @param ids List of optional element IDs. */
  makeItemDistribute (type: DistributeType, ids?: string[]): void {
    this.transformOperations.makeItemDistribute(type, ids);
  }

  /** Assemble an independent scene from specified elements and generate screenshots. @param idInfo A single element ID or an ID list for the specified element. @param options Scene dimensions, output dimensions, screenshot time, and output style. */
  createScreenShotSceneByIds (idInfo: string | string[], options: ScreenshotOptions = {}): Promise<string | undefined> {
    return this.exportOperations.createScreenShotSceneByIds(idInfo, options);
  }

  /** Generate a screenshot of a specified element. @param idInfo A single element ID or an ID list for the specified element. @param options Scene dimensions, output dimensions, screenshot time, and output style. */
  generateScreenShot (idInfo: string | string[], options: ScreenshotOptions = {}): Promise<string | undefined> {
    return this.exportOperations.generateScreenShot(idInfo, options);
  }

  /** Generate a screenshot composed of board elements; return undefined if no valid board or sub-elements are available. @param id ID of the board element. */
  createScreenShotByFrame (id: string): Promise<string | undefined> {
    return this.exportOperations.createScreenShotByFrame(id);
  }

  /** Generate a screenshot of a single animation element; return undefined when the target type does not match. @param id ID of the animation element. */
  createScreenShotByEffects (id: string): Promise<string | undefined> {
    return this.exportOperations.createScreenShotByEffects(id);
  }

  /** Undo the latest historical record. */
  undo (): void {
    this.artis.history.undo();
  }

  /** Re-do the latest historical record. */
  redo (): void {
    this.artis.history.redo();
  }

  /** Check if cancellation is possible. */
  get canUndo (): boolean {
    return this.artis.history.canUndo();
  }

  /** Check if a redo is possible. */
  get canRedo (): boolean {
    return this.artis.history.canRedo();
  }

  /** Register a single HTML Card type. @param config Card type identifier and display configuration. */
  registerCardType (config: CardTypeConfig): boolean {
    return this.itemOperations.registerCardType(config);
  }

  /** Batch register HTML Card type. @param configs List of card type configurations. */
  registerCardTypes (configs: CardTypeConfig[]): number {
    return this.itemOperations.registerCardTypes(configs);
  }

  /** Unregister the specified HTML Card type. @param type Card type identifier */
  unregisterCardType (type: string): boolean {
    return this.itemOperations.unregisterCardType(type);
  }

  /** Retrieve all registered card types. */
  getRegisteredCardTypes (): CardTypeConfig[] {
    return this.itemOperations.getRegisteredCardTypes();
  }

  /** Check if a specified card type has been registered. @param type Card type identifier. */
  isCardTypeRegistered (type: string): boolean {
    return this.itemOperations.isCardTypeRegistered(type);
  }

  /** Select the text element and wait for Gizmo to be ready within a limited frame before entering the text editing mode.
   * @param itemId Element ID to be edited
   * @param selectAll Do you want to select all text after entering the editing mode?
   */
  openTextGizmo (itemId: string, selectAll = false): void {
    this.editingOperations.openTextGizmo(itemId, selectAll);
  }

  /** Close the text editing state. */
  closeTextGizmo (): void {
    this.editingOperations.closeTextGizmo();
  }

  /** Select all text being edited by the TextGizmo and focus the text input box. */
  selectAllText (): boolean {
    return this.editingOperations.selectAllText();
  }

  /** Apply the brush size after enabling the mask Gizmo; revert to 1 if the illegal size is too large. @param brushSize The initial pixel size of the brush. */
  openMaskGizmo (brushSize: number): void {
    this.editingOperations.openMaskGizmo(brushSize);
  }

  /** Close the mask Gizmo. */
  closeMaskGizmo (): void {
    this.editingOperations.closeMaskGizmo();
  }

  /** Clear Mask: Remove all pen strokes of the mask that have been drawn. */
  clearMaskGizmo (): void {
    this.editingOperations.clearMaskGizmo();
  }

  /** Set the mask Gizmo configuration (brush size / mask color / mask image etc.). @param config Mask configuration (brush size / mask color / mask image etc.). */
  setMaskGizmoConfig (config: Partial<MaskConfig>): void {
    this.editingOperations.setMaskGizmoConfig(config);
  }

  /** Set the mask Gizmo mode. @param mode Mask mode: brush paint / brush erase / marquee paint / marquee erase */
  setMaskGizmoMode (mode: 'paint' | 'erase' | 'box-paint' | 'box-erase'): void {
    this.editingOperations.setMaskGizmoMode(mode);
  }

  /**
   * Enable loading overlay (set ID to `elementId`, internal translation to `instanceId`).
   * @param id The ID of the element that needs to be displayed to show the loading hint.
   * @param options Text or image hints, as well as layout configuration. Artis loads and manages textures based on imageType or URL.
   * @returns When ready, complete; fallback to `fallbackText` on failure, rejection, or closure.
   */
  openLoadingGizmo (id: string, options?: LoadingTipsOptions): Promise<void> {
    return this.editingOperations.openLoadingGizmo(id, options);
  }

  /**
   * Update the current prompt or layout. Reuse the animation when adjusting the position, and do not re-enable the closed prompt.
   * @param id The ID of the element to update the loading indicator should be provided.
   * @param options The content or layout to be applied; retain the current prompt content when only the position/region is passed.
   */
  updateLoadingGizmo (id: string, options: LoadingTipsUpdate): Promise<void> {
    return this.editingOperations.updateLoadingGizmo(id, options);
  }

  /** Close the loading overlay for an element with the given ID. @param id The ID of the element displaying the loading overlay. */
  closeLoadingGizmo (id: string): void {
    this.editingOperations.closeLoadingGizmo(id);
  }

  /** Open the Image Cropper Gizmo. */
  openImageCutGizmo (): void {
    this.editingOperations.openImageCutGizmo();
  }

  /** Set the Gizmo to lock the aspect ratio of the image crop. @param lock Whether to lock the aspect ratio. */
  setImageCutGizmoLockScale (lock: boolean): void {
    this.editingOperations.setImageCutGizmoLockScale(lock);
  }

  /** Retrieve the current crop information (normalized crop box + element view box), delegate to `ImageCutGizmo.getCutInfo`. */
  getCutInfo (): { cutBox: Box2; itemBox: Box2 } | undefined {
    return this.editingOperations.getCutInfo();
  }

  /** Retrieve the normalized bounding box (min/max ∈ [0,1]), delegating to `ImageCutGizmo.getCutBox`. */
  getCutBox (): Box2 | undefined {
    return this.editingOperations.getCutBox();
  }

  /** Return the vertices of the bounding box in order. @param box The bounding box to be expanded. */
  getBoxCorners (box: Box2): Vector2[] {
    return this.transformOperations.getBoxCorners(box);
  }

  /** Set the normalized crop bounding box (input as normalized coordinates). Delegate to `ImageCutGizmo.setCutBox`. @param normalizeBox normalized crop bounding box */
  setCutBox (normalizeBox: Box2): void {
    this.editingOperations.setCutBox(normalizeBox);
  }

  /** Close the Image Cropping Gizmo. */
  closeImageCutGizmo (): void {
    this.editingOperations.closeImageCutGizmo();
  }

  /** Set the Gizmo to lock the image border expansion ratio. @param lock Whether to lock the aspect ratio of the border expansion. */
  setImageExpandGizmoLockScale (lock: boolean): void {
    this.editingOperations.setImageExpandGizmoLockScale(lock);
  }

  /** Get current expansion information (normalized expansion bounds + item view bounds), delegating to ImageExpandGizmo.getExpandInfo. */
  getExpandInfo (): { expandBox: Box2; itemBox: Box2 } | undefined {
    return this.editingOperations.getExpandInfo();
  }

  /** Get normalized expansion bounds relative to the item bounds, which may exceed [0,1], through ImageExpandGizmo.getExpandBox. */
  getExpandBox (): Box2 | undefined {
    return this.editingOperations.getExpandBox();
  }

  /** Set the normalized expand box (input as normalized coordinates). Delegate to `ImageExpandGizmo.setExpandBox`. @param normalizeBox normalized bounding box. */
  setExpandBox (normalizeBox: Box2): void {
    this.editingOperations.setExpandBox(normalizeBox);
  }

  /**
   * Manually collect a FPS monitoring and error snapshot message.
   * The collector used by manual (fps-drop / webgl-context-lost) collection is the same.
   * Do not trigger the automatic message, do not modify the health status, nor execute the upload. The message is handled by the caller.
   * @returns Live snapshot message
   */
  collectStatsReport (): Promise<StatsReport> {
    return this.artis.collectStatsReport();
  }
}
