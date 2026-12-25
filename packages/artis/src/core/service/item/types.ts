import type { RichTextItem, ArtisItem, BaseItem } from '../../item';
import type { LoadingTipPort } from '../../gizmo/loading-tip-controller';
import type { ElementIdentityStrategy } from '../../element-registry/element-identity-strategy';
import type { Box2, Composition, FrameManager, Player, Selection, VFXItem, Vector2, Vector3, spec } from '../../../shared';
import type { AssetManager, AssetType } from '../../asset';
import type { CommandMutation, CommandMutationSink } from '../../command/types';
import type { UserPreferencesManager } from '../../preferences';
import type { AnyArtisErrorInfo, ErrorPhase } from '../../quality/error-monitor/types';
import type { PerfMonitor } from '../../quality/perf-monitor';
import type { Renderer } from '../../renderer';
import type { RefreshAnimationBaseService } from '../../renderer/timeline';
import type { BaseStore } from '../../store';
import type {
  RichTextItemProperty,
  LoadingTips,
  GeometryStyle,
  ShapeItemProperty,
  PenItemProperty,
  AssetLoadResult,
  CardItemSchema,
  EffectsItemSchema,
  FrameItemSchema,
  GeneratorItemSchema,
  GroupItemSchema,
  ItemSchema,
  SpriteColorAdjustment,
  SpriteFrameAnimation,
  SpriteItemSchema,
  TextItemSchema,
  VideoItemSchema,
} from '../../types';
import type { ArtisWarningEventInfo, BaseArtisEvents, ItemErrorCreateEventInfo } from '../../types/artis-events';
import type { FrameService } from '../frame';
import type { InteractionService } from '../interaction';
import type { ViewService } from '../view';
import type { ItemCreatorService } from './item-creator-service';
import type { ItemMutationService } from './item-mutation-service';
import type { ResourceErrorDetails } from '../../types/resource-error';

/** @internal The failure of a single-element operation; the resource field is provided by the service that performs the actual request. */
export type ItemOperationFailure = {
  error: Error;
  /** Original rejection value; when present, associates the exception before normalization, including undefined. */
  reason?: unknown;
  itemId: string;
  resource?: ResourceErrorDetails;
  /** The published generic error event; true indicates that no snapshots are returned to the internal report port. */
  reported?: AnyArtisErrorInfo | true;
}

/** @internal Diagnostic channel for the current operation; asynchronous tasks must capture it when they start. */
export type ItemOperationFailureSink = (failure: ItemOperationFailure) => void

/** Loading options for image or video resources. */
export type ItemAssetLoadOptions = {
  /** Resource type, default is image. */
  assetType?: AssetType.IMAGE | AssetType.VIDEO;
  /** The complete color parameters for the image texture application, which are also used for matching reusable textures. */
  colorAdjustment?: SpriteColorAdjustment;
}

/** Image source option. */
export type SpriteSourceOptions = {
  /** Whether to restore to default color adjustments, prioritizing over `colorAdjustment`; by default, false. */
  clearColorAdjustment?: boolean;
  /** Incremental change with the current color parameter. */
  colorAdjustment?: Partial<SpriteColorAdjustment>;
}

/** Command record options for resource operations. */
export type ItemResourceMutationOptions = {
  /** Explicitly specify the mutation export; default export is captured when the mutation is not specified. @param mutation The submitted change */
  mutationSink?: (mutation: CommandMutation) => void;
}

/** @internal Perform an asynchronous validity check before submitting the resource. */
export type ItemAssetRequestOptions = {
  /** Allow submission when not specified. */
  shouldApply?: () => boolean;
}

/** @internal Set the strategy option for unified source transactions. */
export type ItemResourceReplacementOptions = ItemResourceMutationOptions & {
  /** The loading feedback policy is by default `always`; `none` is used for silent replacement of the current texture. */
  feedback?: 'always' | 'pending-only' | 'none';
  /** The complete color parameters for the new photo sticker application, using the current tinting when unspecified. */
  colorAdjustment?: SpriteColorAdjustment;
  /** When an import fails, should an error be thrown after a rollback, by default false. */
  throwOnError?: boolean;
  /** The success callback is set to write the color parameters back to the element attribute by default, with a default value of false. */
  commitColorAdjustment?: boolean;
}

/** @internal Load options for animation resources. */
export type EffectsAssetLoadOptions = ItemAssetRequestOptions & {
  /** Element name. */
  name: string;
  /** The dimensions of the player in the world space. */
  worldSize: [number, number];
  /** Whether to use the fade effect to converge to the main synthesis size, defaulting to false. */
  autoFit?: boolean;
}

/** @internal Load options for the Frame sub-scene. */
export type FrameAssetLoadOptions = ItemAssetRequestOptions & {
  /** Element ID for the sub-assembly. */
  compositionItemId: string;
  /** The dimensions of the player in the world space. */
  worldSize: [number, number];
}

/** @internal Create elements with normalized names, pixel transformations, Player transformations, and feedback text. */
export type ItemCreationOptions = {
  /** Element name. */
  name: string;
  /** Pixel coordinates. */
  pixelPosition: [number, number];
  /** Z-axis rotation angle, in degrees. */
  rotation: number;
  /** XY scaling in the pixel coordinate system. */
  scale: [number, number];
  /** Pixel width. */
  width: number;
  /** Pixel height. */
  height: number;
  /** The dimensions of the player in the world space. */
  worldSize: [number, number];
  /** Player's world-space position. */
  worldPosition: Vector3;
  /** The player rotates in the world space. */
  worldRotation: Vector3;
  /** Player world space scaling. */
  worldScale: Vector3;
  /** Content for the prompt when loading or waiting for additional resources. */
  loadingTips?: LoadingTips;
  /** Create failure message. */
  errorText?: string;
}

/** @internal The image creation options; sizeMode is set to fixed by default, and tinting is set to the default value. */
export type SpriteItemCreateOptions = ItemCreationOptions & Pick<SpriteItemSchema['property'], 'sizeMode' | 'colorAdjustment' | 'frameAnimation'> & {
  /** Image resource address; empty address is reserved for source replacement placeholder. */
  resourceUrl?: string;
}

/** @internal Create options for text; scale is derived from the actual layout dimensions of the text, and feedback is read from the property. */
export type TextItemCreateOptions = Omit<ItemCreationOptions, 'worldScale' | 'loadingTips' | 'errorText'> & {
  /** Text content, layout, colors, stroke, and feedback text. */
  property: TextItemSchema['property'];
}

/** @internal The video creation options; sizeMode is set to fixed by default, muted is set to true by default, and transparent is set to false by default. */
export type VideoItemCreateOptions = ItemCreationOptions & Pick<VideoItemSchema['property'], 'sizeMode' | 'muted' | 'transparent' | 'poster'> & {
  /** Video resource address; empty address is reserved for source replacement placeholder. */
  videoUrl?: string | null;
}

/** @internal Create options; children default to an empty array. */
export type GroupItemCreateOptions = ItemCreationOptions & Partial<Pick<GroupItemSchema['property'], 'children'>>

/** @internal Create options; the name is determined by `generatorType`, and a default image generator is created. */
export type GeneratorItemCreateOptions = Omit<ItemCreationOptions, 'name'> & Partial<Pick<GeneratorItemSchema['property'], 'generatorType'>>

/** @internal Create animation options; autoFit is the default false, and the background color is the default white. */
export type EffectsItemCreateOptions = ItemCreationOptions & Pick<EffectsItemSchema['property'], 'autoFit' | 'backgroundColor'> & {
  /** Path to animation resources; placeholder for empty address. */
  effectsUrl?: string;
}

/** @internal Create options for the canvas; children are undefined by default, and other layout parameters follow the Schema definition. */
export type FrameItemCreateOptions = ItemCreationOptions & Partial<Pick<FrameItemSchema['property'], 'layoutMode' | 'children' | 'autoLayoutConfig' | 'layoutInfos'>>

/** @internal The card creation options; cardType is set to an empty string by default. */
export type CardItemCreateOptions = ItemCreationOptions & Partial<Pick<CardItemSchema['property'], 'cardType' | 'autoHeight'>>

/** Initial positioning for new elements. */
export type ItemInitPositionOptions = {
  /** Arrange the pattern. */
  layout?: 'free' | 'row';
  /** Use line breaks. */
  wrapMode?: 'wrap' | 'nowrap';
  /** Line break threshold. */
  wrapThreshold?: number;
  /** List of IDs for elements not participating in layout. */
  excludeIds?: string[];
  /** Set line wrapping anchor. */
  rowAnchor?: Vector2;
  /** Set the line spacing to the paragraph's line height. */
  rowScale?: Vector2;
  /** Position offset. */
  shift?: number;
}

/**
 * @internal
 * Data dependencies of the ItemCreateService.
 */
export type ItemCreateServiceOptions = {
  store: BaseStore;
}

/**
 * @internal
 * Runtime dependencies of ItemPlaybackService.
 */
export type ItemPlaybackServiceOptions = {
  store: BaseStore;
  renderer: Renderer;
  /** Search for a Player element by ID. @param id The ID of the element. */
  findPlayerItemById: (id: string) => VFXItem | undefined;
}

/**
 * @internal
 * Elements use JSON-safe snapshots for element mutation comparisons.
 */
export type ItemMutationSnapshot = {
  property: Record<string, unknown>;
  parentId?: string;
  extension: Record<string, unknown>;
}

/**
 * @internal
 * The collaborator of the item writes into the internal port of the Command transaction.
 */
export type ItemMutationPort = {
  /** Capture the mutation export from the current async command. */
  captureSink: () => CommandMutationSink | undefined;
  /** Create a mutation snapshot for elements. @param itemIds Optional collection of element IDs. */
  snapshot: (itemIds?: readonly string[]) => Map<string, ItemMutationSnapshot>;
  /** Compare and record mutations. @param snapshots Snapshot before write @param sink Explicit command session export */
  recordDiff: (snapshots: Map<string, ItemMutationSnapshot>, sink?: CommandMutationSink) => void;
  /** Record the deletion of an element. @param id The ID of the element to be deleted. */
  recordDelete: (id: string) => void;
}

/** Base transformations and geometric properties that can be written in a single schema patch. */
export type ItemTransformPatch = Partial<{
  /** Target position. */
  position: [number, number];
  /** Rotate a 2D vector by an angle. */
  rotation: number;
  /** XY scale values. */
  scale: [number, number];
  /** Element width. */
  width: number;
  /** Element height. */
  height: number;
} & GeometryStyle & Pick<ShapeItemProperty, 'shape'> & Pick<PenItemProperty, 'path'>>

/**
 * @internal
 * Text properties that can be written by schema patch.
 */
export type ItemTextContentPatch = Partial<{
  text: string;
  fontSize: number;
  fontFamily: string;
  fontUrl: string;
  lineHeight: number;
  color: spec.vec4;
  fontWeight: spec.TextWeight;
  fontStyle: spec.FontStyle;
  textAlign: spec.TextAlignment;
  outlineColor: spec.vec4;
  outlineWidth: number;
  outlineEnabled: boolean;
  letterSpacing: number;
  width: number;
  height: number;
}>

/**
 * @internal
 * Write port of ItemSchemaPatchService
 */
export type ItemSchemaPatchServiceOptions = {
  updateCustomItem?: (id: string, patch: Record<string, unknown>) => boolean;
  updateItemLoadingTips: (id: string, tips?: LoadingTips) => void;
  /** On each asynchronous write, restore the failed and attribute changes from the previous batch. */
  withSchemaContext?: <T>(failure: ItemOperationFailureSink | undefined, mutation: CommandMutationSink | undefined, action: () => T) => T;
  /** Capture the failure of the current asynchronous operation. */
  captureFailureSink?: () => ItemOperationFailureSink | undefined;
  store: BaseStore;
  /** Update the error message. @param id Element ID @param text Error message */
  setItemErrorText?: (id: string, text?: string) => boolean;
  /** Update element transformation. @param id Element ID @param transform Transformation increment @param sink Associated mutation export */
  updateItemTransform: (id: string, transform: ItemTransformPatch, sink?: CommandMutationSink) => void;
  /** Update the image resources. @param id Element ID @param imageUrl Image URL */
  updateSpriteImage: (id: string, imageUrl: string) => Promise<void>;
  /**
   * Strictly replace the image source and clear the tint.
   * @param id Image element ID
   * @param imageUrl New image address
   * @param options Handle color adjustments options
   */
  replaceSpriteSource: (id: string, imageUrl: string, options?: SpriteSourceOptions) => Promise<void>;
  /** Strictly adjust the image tint. @param id The ID of the image element. @param adjustment The incremental value to be added to the current tint adjustment. */
  updateSpriteColorAdjustment: (id: string, adjustment: Partial<SpriteColorAdjustment>) => Promise<void>;
  updateSpriteFrameAnimation: (id: string, animation: SpriteFrameAnimation | undefined, sink?: CommandMutationSink) => void;
  /** Update video resources. @param id Element ID @param videoUrl Video URL */
  updateVideoSource: (id: string, videoUrl: string) => Promise<void>;
  /** Update the text attribute. @param id Element ID @param content Increment to the text attribute */
  updateTextContent: (id: string, content: ItemTextContentPatch) => Promise<void>;
  updateRichTextContent: (id: string, content: Partial<RichTextItemProperty>, sink?: CommandMutationSink) => Promise<void>;
}

/**
 * @internal
 * Minimum port for baseline animation refreshers.
 */
export type ItemAnimationRefreshPort = {
  /**
   * Create baseline animation for elements.
   * @param player Create an instance of the Player class.
   * @param item Element instance
   */
  refreshByItem (player: Player, item: VFXItem): void;
}

/** Restore snapshot of a fixed-width text box. */
export type ItemTextResizeSnapshot = {
  /** Scale factor. */
  scale: [number, number];
  /** height. */
  height: number;
  /** Set the font size. */
  fontSize: number;
  /** Line height. */
  lineHeight: number;
}

/**
 * @internal
 * Runtime dependencies of the ItemTransformService.
 */
export type ItemTransformServiceOptions = {
  store: BaseStore;
  renderer: Renderer;
  viewService: ViewService;
  interactionService: InteractionService;
  animationRefresher: ItemAnimationRefreshPort;
  /** Search for a Player element by ID. @param id The ID of the element. */
  findPlayerItemById: (id: string) => VFXItem | undefined;
  /** Synchronize element transformations. @param id Element ID */
  syncItemTransform: (id: string) => void;
  /** Get item Schema. @param id Item ID */
  getItemSchema: (id: string) => ItemSchema | undefined;
}

/**
 * @internal
 * Runtime dependencies of the ItemHierarchyService.
 */
export type ItemHierarchyServiceOptions = {
  releaseCustomItem?: (item: ArtisItem) => void;
  store: BaseStore;
  renderer: Renderer;
  frameManager: FrameManager;
  loadingTips: LoadingTipPort;
  assetManager: AssetManager;
  /** Search for a Player element by ID. @param id The ID of the element. */
  findPlayerItemById: (id: string) => VFXItem | undefined;
  /** @param id Player ID */
  toVfxItemId: (id: string) => string;
  /** Synchronize element transformations. @param id Element ID */
  syncItemTransform: (id: string) => void;
  /** Move elements into the Frame. @param itemIds IDs of the elements @param frameId ID of the Frame */
  moveItemsToFrame: (itemIds: string[], frameId: string) => void;
  /** Remove the elements from the Frame. @param itemIds IDs of the elements to be removed. */
  moveItemsOutOfFrame: (itemIds: string[]) => void;
  /** Use Frame Auto Layout. @param frameId Frame ID */
  applyFrameAutoLayout: (frameId: string) => void;
  /** Cancel an item's in-flight request. @param id Item ID */
  cancelPendingRequests: (id: string) => void;
  /** Unregister the element identity. @param id Element ID */
  unregisterIdentity: (id: string) => void;
  /** Return the current selection set. */
  getSelection: () => Selection | undefined;
  mutationPort: ItemMutationPort;
}

/**
 * @internal
 * The underlying resource port used by the ItemResourceService.
 */
export type ItemResourceAssetPort = {
  /**
   * Load image or video resources.
   * @param id Item ID
   * @param url Get the resource address.
   * @param options Load and submit options.
   */
  loadItemAsset (
    id: string,
    url: string,
    options?: ItemAssetLoadOptions & ItemAssetRequestOptions,
  ): Promise<AssetLoadResult>;
  /**
   * Switch the image resource.
   * @param id Item ID
   * @param imageUrl The image address.
   * @param options Coloring and submission options
   */
  updateSpriteImage (id: string, imageUrl: string, options?: Pick<ItemAssetLoadOptions, 'colorAdjustment'> & ItemAssetRequestOptions): Promise<boolean>;
  /**
   * Switch to the video resource.
   * @param id Item ID
   * @param videoUrl The video address.
   * @param options Commit options
   */
  switchVideoAsset (id: string, videoUrl: string, options?: ItemAssetRequestOptions): Promise<boolean>;
  /**
   * Load animation resources.
   * @param id Item ID
   * @param effects "Animate address or scene"
   * @param options Load animations and submit options.
   */
  loadEffectsAsset (
    id: string,
    effects: string | spec.JSONScene,
    options: EffectsAssetLoadOptions,
  ): Promise<void>;
  /**
   * Load the child scene of the Frame.
   * @param id "Frame element ID"
   * @param scene Frame subscene
   * @param options Load and submit options for sub-synthesis.
   */
  loadFrameAsset (
    id: string,
    scene: spec.JSONScene,
    options: FrameAssetLoadOptions,
  ): Promise<VFXItem | undefined>;
}

/**
 * @internal
 * Runtime dependencies of the ItemResourceService.
 */
export type ItemResourceServiceOptions = {
  /** Capture the failure of the current asynchronous operation. */
  captureFailureSink?: () => ItemOperationFailureSink | undefined;
  store: BaseStore;
  renderer: Renderer;
  /** Get the current resource manager. */
  getAssetManager: () => AssetManager;
  interactionService: InteractionService;
  loadingTips: LoadingTipPort;
  animationRefresher: ItemAnimationRefreshPort;
  assetPort: ItemResourceAssetPort;
  /** Search for a Player element by ID. @param id The ID of the element. */
  findPlayerItemById: (id: string) => VFXItem | undefined;
  /** Synchronize all runtime items. */
  syncAllItemsFromPlayer: () => void;
  /** Set the dimensions to the current element's resources. @param id Element ID */
  applyAutoSizeByElementAsset: (id: string) => void;
  /** Report resource error. @param error Resource error @param commandId Command ID */
  emitResourceError: (error: Error, commandId: string) => AnyArtisErrorInfo | void;
  /** The event is fired when an element creation fails. @param info The payload of the creation failure event. */
  emitItemErrorCreate?: (info: ItemErrorCreateEventInfo) => void;
  /** Get the performance monitor. */
  getPerfMonitor: () => PerfMonitor | undefined;
  mutationPort: ItemMutationPort;
}

/**
 * @internal
 * Field for updateable video content.
 */
export type ItemVideoContentPatch = Partial<{
  videoUrl: string;
  muted: boolean;
  transparent: boolean;
  playbackRate: number;
  volume: number;
}>

/**
 * @internal
 * Data and cross-domain capabilities of the ItemTextService.
 */
export type ItemTextServiceHost = {
  /** Load fonts before resolving resource references, without modifying the font attributes. */
  resolveResource?: (reference: string) => string;
  /** Publish a generic error for current font operation. */
  emitResourceError?: (error: Error, commandId: string) => AnyArtisErrorInfo | void;
  /** Capture the failure of the current asynchronous operation. */
  captureFailureSink?: () => ItemOperationFailureSink | undefined;
  /** Load the entry point of the host customization using an open font. @param fontURL The URL of the font resource. @param fontFamily The name of the font. */
  loadFontFamily: (fontURL: string, fontFamily: string) => Promise<void>;
  /** fontLoadMaxAttempts is used. */
  fontLoadMaxAttempts: number;
  /** store depends. */
  store: BaseStore;
  /** findPlayerItemById depends on. @param id ID of the element. */
  findPlayerItemById: (id: string) => VFXItem | undefined;
  /** The renderer is used. */
  renderer: Renderer;
  /** emitWarning dependency. @param info Event payload */
  emitWarning: (info: Omit<ArtisWarningEventInfo, 'timestamp'>) => void;
  /** emit dependency. @param event Event name @param args Parameters matching the entry-point contract */
  emit?: (<K extends keyof BaseArtisEvents>(event: K, ...args: BaseArtisEvents[K]) => void) | undefined;
  /** snapshotItemMutations dependency. @param itemIds Item IDs */
  snapshotItemMutations: (itemIds?: readonly string[]) => Map<string, ItemMutationSnapshot>;
  /** recordItemMutationDiff depends on. @param snapshots Snapshots of the modified element before the mutation @param sink The mutation export belonging to the command */
  recordItemMutationDiff: (snapshots: Map<string, ItemMutationSnapshot>, sink?: CommandMutationSink) => void;
}

/**
 * @internal
 * Data and cross-domain capabilities of the ItemCreationCoordinator
 */
export type ItemCreationCoordinatorHost = {
  createCustomItem?: (schema: ItemSchema, id: string, options: Omit<ItemCreationOptions, 'name'>) => { artisItem: ArtisItem; resourcePromise?: Promise<void> } | undefined;
  /** The `captureMutationSink` depends on. */
  captureMutationSink: () => CommandMutationSink | undefined;
  /** use composition. */
  composition: Composition;
  /** identityStrategy dependency. */
  identityStrategy: ElementIdentityStrategy;
  /** The `fallbackSize` is dependent. */
  fallbackSize: [number, number];
  /** emitWarning dependency. @param info Event payload */
  emitWarning: (info: Omit<ArtisWarningEventInfo, 'timestamp'>) => void;
  /** interactionService is used. */
  interactionService: InteractionService;
  /** The `emitError` method depends on this. @param error The original error @param phase The current lifecycle phase @param ctx The error context */
  emitError: (error: unknown, phase: ErrorPhase, ctx?: { gizmoType?: string; commandId?: string; methodName?: string }) => AnyArtisErrorInfo;
  /** The `creatorService` is used. */
  creatorService: ItemCreatorService;
  /** updateTextContent dependency. @param id Item ID @param content Text properties to update */
  updateTextContent: (id: string, content: Partial<{ text: string; fontSize: number; fontFamily: string; fontUrl: string; lineHeight: number; color: spec.vec4; fontWeight: spec.TextWeight; fontStyle: spec.FontStyle; textAlign: spec.TextAlignment; outlineColor: spec.vec4; outlineWidth: number; outlineEnabled: boolean; letterSpacing: number; width: number; height: number }>) => Promise<void>;
  prepareRichTextFont: (item: RichTextItem) => Promise<void>;
  /** Set the layer order of the newly created element and refresh the canvas. */
  refreshLayers: () => void;
  /** recordMutation depends on. @param mutation the submitted change @param sink the mutation export of the command */
  recordMutation: (mutation: CommandMutation, sink?: CommandMutationSink) => void;
  /** snapshotItemMutations dependency. @param itemIds Item IDs */
  snapshotItemMutations: (itemIds?: readonly string[]) => Map<string, ItemMutationSnapshot>;
  /** recordItemMutationDiff depends on. @param snapshots Snapshots of the modified element before the mutation @param sink The mutation export belonging to the command */
  recordItemMutationDiff: (snapshots: Map<string, ItemMutationSnapshot>, sink?: CommandMutationSink) => void;
}

/**
 * @internal
 * Data and cross-domain capabilities of ItemLayoutService.
 */
export type ItemLayoutServiceHost = {
  /** store depends. */
  store: BaseStore;
  /** getPixelBox depends on. @param id Element ID */
  getPixelBox: (id: string) => Box2;
  /** getArtisItem depends on. @param id ID of the element. */
  getArtisItem: (id: string) => ArtisItem | undefined;
  /** moveItem dependency. @param id Item ID @param deltaPixel Pixel movement delta */
  moveItem: (id: string, deltaPixel: [number, number]) => void;
  /** viewService depends on. */
  viewService: ViewService;
  /** interactionService is used. */
  interactionService: InteractionService;
  /** snapshotItemMutations dependency. @param itemIds Item IDs */
  snapshotItemMutations: (itemIds?: readonly string[]) => Map<string, ItemMutationSnapshot>;
  /** The `frameService` is used. */
  frameService: FrameService;
  /** recordItemMutationDiff depends on. @param snapshots Snapshots of the modified element before the mutation @param sink The mutation export belonging to the command */
  recordItemMutationDiff: (snapshots: Map<string, ItemMutationSnapshot>, sink?: CommandMutationSink) => void;
}

/**
 * @internal
 * Data and cross-domain capabilities of the ItemMutationService.
 */
export type ItemMutationServiceHost = {
  /** store depends. */
  store: BaseStore;
}

/**
 * @internal
 * Create the assembly port for createItemRuntimeServices.
 */
export type CreateItemRuntimeServicesHost = {
  releaseCustomItems: (items: readonly ArtisItem[]) => void;
  /** Capture the failure of the current asynchronous operation. */
  captureFailureSink?: () => ItemOperationFailureSink | undefined;

  /** findPlayerItemById assembles dependencies. @param id Element ID */
  findPlayerItemById: (id: string) => VFXItem | undefined;
  /** animBaseRefresher assembles dependencies. */
  animBaseRefresher: RefreshAnimationBaseService;
  /** toVfxItemId Assembles dependencies. @param id Element ID */
  toVfxItemId: (id: string) => string;
  /** syncAllItemsFromPlayer Assembles dependencies. */
  syncAllItemsFromPlayer: () => void;
  /** applyAutoSizeByElementAsset assembles dependencies. @param id Element ID */
  applyAutoSizeByElementAsset: (id: string) => void;
  /** emitResourceError assembly dependency. @param error Original exception @param commandId Domain parameters corresponding to commandId */
  emitResourceError: (error: Error, commandId: string) => AnyArtisErrorInfo | void;
  /** emitItemErrorCreate assembly dependency. @param info Creation-failure event payload */
  emitItemErrorCreate: (info: ItemErrorCreateEventInfo) => void;
  /** assemble dependencies for getPerfMonitor */
  getPerfMonitor: () => PerfMonitor | undefined;
  /** createMutationPort assembly dependency. */
  createMutationPort: () => ItemMutationPort;
  /** Assembles dependencies for syncItemTransform. @param id Element ID */
  syncItemTransform: (id: string) => void;
  /** moveItemsToFrame Assembles dependencies. @param itemIds List of element IDs @param frameId ID of the target canvas @param sink Mutation export belonging to the command */
  moveItemsToFrame: (itemIds: string[], frameId: string, sink?: CommandMutationSink) => void;
  /** moveItemsOutOfFrame Assembles dependencies. @param itemIds List of element IDs. */
  moveItemsOutOfFrame: (itemIds: string[]) => void;
  /** Assemble dependencies for the frameService. */
  frameService: FrameService;
  /** cancelPendingRequests is responsible for managing dependencies. @param id The ID of the element. */
  cancelPendingRequests: (id: string) => void;
  /** getSelection assembly dependency. */
  getSelection: () => Selection | undefined;
}

/**
 * @internal
 * Configuration for dependency injection of the ItemService.
 */
export type ItemServiceOptions = {
    renderer: Renderer;
    viewService: ViewService;
    store: BaseStore;
    assetManager: AssetManager;
    userPreferences: UserPreferencesManager;
    interactionService: InteractionService;
    frameManager: FrameManager;
    /** The element identity strategy (based on a unified ID baseline and translation mapping) is injected by `BaseArtis.createIdentityStrategy`. */
    identityStrategy: ElementIdentityStrategy;
    loadingTips: LoadingTipPort;
    /** The size 0 padding [width, height] is used as the fallback size, with a default of 1024x1024. If 0 is explicitly set, the fallback size is used and a warning is emitted. */
    fallbackSize?: [number, number];
    /** The maximum number of attempts to load the font, including the first load, is set to 3 by default. */
    fontLoadMaxAttempts?: number;
    /** Convert a real resource address to a preview resource address.
     * @param url The real image resource address.
     */
    previewResourceResolver?: (url: string) => string | Promise<string>;
  }

/**
 * @internal
 * Data and cross-domain capabilities of the ItemContentService.
 */
export type ItemContentServiceHost = {
  /** store depends. */
  store: BaseStore;
  /** mutationService dependency. */
  mutationService: ItemMutationService;
  /** removeItem depends on this. @param id ID of the element */
  removeItem: (id: string) => void;
  /** createItemCore depends on. @param info Event payload @param options Current operation configuration */
  createItemCore: (info: ItemSchema, options?: { goto?: boolean }) => { id: string; resourcePromise?: Promise<void> };
  /** getArtisItem depends on. @param id ID of the element. */
  getArtisItem: (id: string) => ArtisItem | undefined;
  /** moveItemsToFrame dependency. @param itemIds Item IDs @param frameId Target artboard ID @param sink Owning command's mutation channel */
  moveItemsToFrame: (itemIds: string[], frameId: string, sink?: CommandMutationSink) => void;
  /** findPlayerItemById depends on. @param id ID of the element. */
  findPlayerItemById: (id: string) => VFXItem | undefined;
}

/** Create a generator media element with coverage of the generated result attribute parameters. */
export type GeneratorMediaOverrides = {
  /** The media element name is overwritten by the value. */
  name?: string;
  /** Set the extended attribute value of the converted media element. */
  extension?: Record<string, unknown>;
}

/**
 * @internal
 * Structured generator-conversion result; resource tasks let command completion track readiness so resource failures cannot become false successes.
 */
export type GeneratorResourceConversion = {
  /** The ID of the converted element. */
  id?: string;
  /** The resource loading task for the converted element. */
  resourcePromise?: Promise<void>;
}

/** Custom elements inherit from the built-in Identity, Command, History, and Schema pipelines. Resources are held by adapters. */
export type ItemAdapter<T extends BaseItem = BaseItem> = {
  /** Create models and nodes that are attached to composition; apply initial transformations and identities to services. */
  create: (schema: ReturnType<T['toSchema']>, composition: Composition) => {
    item: T;
    playerItem: VFXItem;
    resourcePromise?: Promise<void>;
  };
  /** Read custom models from runtime nodes; schema stores domain data during saving. */
  read: (playerItem: VFXItem, schema?: ReturnType<T['toSchema']>) => T | undefined;
  /** After the model attribute is written, the change is projected to runtime; it is also used for undo and redo. */
  update: (item: T, playerItem: VFXItem | undefined) => void;
  /** Save the runtime projection; the full domain schema is written to metadata by the generic serializer. */
  serialize: (item: T, playerItem: VFXItem | undefined) => {
    item: spec.VFXItemData;
    components: spec.ComponentData[];
  };
  /** Release adapter-exclusive resources; Player nodes are released by the generic lifecycle. */
  dispose?: (item: T, playerItem: VFXItem | undefined) => void;
};
