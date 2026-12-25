import type { LoadingTips } from '../../types/item-property';
import type { ElementIdentityStrategy } from '../../element-registry/element-identity-strategy';
import {
  SpriteComponent,
  getItemViewTransform,
  RichTextComponent,
  getPlayerItemById,
  spec,
} from '../../../shared';
import type {
  Vector2,
  Box2,
  FrameManager,
  LayoutInfo,
  Matrix3,
  Selection,
  VFXItem,
} from '../../../shared';
import { AssetType } from '../../asset';
import type { AssetManager } from '../../asset';
import { readArtisItemSchema } from '../../scene-io';
import type { CommandMutation, CommandMutationSink } from '../../command/types';
import { ArtisItemType, isRichTextItem } from '../../item';
import type { RichTextItem, ArtisItem, ArtisItemMap } from '../../item';
import { applySpriteFrameAnimation } from '../../item/sprite-item';
import { syncItemVisibilityToPlayer } from '../../item/item-visibility';
import { deepClone, isEqual } from '../../../utils/common-utils';
import { assertRichTextLayout, getRichTextOptions, readRichTextLayout } from '../../item/rich-text-item';
import type { AnyArtisErrorInfo, ErrorPhase } from '../../quality/error-monitor/types';
import type { PerfMonitor } from '../../quality/perf-monitor';
import type { Renderer } from '../../renderer';
import { RefreshAnimationBaseService } from '../../renderer/timeline';
import type { BaseStore } from '../../store';
import type {
  AssetLoadResult,
  GeneratorType,
  ItemErrorCreateEventInfo,
  ItemInitPositionNode,
  ItemInitPositionResult,
  ItemSchema,
  PageAutoLayoutParam,
  RichTextItemProperty,
  SpriteFrameAnimation,
  SpriteColorAdjustment,
} from '../../types';
import type { BaseArtisEvents } from '../../types/artis-events';
import { FrameService } from '../frame';
import type { InteractionService } from '../interaction';
import type { ViewService } from '../view';
import { createItemRuntimeServices } from './create-item-runtime-services';
import type { ItemAssetService } from './item-asset-service';
import { ItemContentService } from './item-content-service';
import { ItemCreateService } from './item-create-service';
import { ItemCreationCoordinator } from './item-creation-coordinator';
import type { ItemCreatorService } from './item-creator-service';
import { ItemDiagnosticsService } from './item-diagnostics-service';
import type { ItemHierarchyService } from './item-hierarchy-service';
import { ItemLayoutService } from './item-layout-service';
import { ItemMutationService } from './item-mutation-service';
import { ItemPlaybackService } from './item-playback-service';
import type { MediaPlaybackInput } from './item-playback-service';
import { ItemQueryService } from './item-query-service';
import type { ItemResourceService } from './item-resource-service';
import { ItemSchemaPatchService } from './item-schema-patch-service';
import type { ItemSyncService } from './item-sync-service';
import { ItemTextService } from './item-text-service';
import { ItemTransformService } from './item-transform-service';
import type {
  ItemAdapter,
  ItemAssetLoadOptions,
  ItemInitPositionOptions,
  ItemOperationFailureSink,
  ItemMutationPort,
  ItemResourceMutationOptions,
  ItemServiceOptions,
  ItemTextResizeSnapshot,
  ItemTransformPatch,
  GeneratorMediaOverrides,
  GeneratorResourceConversion,
  SpriteSourceOptions,
} from './types';
const DEFAULT_FONT_LOAD_MAX_ATTEMPTS = 3;

/** Provide a unified service entry point for creating, editing, managing, and synchronizing resources. */
export class ItemService {
  private readonly itemAdapters = new Map<string, ItemAdapter>();
  private readonly releasedCustomItems = new WeakSet<ArtisItem>();
  private _diagnosticsService?: ItemDiagnosticsService;

  private _contentService?: ItemContentService;

  private _textService?: ItemTextService;

  private _creationCoordinator?: ItemCreationCoordinator;

  private _layoutService?: ItemLayoutService;

  private _mutationService?: ItemMutationService;

  private store: BaseStore;
  private renderer: Renderer;
  private viewService: ViewService;
  private selection?: Selection;
  private _interactionService: InteractionService;
  private frameService: FrameService;
  private frameManager: FrameManager;
  /** @internal The element identity policy (based on a unified ID baseline and translation mapping, provided by the BaseArtis factory) */
  private identityStrategy: ElementIdentityStrategy;
  /** @internal The resource manager (auto-reduce when elements are bound to the entry's native dimensions) */
  private readonly assetManager: AssetManager;
  /** @internal The performance monitor is enabled (via `enablePerfMonitor` or `options.perf` when injected, and undefined when not injected). */
  private perfMonitor?: PerfMonitor;
  /** The maximum number of attempts to load the font during a single font setting attempt (including the initial load). */
  private readonly fontLoadMaxAttempts: number;
  /** Refresh GE animation baselines after editing so animated items do not snap back during editor playback; see the service comment. */
  private readonly animBaseRefresher = new RefreshAnimationBaseService();
  /** Create initial positions for authors. */
  private readonly createService: ItemCreateService;
  /** The author of the single-element playback control. */
  private readonly playbackService: ItemPlaybackService;
  /** Collaborator for pixel transformations and bounding box queries. */
  private readonly transformService: ItemTransformService;
  /** Query with attribute routing for schema. */
  private readonly pendingSchemaPatches = new Set<Promise<string[]>>();
  private readonly schemaPatchService: ItemSchemaPatchService;
  /** Loading resources, source switching transactions, and runtime collaborators. */
  private readonly resourceService: ItemResourceService;
  /** Group/Frame hierarchy and delete author of the transaction. */
  private readonly hierarchyService: ItemHierarchyService;
  /** Read-only query for collaborators; ItemService forwards the request. */
  private readonly queryService: ItemQueryService;
  /**
   * @internal The size 0 covers the entire dimensions ([width, height], default 1024x1024).
   * When an external caller explicitly passes a width or height of 0, the component should continue to create and emit a warning. This can be handled by the host.
   * {@link setFallbackSize} options affect only createItemCore entry-point calculations, preserving existing auto/effects placeholder semantics.
   */
  private fallbackSize: [number, number] = [1024, 1024];

  /** @internal Create child services. */
  readonly creatorService: ItemCreatorService;
  /** @internal Load resource sub-service */
  readonly assetService: ItemAssetService;
  /** @internal Data synchronization sub-service */
  readonly syncService: ItemSyncService;

  /** Register an adapter for external elements; register before `run`. Type declarations are extended through `ArtisItemMap`. */
  registerItemAdapter<K extends keyof ArtisItemMap> (type: K, adapter: ItemAdapter<ArtisItemMap[K]>): void {
    if (Object.values(ArtisItemType).some(value => value === type)) {
      throw new Error(`Cannot register an adapter for built-in item type: ${type}`);
    }
    if (this.itemAdapters.has(type)) {
      throw new Error(`Item adapter already registered: ${type}`);
    }
    this.itemAdapters.set(type, adapter as unknown as ItemAdapter);
  }

  /** @internal Restore the model from an external node, prioritizing the distribution of persistent data based on the registered type. */
  readCustomItem (playerItem: VFXItem): ArtisItem | undefined {
    const schema = readArtisItemSchema(playerItem, new Set(this.itemAdapters.keys()));
    const adapters = schema ? [this.itemAdapters.get(schema.type)] : this.itemAdapters.values();

    for (const adapter of adapters) {
      const item = adapter?.read(playerItem, schema);

      if (item) {
        item.vfxItemId = playerItem.getInstanceId();
        item.id = this.identityStrategy.resolveItemId(item.id, playerItem);

        return item as ArtisItem;
      }
    }
  }

  /** @internal Update registered elements, leveraging the mutation and render submission commands. */
  updateCustomItem (id: string, patch: Record<string, unknown>): boolean {
    const item = this.getArtisItem(id);
    const adapter = item && this.itemAdapters.get(item.type);

    if (!item || !adapter) { return false; }
    const changed = Object.keys(patch).filter(key => !isEqual(Reflect.get(item.property, key), patch[key]));

    if (changed.length === 0) { return true; }
    const previous = deepClone(item.property);

    Object.assign(item.property, deepClone(patch));
    try {
      adapter.update(item, this.findPlayerItemById(id));
    } catch (error) {
      for (const key of changed) {
        if (Object.hasOwn(previous, key)) { Reflect.set(item.property, key, Reflect.get(previous, key)); } else { Reflect.deleteProperty(item.property, key); }
      }
      throw error;
    }
    this.recordItemPropertyMutation(id, changed);
    this.renderer.gotoEdit();

    return true;
  }

  /** @internal Serialize the Player projection for registered elements. */
  serializeCustomItem (item: ArtisItem) {
    return this.itemAdapters.get(item.type)?.serialize(item, this.findPlayerItemById(item.id));
  }

  /** @internal Remove, switch to scene, and destroy adapter to release shared resources. */
  releaseCustomItems (items: readonly ArtisItem[] = this.store.items): void {
    const errors: unknown[] = [];

    for (const item of items) {
      if (this.releasedCustomItems.has(item)) { continue; }
      this.releasedCustomItems.add(item);
      try { this.itemAdapters.get(item.type)?.dispose?.(item, this.findPlayerItemById(item.id)); } catch (error) { errors.push(error); }
    }
    if (errors.length) { throw new AggregateError(errors, 'Custom item resource disposal failed.'); }
  }

  /** Use demand-driven assembly for ItemDiagnosticsService. */
  private get diagnosticsService (): ItemDiagnosticsService {
    return this._diagnosticsService ??= new ItemDiagnosticsService();
  }
  /** Use demand-driven assembly for ItemContentService. */
  private get contentService (): ItemContentService {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- Getter ports must read the original host's current service.
    const owner = this;

    return this._contentService ??= new ItemContentService({
      /** Read the data source of the element.  */
      get store () {
        return owner.store;
      },
      /** Read the command history service.  */
      get mutationService () {
        return owner.mutationService;
      },
      /** Delete the model, runtime state, and associated resources. @param args Consistent with the entry contract parameters. */
      removeItem: (...args) => {
        owner.removeItem(...args);
      },
      /** Create a process submission model and runtime state based on the current element. @param args Consistent with the entry contract parameters. */
      createItemCore: (...args) => owner.createItemCore(...args),
      /** From the current Store by querying the edit model by element ID. @param args Consistent parameters with the entry contract. */
      getArtisItem: (...args) => owner.getArtisItem(...args),
      /** Move the element to the target canvas and synchronize the hierarchy. @param args Consistent parameters with the entry contract. */
      moveItemsToFrame: (...args) => {
        owner.moveItemsToFrame(...args);
      },
      /** Query the corresponding element in the current Player based on the identity policy. @param args Consistent parameters with the entry contract. */
      findPlayerItemById: (...args) => owner.findPlayerItemById(...args),
    });
  }
  /** Use demand-driven ItemTextService. */
  private get textService (): ItemTextService {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- Getter ports must read the original host's current service.
    const owner = this;

    return this._textService ??= new ItemTextService({
      resolveResource: reference => owner.assetManager.resolveResource(reference),
      captureFailureSink: () => owner.diagnosticsService.captureFailureSink(),
      emitResourceError: (...args) => owner.emitResourceError(...args),
      /** Load the entry point publicly to retain host font customization capabilities. @param url Font resource address @param family Font name */
      loadFontFamily: (url, family) => owner.loadFontFamily(url, family),
      /** Read the maximum number of attempts to load a font. */
      get fontLoadMaxAttempts () {
        return owner.fontLoadMaxAttempts;
      },
      /** Read the data source of the element.  */
      get store () {
        return owner.store;
      },
      /** Query the corresponding element in the current Player based on the identity policy. @param args Consistent parameters with the entry contract. */
      findPlayerItemById: (...args) => owner.findPlayerItemById(...args),
      /** Read the rendering service.  */
      get renderer () {
        return owner.renderer;
      },
      /** Report issues via a unified event export that is compatible with the entry contract. @param args Parameters consistent with the entry contract. */
      emitWarning: (...args) => {
        owner.diagnosticsService.emitWarning(...args);
      },
      /** Read the current event export.  */
      get emit () {
        return owner.diagnosticsService.emitter;
      },
      /** Copy element attributes, hierarchy, and extensions before modifying. @param args Consistent with the entry contract parameters. */
      snapshotItemMutations: (...args) => owner.mutationService.snapshotItemMutations(...args),
      /** Write the difference between the current model and the original snapshot to the corresponding command. @param args Consistent parameters with the entry contract. */
      recordItemMutationDiff: (...args) => {
        owner.mutationService.recordItemMutationDiff(...args);
      },
    });
  }
  /** Use ItemCreationCoordinator as needed. */
  private get creationCoordinator (): ItemCreationCoordinator {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- Getter ports must read the original host's current service.
    const owner = this;

    return this._creationCoordinator ??= new ItemCreationCoordinator({
      /** Capture the command record associated with the asynchronous operation. @param args Consistent parameters with the entry contract. */
      captureMutationSink: (...args) => owner.mutationService.captureMutationSink(...args),
      /** Read the current main synthesis.  */
      get composition () {
        return owner.composition;
      },
      /** Read the element identity mapping strategy.  */
      get identityStrategy () {
        return owner.identityStrategy;
      },
      /** Read the zero-size padding configuration of the element.  */
      get fallbackSize () {
        return owner.fallbackSize;
      },
      /** Report issues via a unified event export that is compatible with the entry contract. @param args Parameters consistent with the entry contract. */
      emitWarning: (...args) => {
        owner.diagnosticsService.emitWarning(...args);
      },
      /** Read the coordinate conversion service.  */
      get interactionService () {
        return owner.interactionService;
      },
      /** Generate and publish a unified error payload. @param args Consistent with the entry contract parameters. */
      emitError: (...args) => owner.emitError(...args),
      /** Read from the underlying element to create a service.  */
      get creatorService () {
        return owner.creatorService;
      },
      /** Commit text properties and asynchronously synchronize fonts/rendering components. @param args Parameters matching the entry-point contract */
      createCustomItem: (info, id, options) => owner.creatorService.createCustomItem(owner.itemAdapters.get(info.type), info, id, options),
      updateTextContent: (...args) => owner.updateTextContent(...args),
      prepareRichTextFont: item => owner.prepareRichTextFont(item),
      /** Set the layer order of the newly created element and refresh the canvas. */
      refreshLayers: () => {
        owner.renderer.gotoEdit(undefined, owner.store.items);
      },
      /** Record successful element changes. @param args Consistent parameters with the entry contract. */
      recordMutation: (...args) => {
        owner.mutationService.recordMutation(...args);
      },
      /** Copy element attributes, hierarchy, and extensions before modifying. @param args Consistent with the entry contract parameters. */
      snapshotItemMutations: (...args) => owner.mutationService.snapshotItemMutations(...args),
      /** Write the difference between the current model and the original snapshot to the corresponding command. @param args Consistent parameters with the entry contract. */
      recordItemMutationDiff: (...args) => {
        owner.mutationService.recordItemMutationDiff(...args);
      },
    });
  }
  /** Use ItemLayoutService as needed. */
  private get layoutService (): ItemLayoutService {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- Getter ports must read the original host's current service.
    const owner = this;

    return this._layoutService ??= new ItemLayoutService({
      /** Read the data source of the element.  */
      get store () {
        return owner.store;
      },
      /** Read the bounding box of an element in pixel coordinates on the canvas. @param args Consistent parameters with the entry contract. */
      getPixelBox: (...args) => owner.getPixelBox(...args),
      /** From the current Store by querying the edit model by element ID. @param args Consistent parameters with the entry contract. */
      getArtisItem: (...args) => owner.getArtisItem(...args),
      /** Apply the element's movement increment based on pixel coordinates. @param args Consistent with the entry contract parameters. */
      moveItem: (...args) => {
        owner.moveItem(...args);
      },
      /** Read the viewport service.  */
      get viewService () {
        return owner.viewService;
      },
      /** Read the coordinate conversion service.  */
      get interactionService () {
        return owner.interactionService;
      },
      /** Copy element attributes, hierarchy, and extensions before modifying. @param args Consistent with the entry contract parameters. */
      snapshotItemMutations: (...args) => owner.mutationService.snapshotItemMutations(...args),
      /** Read the drawing board service.  */
      get frameService () {
        return owner.frameService;
      },
      /** Write the difference between the current model and the original snapshot to the corresponding command. @param args Consistent parameters with the entry contract. */
      recordItemMutationDiff: (...args) => {
        owner.mutationService.recordItemMutationDiff(...args);
      },
    });
  }
  /** Use ItemMutationService as needed. */
  private get mutationService (): ItemMutationService {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- Getter ports must read the original host's current service.
    const owner = this;

    return this._mutationService ??= new ItemMutationService({
      /** Read the data source of the element.  */
      get store () {
        return owner.store;
      },
    });
  }

  /**
   * @internal
   * Initialize each child service and inject cross-service dependency callbacks.
   * selection is only available after the GizmoManager is assembled, so it is not constructed with an argument.
   * The `{@link setSelection}` method is called after the assembly and is used to fill in the selection (which is then propagated to the `ItemSyncService`).
   * @param options Construct the options.
   * Assembled by BaseArtis.
   */
  constructor (options: ItemServiceOptions) {
    this.renderer = options.renderer;
    this.viewService = options.viewService;
    this.store = options.store;
    this._interactionService = options.interactionService;
    this.frameManager = options.frameManager;
    this.assetManager = options.assetManager;
    if (options.fallbackSize) {
      this.setFallbackSize(options.fallbackSize);
    }
    const configuredFontLoadMaxAttempts = options.fontLoadMaxAttempts;

    this.fontLoadMaxAttempts = typeof configuredFontLoadMaxAttempts === 'number' && Number.isFinite(configuredFontLoadMaxAttempts)
      ? Math.max(1, Math.floor(configuredFontLoadMaxAttempts))
      : DEFAULT_FONT_LOAD_MAX_ATTEMPTS;
    // The element identity policy (based on a unified ID baseline and translation mapping), provided by the BaseArtis factory.
    // Inject the real registry policy into Artis; inject the identity policy into SceneArtis (where `id === vfxItemId`, mapping to an empty turn).
    this.identityStrategy = options.identityStrategy;
    this.frameService = new FrameService(
      this,
      options.store,
      options.renderer,
      options.viewService,
      options.frameManager,
    );
    this.createService = new ItemCreateService({ store: options.store });
    this.playbackService = new ItemPlaybackService({
      store: options.store,
      renderer: options.renderer,
      /** Query the Player element using the current facade. @param id The ID of the element. */
      findPlayerItemById: id => this.findPlayerItemById(id),
    });
    this.transformService = new ItemTransformService({
      store: options.store,
      renderer: options.renderer,
      viewService: options.viewService,
      interactionService: options.interactionService,
      animationRefresher: this.animBaseRefresher,
      /** Query the Player element using the current facade. @param id The ID of the element. */
      findPlayerItemById: id => this.findPlayerItemById(id),
      /** Synchronize element transformations using the current facade. @param id Element ID */
      syncItemTransform: id => {
        this.syncItemTransform(id);
      },
      /** Read the Schema from the current facade. @param id The ID of the element. */
      getItemSchema: id => this.getItemSchema(id),
    });
    this.schemaPatchService = new ItemSchemaPatchService({
      captureFailureSink: () => this.diagnosticsService.captureFailureSink(),
      withSchemaContext: (failure, mutation, action) => this.mutationService.withSchemaSink(mutation, () => this.withFailureSink(failure, action)),
      store: options.store,
      updateItemLoadingTips: (id, tips) => this.updateItemLoadingTips(id, tips),
      updateCustomItem: (id, patch) => this.updateCustomItem(id, patch),
      /** Update the error message and synchronize the overlay. @param id Element ID @param text Error message */
      setItemErrorText: (id, text) => this.setItemErrorText(id, text),
      updateItemTransform: (id, transform, sink) => this.updateItemTransform(id, transform, sink),
      /** Update the image resources. @param id Element ID @param imageUrl Image URL */
      updateSpriteImage: (id, imageUrl) => this.updateSpriteImage(id, imageUrl),
      /** Strictly replace the image source. @param id Image element ID @param imageUrl New image address @param sourceOptions Color correction options */
      replaceSpriteSource: (id, imageUrl, sourceOptions) => this.replaceSpriteSource(id, imageUrl, sourceOptions),
      /** Adjust the image tint. @param id The ID of the image element. @param adjustment The incremental value to be added to the current tint adjustment. */
      updateSpriteColorAdjustment: (id, adjustment) => this.updateSpriteColorAdjustment(id, adjustment),
      updateSpriteFrameAnimation: (id, value, sink) => this.updateSpriteFrameAnimation(id, value, sink),
      /** Update video resources. @param id Element ID @param videoUrl Video URL */
      updateVideoSource: (id, videoUrl) => this.updateVideoSource(id, videoUrl),
      /** Update the text content. @param id Element ID @param content Incremental text */
      updateTextContent: (id, content) => this.updateTextContent(id, content),
      updateRichTextContent: (id, content, sink) => this.updateRichTextContent(id, content, sink),
    });
    this.queryService = new ItemQueryService(options.store);

    // Initialize subservices, injecting cross-service dependencies through callbacks to avoid circular references.
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- Getter ports must read the original host's current service.
    const owner = this;
    const assembled = createItemRuntimeServices({
      releaseCustomItems: items => owner.releaseCustomItems(items),
      captureFailureSink: () => this.diagnosticsService.captureFailureSink(),
      /** Query the corresponding element in the current Player based on the identity policy. @param args Consistent parameters with the entry contract. */
      findPlayerItemById: (...args) => this.findPlayerItemById(...args),
      /** Read the animation baseline refresh service.  */
      get animBaseRefresher () {
        return owner.animBaseRefresher;
      },
      /** Translate the ID of a stable element into the current runtime instance ID. @param args Consistent parameters with the entry contract. */
      toVfxItemId: (...args) => this.toVfxItemId(...args),
      /** Synchronize the current Player state with the edit model. @param args Parameters consistent with the entry contract. */
      syncAllItemsFromPlayer: (...args) => {
        this.syncAllItemsFromPlayer(...args);
      },
      /** Set the element sizes to the native dimensions bound by the resource. @param args Consistent parameters with the entry contract. */
      applyAutoSizeByElementAsset: (...args) => {
        this.applyAutoSizeByElementAsset(...args);
      },
      /** Report resource-loading exceptions through shared error monitoring. @param args Parameters matching the entry-point contract */
      emitResourceError: (...args) => this.emitResourceError(...args),
      /** Transmit the creation failure event to the unified event bus. @param info Payload for the creation failure event. */
      emitItemErrorCreate: info => {
        this.emitItemErrorCreate(info);
      },
      /** Read the current available performance monitor. @param args Consistent parameters with the entry contract. */
      getPerfMonitor: (...args) => this.getPerfMonitor(...args),
      /** Provide a mutation capability for the same command transaction for internal sub-services. @param args Consistent with the entry contract parameters. */
      createMutationPort: (...args) => this.createMutationPort(...args),
      /** Synchronize runtime transformations with model and scene data. @param args Consistent parameters with the entry contract. */
      syncItemTransform: (...args) => {
        this.syncItemTransform(...args);
      },
      /** Move the element to the target canvas and synchronize the hierarchy. @param args Consistent parameters with the entry contract. */
      moveItemsToFrame: (...args) => {
        this.moveItemsToFrame(...args);
      },
      /** Remove elements from the canvas while preserving world transformations. @param args Consistent parameters as the entry contract. */
      moveItemsOutOfFrame: (...args) => {
        this.moveItemsOutOfFrame(...args);
      },
      /** Read the drawing board service.  */
      get frameService () {
        return owner.frameService;
      },
      /** Cancel the asynchronous request that has not ended. @param args Consistent parameters with the entry contract. */
      cancelPendingRequests: (...args) => {
        this.cancelPendingRequests(...args);
      },
      /** Read the currently assembled selection. @param args Parameters matching the entry-point contract */
      getSelection: (...args) => this.getSelection(...args),
    }, options);

    this.assetService = assembled.assetService;
    this.syncService = assembled.syncService;
    this.resourceService = assembled.resourceService;
    this.hierarchyService = assembled.hierarchyService;
    this.creatorService = assembled.creatorService;

  }

  /** Create a mutation port for internal collaborators to reuse. */
  private createMutationPort (): ItemMutationPort {
    return {
      captureSink: this.captureMutationSink.bind(this),
      snapshot: this.mutationService.snapshotItemMutations.bind(this.mutationService),
      recordDiff: this.mutationService.recordItemMutationDiff.bind(this.mutationService),
      recordDelete: this.recordItemDelete.bind(this),
    };
  }

  /** Record the deletion of an element. @param id The ID of the element to be deleted. */
  private recordItemDelete (id: string): void {
    this.recordMutation({ type: 'item.delete', itemIds: [id] });
  }

  /** Return the current performance monitor. */
  private getPerfMonitor (): PerfMonitor | undefined {
    return this.perfMonitor;
  }

  /** Return the current selection set. */
  private getSelection (): Selection | undefined {
    return this.selection;
  }

  /** @internal Bind the new task to the failure collection of the current command. @param sink Diagnostic output sink @param action Synchronous task startup */
  withFailureSink<T> (sink: ItemOperationFailureSink | undefined, action: () => T): T {
    return this.diagnosticsService.withFailureSink(sink, action);
  }

  /** Forward resource errors to a unified error event export. @param error Resource error @param commandId Command ID */
  private emitResourceError (error: Error, commandId: string): AnyArtisErrorInfo {
    return this.emitError(error, 'resource-load', { commandId });
  }

  /** The event for failed element creation; retains the console downgrade behavior when the public event export is not assembled. @param info Payload for the creation failure event. */
  private emitItemErrorCreate (info: ItemErrorCreateEventInfo): void {
    const emit = this.diagnosticsService.emitter;

    if (emit) {
      try {
        emit('item.errorCreate', info);
      } catch (listenerError) {
        // Host-listener exceptions must not replace the original failure or prevent resource-task cleanup.
        console.error('[Artis] item.errorCreate listener failed:', listenerError);
      }
    } else {
      console.error('[Artis][item.errorCreate]', info);
    }
  }

  /** Adapt the video address to the video content. @param id Video element ID @param videoUrl Video URL */
  private updateVideoSource (id: string, videoUrl: string): Promise<void> {
    return this.updateVideoContent(id, { videoUrl });
  }

  /** Cancel resource requests for the element and font during transit. @param id Element ID */
  private cancelPendingRequests (id: string): void {
    this.resourceService.cancelPendingRequests(id);
    this._textService?.cancelPendingRequests(id);
  }

  /**
   * @internal
   * Set up the performance monitor; Artis injects it during the Artis assembly.
   * @param monitor Performance monitor
   */
  setPerfMonitor (monitor?: PerfMonitor): void {
    this.perfMonitor = monitor;
  }

  /**
   * @internal
   * Set the element to a non-positive size; invoked by the instance configuration flow.
   * @param size Width and height must be greater than 0.
   */
  setFallbackSize (size: [number, number]): void {
    // The non-positive size will invalidate the coordinate conversion thereafter.
    if (!Number.isFinite(size[0]) || !Number.isFinite(size[1]) || size[0] <= 0 || size[1] <= 0) {
      console.warn(`[ItemService] setFallbackSize 忽略非法尺寸（须 >0）：[${size[0]}, ${size[1]}]`);

      return;
    }
    this.fallbackSize = [size[0], size[1]];
  }
  /**
   * @internal
   * Set the event export and error snapshot capture; Artis configures the diagnostic chain.
   * @param emit The event emit callback.
   * @param captureErrorSnapshot Error snapshot capture callback
   */
  setEventEmitter (
    emit?: <K extends keyof BaseArtisEvents> (event: K, ...args: BaseArtisEvents[K]) => void,
    captureErrorSnapshot?: (error: unknown, phase: ErrorPhase, ctx?: { gizmoType?: string; commandId?: string; methodName?: string }) => AnyArtisErrorInfo | undefined,
  ): void {
    this.diagnosticsService.setEventEmitter(emit, captureErrorSnapshot);
  }

  /**
   * @internal
   * Inject mutation records from Command transaction and capture async exports.
   * The Artis command assembly flow is injected.
   * @param binding Mutation record and asynchronous reporting channel; omission removes the injection
   */
  setMutationRecorder (binding?: { record: CommandMutationSink; capture: () => CommandMutationSink | undefined }): void {
    this.mutationService.setMutationRecorder(binding);
  }

  /**
   * @internal
   * Record the actual submitted mutations.
   * Only for low-level write services to write back the current Command transaction.
   * @param mutation Committed change
   * @param sink Explicit command session export
   */
  recordMutation (mutation: CommandMutation, sink?: CommandMutationSink): void {
    this.mutationService.recordMutation(mutation, sink);
  }

  /**
   * @internal
   * Capture the explicit mutation export from the current Command session.
   * Only for asynchronous resource write paths to carry the current Command transaction.
   */
  captureMutationSink (): CommandMutationSink | undefined {
    return this.mutationService.captureMutationSink();
  }

  /**
   * @internal
   * Record attribute changes that have actually been submitted.
   * Only for low-level item write services to commit mutation.
   * @param itemId Element ID
   * @param propertyKeys Changed attribute key
   * @param sink Explicit command session export
   */
  recordItemPropertyMutation (itemId: string, propertyKeys: string[], sink?: CommandMutationSink): void {
    this.mutationService.recordItemPropertyMutation(itemId, propertyKeys, sink);
  }
  /**
   * @internal
   * Send an error event and return an error snapshot; invoked by the unified error monitoring chain.
   * @param error Original error
   * @param phase Error phase (item-create / resource-load / interaction / ...)
   * @param ctx Add additional text.
   */
  emitError (error: unknown, phase: ErrorPhase, ctx?: { gizmoType?: string; commandId?: string; methodName?: string }): AnyArtisErrorInfo {
    return this.diagnosticsService.emitError(error, phase, ctx);
  }

  /**
   * @internal
   * Verify uniqueness of element IDs; called by the registration and creation flow of the element.
   * @param elementId ID of the pending element
   */
  assertElementIdUnique (elementId: string): void {
    this.identityStrategy.assertUnique(elementId);
  }

  /** @internal Clear the mapping registry of IDs and VFX Item IDs. */
  clearElementRegistry (): void {
    this.identityStrategy.clear();
  }

  /** @internal Start the scenario replacement process by revoking the old resource task and cleaning up the prompts. */
  resetLoadingFeedback (): void {
    this.resourceService.resetLoadingFeedback();
  }

  /** @internal Restore the pending/error notification after scene recovery. */
  restoreLoadingFeedback (): void {
    this.resourceService.restoreLoadingFeedback();
  }

  /** @internal After scene reload, the editing model identity is preserved, and the selection is mapped to the new Player instance. */
  bindRuntimeItem (item: ArtisItem): void {
    this.identityStrategy.registerMapping(item.id, item.vfxItemId);
  }

  /**
   * @internal
   * Set the selection and synchronize it to the element synchronization service; the source of the selection is held by the GizmoManager.
   * @param selection Select source for the selected state
   */
  setSelection (selection: Selection): void {
    this.selection = selection;
    this.syncService.setSelection(selection);
  }

  /** Update the loading prompt configuration and refresh the pending resource overlay. @param id Element ID @param tips Prompt content; undefined clears the configuration. */
  updateItemLoadingTips (id: string, tips?: LoadingTips): void { this.resourceService.updateItemLoadingTips(id, tips); }

  /** Read the state of the element; return undefined if the element does not exist. @param id The ID of the element. */
  getItemErrorState (id: string): boolean | undefined {
    return this.resourceService.getItemErrorState(id);
  }

  /** Set the runtime error state and synchronize loading; returns false if the element ID does not exist. @param id Element ID @param state Error state switch */
  setItemErrorState (id: string, state: boolean): boolean {
    return this.resourceService.setItemErrorState(id, state);
  }

  /** Return the error message for when the element effectuates; return `undefined` when the element does not exist. @param id Element ID */
  getItemErrorText (id: string): string | undefined {
    return this.resourceService.getItemErrorText(id);
  }

  /** Update the error message and synchronize the overlay; undefined restores the default. @param id Element ID @param text Error message */
  setItemErrorText (id: string, text?: string): boolean {
    return this.resourceService.setItemErrorText(id, text);
  }

  /**
   * @internal
   * Create data synchronously with the Player element and return the async resource task; use `createItem` or command entry for business creation.
   * @param info Element Schema description
   * @param options Create behavior options; goto=false causes the batch caller to refresh the render at the end of the batch.
   */
  createItemCore (info: ItemSchema, options?: { goto?: boolean }): { id: string; resourcePromise?: Promise<void> } {
    return this.creationCoordinator.createItemCore(info, options);
  }

  /** Create an element and wait for frame, effects, etc., to be ready. @param info Element schema description. */
  createItem (info: ItemSchema): Promise<string> {
    return this.creationCoordinator.createItem(info);
  }

  /** Load images or video resources within the `loading` lifecycle and return the resource's structured result. @param id Element ID @param url Resource URL @param options Resource type and color options @returns Resource loading result */
  async loadItemAsset (id: string, url: string, options: ItemAssetLoadOptions = {}): Promise<AssetLoadResult> {
    return this.resourceService.loadItemAsset(id, url, options);
  }

  /** Constrain images or videos in the `auto` mode to the native dimensions of the resource. @param id Element ID */
  applyAutoSizeByElementAsset (id: string): void {
    this.resourceService.applyAutoSizeByElementAsset(id);
  }

  /** Set the auto-size mode of an image or video to fixed. @param id The ID of the element. */
  markFixedSizeIfAuto (id: string): void {
    this.resourceService.markFixedSizeIfAuto(id);
  }

  /** Query for runtime resource loading errors on the element. @param id The elementId of the element to query. @returns Returns `Error` if loading failed; returns `null` if the element has not been loaded or loaded successfully; returns `undefined` if the element does not exist. */
  getLoadError (id: string): Error | string | null | undefined {
    return this.resourceService.getLoadError(id);
  }

  /** Write an error placeholder element to the failure stage of the import/preview/upload, preserving the loading state. @param id Placeholder element ID @param error Failure reason @param commandId Triggering Command ID @param resourceUrl Failure resource address; not required for local file imports */
  markResourceImportFailed (id: string, error: unknown, commandId: string, resourceUrl?: string): void {
    this.resourceService.markResourceImportFailed(id, error, commandId, resourceUrl);
  }

  /** Explicitly cancel resource imports while preserving placeholder elements, close pending loading, and avoid error events. @param id Element ID */
  cancelResourceImport (id: string): void {
    this.resourceService.cancelResourceImport(id);
  }

  // Layout positioning is calculated and not stored in history.

  /** Batch calculation of initial positions for new elements that do not overlap with existing elements or elements in the same batch. @param nodes ID and dimensions of new elements. @param options Layout and line-breaking options. @returns Returns [ID, pixel coordinates] in the order of input; [0, 0] for the first element on an empty canvas. */
  getInitPosition (nodes: ItemInitPositionNode<Vector2>[], options?: ItemInitPositionOptions): ItemInitPositionResult[] {
    return this.createService.getInitPosition(nodes, options);
  }
  // Player to Store Synchronization

  /** @internal Make the Player render order match the order of Store.items. */
  syncRenderOrder (): void {
    this.syncService.syncRenderOrder();
  }

  /** @internal Write the runtime transform of the selected VFXItem back to the corresponding ArtisItem.property. */
  syncSelectedItemsTransform (): void {
    this.syncService.syncSelectedItemsTransform();
  }

  /** @internal Write the runtime transformations of all `VFXItem` to the corresponding `ArtisItem.property`. */
  syncAllItemsFromPlayer (): void {
    this.syncService.syncAllItemsFromPlayer();
  }

  /**
   * @internal
   * Write the runtime transform of a single VFXItem to the corresponding ArtisItem.property.
   * @param id Item ID
   */
  syncItemTransform (id: string): void {
    const snapshots = this.mutationService.snapshotItemMutations([id]);

    this.syncService.syncItemTransform(id);
    this.mutationService.recordItemMutationDiff(snapshots);
  }

  // Element query and write entry point
  /** @internal Instance of the interactive computing service. */
  get interactionService (): InteractionService {
    return this._interactionService;
  }

  /** @internal Get the standard Frame data held by the Gizmo package. */
  get frames (): FrameManager {
    return this.frameManager;
  }

  /** @internal Get the underlying synthesized data when the current scene is not loaded; return `undefined` when the scene is not loaded. */
  get composition () {
    return this.renderer.player.getCompositions()[0];
  }

  /** Translate an item by a pixel delta and synchronize Player/ArtisItem. @param id Item ID @param deltaPixel Pixel-coordinate delta [dx, dy] */
  moveItem (id: string, deltaPixel: [number, number]): void {
    this.transformService.moveItem(id, deltaPixel);
  }

  // Property update

  /** Modify the element transformation attribute (pixel coordinate system). @param id Element ID @param transform The field to be changed */
  updateItemTransform (id: string, transform: ItemTransformPatch): void
  /** @internal */
  updateItemTransform (id: string, transform: ItemTransformPatch, sink?: CommandMutationSink): void
  updateItemTransform (id: string, transform: ItemTransformPatch, sink?: CommandMutationSink): void {
    const item = this.getArtisItem(id);
    const { width, height, ...placement } = transform;
    const richText = isRichTextItem(item) ? item : undefined;
    const changesLayout = richText !== undefined && ((width !== undefined && width !== richText.property.width) || (height !== undefined && height !== richText.property.height));

    if (changesLayout) {
      // Commit position and size through one command; validate size first so invalid text layout cannot already have written a position.
      assertRichTextLayout({
        width: width ?? richText.property.width,
        height: height ?? richText.property.height,
        fontSize: richText.property.fontSize,
      });
    }
    const changedPropertyKeys = this.transformService.updateItemTransform(id, richText ? placement : transform);

    if (changesLayout) {
      const snapshots = this.mutationService.snapshotItemMutations([id]);

      this.applyRichTextContent(richText, { ...richText.property, width: width ?? richText.property.width, height: height ?? richText.property.height });
      this.mutationService.recordItemMutationDiff(snapshots, sink);
    }

    if (changedPropertyKeys.length > 0) {
      this.recordItemPropertyMutation(id, changedPropertyKeys, sink);
    }
  }

  /** @internal Synchronize the image component, element properties, and scene snapshots. */
  updateSpriteFrameAnimation (id: string, animation: SpriteFrameAnimation | undefined, sink?: CommandMutationSink): void {
    const item = this.getArtisItem(id);
    const component = this.findPlayerItemById(id)?.getComponent(SpriteComponent);

    if (item?.type !== ArtisItemType.SPRITE || !component) {
      throw new Error('Frame animation requires a Sprite layer.');
    }
    if (isEqual(item.property.frameAnimation, animation)) {
      return;
    }
    applySpriteFrameAnimation(component, animation);
    item.property.frameAnimation = animation;
    this.recordItemPropertyMutation(id, ['frameAnimation'], sink);
    this.renderer.gotoEdit();
  }

  /** Set the image source of the element. @param id Element ID @param imageUrl New image URL @param options Color correction options */
  async updateSpriteImage (id: string, imageUrl: string, options: Pick<SpriteSourceOptions, 'clearColorAdjustment'> = {}): Promise<void> {
    await this.resourceService.updateSpriteImage(id, imageUrl, options);
  }

  /**
   * Strictly replace the image source and optionally clear the tint attribute.
   * @param id Image element ID
   * @param imageUrl New image address
   * @param options Handle color adjustments options
   */
  async replaceSpriteSource (id: string, imageUrl: string, options: SpriteSourceOptions = {}): Promise<void> {
    await this.resourceService.replaceSpriteSource(id, imageUrl, options);
  }

  /** Strictly modify the tint parameters of the image. @param id The ID of the image element. @param adjustment The incremental value to be added to the current tint parameters. */
  async updateSpriteColorAdjustment (id: string, adjustment: Partial<SpriteColorAdjustment>): Promise<void> {
    await this.resourceService.updateSpriteColorAdjustment(id, adjustment);
  }
  /** Submit rich text content and layout, record the actual changed fields. @internal */
  updateRichTextContent (id: string, content: Partial<RichTextItemProperty>, sink = this.captureMutationSink()): Promise<void> {
    const item = this.getArtisItem(id);

    if (!isRichTextItem(item) || Object.keys(content).length === 0) {
      return Promise.resolve();
    }
    const property = { ...item.property, ...content };
    const snapshots = this.mutationService.snapshotItemMutations([id]);

    this.applyRichTextContent(item, property);
    this.renderer.gotoEdit();
    this.mutationService.recordItemMutationDiff(snapshots, sink);
    const changedFont = Object.hasOwn(content, 'fontFamily') || Object.hasOwn(content, 'fontUrl');

    return changedFont ? this.prepareRichTextFont(item, sink) : Promise.resolve();
  }

  private applyRichTextContent (item: RichTextItem, property: RichTextItemProperty): void {
    assertRichTextLayout(property);
    const playerItem = this.findPlayerItemById(item.id);
    const component = playerItem?.getComponent(RichTextComponent);

    if (playerItem && component) {
      const { item: _item, ...definition } = component.definition as Partial<spec.RichTextComponentData>;

      component.isDirty = true;
      // GE resolves a supplied item DataPath against the scene's definitions. An in-place update
      // keeps the already attached runtime item instead of resolving a new owner.
      component.fromData({
        ...definition,
        renderer: definition.renderer ?? { renderMode: spec.RenderMode.MESH },
        options: { ...definition.options, ...getRichTextOptions(property) },
      } as spec.RichTextComponentData);
      Object.assign(property, readRichTextLayout(component));
    }
    Object.assign(item.property, property);
  }

  private async prepareRichTextFont (item: RichTextItem, sink = this.captureMutationSink()): Promise<void> {
    const { fontFamily, fontUrl } = item.property;

    if (fontUrl == null || fontUrl === '') {
      item.loadError = null;

      return;
    }
    const failureSink = this.diagnosticsService.captureFailureSink();
    const fontTask = this.loadFontFamily(fontUrl, fontFamily);
    const isCurrent = () => this.getArtisItem(item.id) === item && item.property.fontFamily === fontFamily && item.property.fontUrl === fontUrl;

    try {
      await fontTask;
    } catch (error) {
      if (isCurrent()) {
        throw this.textService.reportFontLoadFailure(item, fontUrl, fontTask, error, failureSink);
      }

      return;
    }
    if (isCurrent()) {
      const snapshots = this.mutationService.snapshotItemMutations([item.id]);

      item.loadError = null;
      this.applyRichTextContent(item, { ...item.property });
      this.renderer.gotoEdit();
      this.mutationService.recordItemMutationDiff(snapshots, sink);
      sink?.({ type: 'scene.refresh' });
    }
  }

  /** Preload a font file and register it in `document.fonts`. @param fontURL Font file URL (fontURL) @param fontFamily Font name (fontFamily), matching its FontFace registration name */
  loadFontFamily (fontURL: string, fontFamily: string): Promise<void> {
    return this.textService.loadFontFamily(fontURL, fontFamily);
  }

  /** Update text item content. @param id Item ID @param content Text property delta containing only fields to change */
  updateTextContent (id: string, content: Partial< {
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
  }>): Promise<void> {
    return this.textService.updateTextContent(id, content);
  }

  /** Update fixed-width text layout width and center live. Write width only to TextComponent and apply position as an incremental translation. Avoid updateItemTransform, which rewrites transform.size and compounds it with the text's scale, visually shrinking text during dragging. @param id Text item ID @param position Target pixel center @param width Target pixel width @param resizeSnapshot Layout and transform snapshot to restore together during Undo/Redo text resizing */
  updateTextItemBox (id: string, position: [number, number], width: number, resizeSnapshot?: ItemTextResizeSnapshot): void {
    const snapshots = this.mutationService.snapshotItemMutations([id]);

    this.transformService.updateTextItemBox(id, position, width, resizeSnapshot);
    this.mutationService.recordItemMutationDiff(snapshots);
  }

  /** Update video item properties. @param id Item ID @param content Video property delta containing only fields to change */
  updateVideoContent (id: string, content: Partial< {
    videoUrl: string;
    muted: boolean;
    transparent: boolean;
    playbackRate: number;
    volume: number;
  }>): Promise<void> {
    return this.resourceService.updateVideoContent(id, content);
  }
  /** Modify the generator element type. The `@param id` element ID. The `@param generatorType` generator type. */
  updateGeneratorType (id: string, generatorType: GeneratorType): void {
    this.contentService.updateGeneratorType(id, generatorType);
  }

  /** Set up the generator resource and convert it to a media element.
   * @param id Generator Element ID
   * @param resourceUrl Get the resource address.
   * @param mediaOverrides The cover attribute of the transformed media element.
   */
  setGeneratorResource (id: string, resourceUrl: string, mediaOverrides?: GeneratorMediaOverrides): string | undefined {
    return this.setGeneratorResourceCore(id, resourceUrl, mediaOverrides);
  }

  /** Set the visibility of the element and synchronize the Artis model with the Player.
   * @param id Item ID
   * @param visible Target visibility state
   */
  setItemVisibility (id: string, visible: boolean): void {
    const item = this.getArtisItem(id);
    const playerItem = this.findPlayerItemById(id);

    if (!item || !playerItem) {
      throw new Error(`[Artis] 找不到元素: ${id}`);
    }
    item.visible = visible;
    syncItemVisibilityToPlayer(item, playerItem);
    this.recordItemPropertyMutation(id, ['visible']);
  }
  /**
   * @internal
   * Replace the generator with the corresponding image or video element.
   * @param id Generator Element ID
   * @param resourceUrl Get the resource address.
   * @param mediaOverrides The cover attribute of the transformed media element.
   */
  setGeneratorResourceCore (id: string, resourceUrl: string, mediaOverrides?: GeneratorMediaOverrides): string | undefined {
    return this.contentService.setGeneratorResourceCore(id, resourceUrl, mediaOverrides)?.id;
  }

  /**
   * @internal
   * Generate the complete result (element ID + resource loading task) after the generator resource conversion.
   * The `item.setGeneratorResource` command should connect the completion to the resource being ready.
   * @param id Generator Element ID
   * @param resourceUrl Get the resource address.
   * @param mediaOverrides The cover attribute of the transformed media element.
   */
  setGeneratorResourceCoreConversion (id: string, resourceUrl: string, mediaOverrides?: GeneratorMediaOverrides): GeneratorResourceConversion | undefined {
    return this.contentService.setGeneratorResourceCore(id, resourceUrl, mediaOverrides);
  }

  /** Modify the animation element resource. @param id Element ID @param effectsUrl Animation resource URL */
  async updateEffectsSource (id: string, effectsUrl: string): Promise<void> {
    await this.resourceService.updateEffectsSource(id, effectsUrl);
  }

  /** Silently replace online resources by element type. @param id Element ID @param newUrl New resource URL @param options Command record options @returns true if the source replacement has been initiated or completed; false if the element does not exist or the type is not supported. */
  async replaceSourceSilent (id: string, newUrl: string, options: ItemResourceMutationOptions = {}): Promise<boolean> {
    return this.resourceService.replaceSourceSilent(id, newUrl, options);
  }
  /** Modify the layout mode of the canvas. @param id - Canvas ID @param layoutMode - Layout mode, either 'auto' or 'free' */
  updateFrameLayoutMode (id: string, layoutMode: 'auto' | 'free'): void {
    this.layoutService.updateFrameLayoutMode(id, layoutMode);
  }

  /** Calculate complete layoutInfos after one item's row/column change without modifying data. @param frameId Artboard ID @param draggedItemId Dragged item ID @param fromRow Starting row @param fromColumn Starting column @param toRow Target row @param toColumn Target column */
  computeLayoutInfosAfterReorder (
    frameId: string,
    draggedItemId: string,
    fromRow: number,
    fromColumn: number,
    toRow: number,
    toColumn: number,
  ): Record<string, LayoutInfo> | undefined {
    return this.layoutService.computeLayoutInfosAfterReorder(frameId, draggedItemId, fromRow, fromColumn, toRow, toColumn);
  }

  /** Reorder rows/columns of Frame children and rerun auto layout. @param frameId Artboard ID @param draggedItemId Dragged item ID @param fromRow Starting row @param fromColumn Starting column @param toRow Target row @param toColumn Target column */
  adjustFrameLayoutOrder (frameId: string, draggedItemId: string, fromRow: number, fromColumn: number, toRow: number, toColumn: number): void {
    this.layoutService.adjustFrameLayoutOrder(frameId, draggedItemId, fromRow, fromColumn, toRow, toColumn);
  }

  /** Modify the canvas element. @param id Canvas ID @param children List of child element IDs */
  updateFrameChildren (id: string, children: string[]): void {
    this.layoutService.updateFrameChildren(id, children);
  }
  /** Modify the properties of the card element. @param id The ID of the element. @param content Incremental attribute of the card. */
  updateCardContent (id: string, content: Partial<{ cardType: string; autoHeight: boolean }>): void {
    this.contentService.updateCardContent(id, content);
  }

  /** Move the elements to the canvas. @param itemIds The ID list of the elements to be moved @param frameId The ID of the target canvas */
  moveItemsToFrame (itemIds: string[], frameId: string): void
  /** @internal */
  moveItemsToFrame (itemIds: string[], frameId: string, sink?: CommandMutationSink): void
  moveItemsToFrame (itemIds: string[], frameId: string, sink?: CommandMutationSink): void {
    this.layoutService.moveItemsToFrame(itemIds, frameId, sink);
  }

  /** Get ArtisItem by ID @param id - ID of the element @returns The corresponding ArtisItem; undefined if not found */
  getArtisItem (id: string): ArtisItem | undefined {
    return this.queryService.getArtisItem(id);
  }

  /** Get the preview URL of the current image resource; return undefined when no resource is loaded.
   * @param id Item ID
   */
  getPreviewResource (id: string): string | undefined {
    const asset = this.assetManager.getBoundAssets(id).find(entry => entry.type === AssetType.IMAGE);

    if (asset?.type !== AssetType.IMAGE) {
      return undefined;
    }

    return asset.previewUrl ?? asset.url;
  }

  /** Get ItemSchema for an element (for copy/export/local scene building) @param id ID of the element @param withParent Whether to carry parentId in the Schema (default false) @returns ItemSchema of the element; undefined if the element does not exist */
  getItemSchema (id: string, withParent = false): ItemSchema | undefined {
    return this.queryService.getItemSchema(id, withParent);
  }

  /** Batch retrieve ItemSchemas for elements; defaults to all elements in the scene when `ids` is omitted. @param ids Element ID list; defaults to all elements when omitted. @param withParent Whether to include `parentId` (default true). @returns List of ItemSchemas (skipping non-existent elements). */
  getItemSchemas (ids?: string[], withParent = true): ItemSchema[] {
    return this.queryService.getItemSchemas(ids, withParent);
  }

  /** Get the topological sort of the elements to be copied and their descendants.
   * @param ids list of root element IDs to be copied
   */
  getItemSchemasWithDescendants (ids: readonly string[]): ItemSchema[] {
    return this.hierarchyService.getItemSchemasWithDescendants(ids);
  }

  /** Batch-update item properties from ItemSchema, updating only existing items without creating new ones. @param schema One or more ItemSchema entries @returns IDs of items actually updated */
  async changeItemPropertyBySchema (schema: ItemSchema | ItemSchema[]): Promise<string[]> {
    const task = this.schemaPatchService.changeItemPropertyBySchema(schema, this.mutationService.captureMutationSink());

    this.pendingSchemaPatches.add(task);
    try {
      return await task;
    } finally {
      this.pendingSchemaPatches.delete(task);
    }
  }

  /** Wait for the Schema update to settle before scene switching. @internal */
  async waitForSchemaPatches (): Promise<void> {
    while (this.pendingSchemaPatches.size > 0) {
      await Promise.allSettled(this.pendingSchemaPatches);
    }
  }

  /** Move the top-level element out of the Frame while preserving world transformations. @param itemIds The list of element IDs to be moved out. */
  moveItemsOutOfFrame (itemIds: string[]): void {
    this.layoutService.moveItemsOutOfFrame(itemIds);
  }

  /** Detach some direct children of a Group within a Frame to the main-scene root while preserving world transforms. AssistedLayout produces only the decision; centralize model and Player changes here. @param groupId Source Group elementId @param itemIds Direct-child elementId list to detach */
  detachGroupChildrenToRoot (groupId: string, itemIds: readonly string[]): void {
    const snapshots = this.mutationService.snapshotItemMutations([groupId, ...itemIds]);

    if (this.hierarchyService.detachGroupChildrenToRoot(groupId, itemIds)) {
      this.mutationService.recordItemMutationDiff(snapshots);
    }
  }

  /** Restore the order and parent-child relationships of elements within a group, preserving world transformations. @param groupId Group ID @param children Complete order of direct child elements @param itemIdsToRestore Elements to reattach, default to using the complete `children` */
  restoreGroupChildren (groupId: string, children: readonly string[], itemIdsToRestore?: readonly string[]): void
  /** @internal */
  restoreGroupChildren (
    groupId: string,
    children: readonly string[],
    itemIdsToRestore?: readonly string[],
    sink?: CommandMutationSink,
  ): void
  restoreGroupChildren (
    groupId: string,
    children: readonly string[],
    itemIdsToRestore: readonly string[] = children,
    sink?: CommandMutationSink,
  ): void {
    const snapshots = this.mutationService.snapshotItemMutations([groupId, ...itemIdsToRestore]);

    if (this.hierarchyService.restoreGroupChildren(groupId, children, itemIdsToRestore)) {
      this.mutationService.recordItemMutationDiff(snapshots, sink);
    }
  }

  /** Detach an item from its parent; if the parent is Group, also remove it from Group.children. @param itemId Item ID @param parentId Parent item ID */
  removeItemParent (itemId: string, parentId: string): void {
    const snapshots = this.mutationService.snapshotItemMutations([itemId, parentId]);

    if (this.hierarchyService.removeItemParent(itemId, parentId)) {
      this.mutationService.recordItemMutationDiff(snapshots);
    }
  }
  /** Auto-layout Frame children with the Shelf algorithm using layout-utils.autoLayout. @param frameId Artboard ID */
  applyFrameAutoLayout (frameId: string): void {
    this.layoutService.applyFrameAutoLayout(frameId);
  }

  /** Apply global auto layout to page roots using layout-utils.globalAutoLayout. @param param Layout mode, target item IDs, gap, focus toggle, and four-sided post-focus padding */
  autoLayoutPage (param: PageAutoLayoutParam = {}): void {
    this.layoutService.autoLayoutPage(param);
  }

  /** Resize an artboard item in Player + ArtisItem only, without changing JSON. @param id Frame item ID @param size Target [width, height] in pixels */
  updateFrameItemSize (id: string, size: [number, number]): void {
    this.layoutService.updateFrameItemSize(id, size);
  }

  /** Refresh the child elements of the Frame from the reverse parent-child relationship to Player to Frame.property.children. @param frameId Board ID */
  refreshFrameChildren (frameId: string): void {
    this.layoutService.refreshFrameChildren(frameId);
  }

  /** Recursively collect element IDs and their nested child elements (handle Group/Frame containers) @param itemIds List of starting element IDs @returns List of all element IDs (with duplicates removed) */
  collectItemsWithChildren (itemIds: string[]): string[] {
    return this.hierarchyService.collectItemsWithChildren(itemIds);
  }

  /** Clean up children, runtime resources, and identity mappings by item type. @param id ID of the item to delete */
  removeItem (id: string): void {
    this.hierarchyService.removeItem(id);
  }

  // Convert and query the element ID to the Player instance.

  /**
   * Convert the Player instance ID to an element ID.
   * @param id elementId or Player instanceId
   * @returns Corresponding elementId, or the supplied ID when no mapping exists
   */
  toElementId (id: string): string {
    return this.identityStrategy.elementIdOf(id) ?? id;
  }

  /**
   * Convert the element ID to a Player instance ID.
   * @param id elementId or Player instanceId
   * @returns returns the ID passed in when the instanceId is missing in the mapping.
   */
  toVfxItemId (id: string): string {
    return this.identityStrategy.vfxItemIdOf(id) ?? id;
  }

  /**
   * Find VFXItem by ID on the Player layer.
   * @param id Element ID or Player instance ID
   * @returns returns undefined if no corresponding VFXItem is found.
   */
  findPlayerItemById (id: string): VFXItem | undefined {
    const vfxItemId = this.toVfxItemId(id);

    return getPlayerItemById(this.renderer.player.getCompositions()[0], vfxItemId);
  }

  /** Get the pixel bounding box of an element by its ID. @param id The ID of the element. @returns The pixel bounding box of the element; an empty box is returned if the element does not exist. */
  getPixelBox (id: string): Box2 {
    return this.transformService.getPixelBox(id);
  }

  /** Get the pixel bounding box of a "canvas" element by ID: use {@link getPixelBox}. @param id The ID of the element. @param visited A flag to protect against loops during recursion. @returns The pixel bounding box of the element. Returns an empty box if the element does not exist or is empty. */
  getFrameChildPixelBox (id: string, visited = new Set<string>()): Box2 {
    return this.transformService.getFrameChildPixelBox(id, visited);
  }

  /** Get the view Box2 by ID. @param id The ID of the element. @returns The view Box2; returns an empty box if the element does not exist or has an invalid rectangle. */
  getViewBox (id: string): Box2 {
    return this.transformService.getViewBox(id);
  }

  /** Get the view transformation of an element by its ID. @param id The ID of the element. @returns The normalized Box2 transformation to the view coordinate system. */
  getViewTransform (id: string): Matrix3 | undefined {
    const playerItem = this.findPlayerItemById(id);

    return playerItem ? getItemViewTransform(playerItem, this.viewService.size) : undefined;
  }

  // Play time for a single element.
  /** Read a video item's current playback time in seconds; return 0 if absent or not video. @param id Video item ID @returns Current playback time; 0 on read failure */
  getVideoItemPlayTime (id: string): number {
    return this.playbackService.getVideoItemPlayTime(id);
  }

  /** Set the playback time of the video element (in seconds). The time is automatically clamped to the [0, duration] range. @param id The ID of the video element. @param time The target time (in seconds). */
  setVideoItemPlayTime (id: string, time: number): void {
    this.playbackService.setVideoItemPlayTime(id, time);
  }

  /** Pause a video item. @param id Item ID */
  pauseVideoItem (id: string): void {
    this.playbackService.pauseVideoItem(id);
  }

  /** Play a video item. @param id Item ID */
  playVideoItem (id: string): void {
    this.playbackService.playVideoItem(id);
  }

  /** Read an animation item's current playback time in seconds; return 0 if absent or not animation. @param id Animation item ID @returns Current playback time; 0 on read failure */
  getEffectsItemPlayTime (id: string): number {
    return this.playbackService.getEffectsItemPlayTime(id);
  }

  /** Set animation playback time in seconds. Seek silently to that frame without changing other items' playback state. @param id Animation item ID @param time Target time in seconds */
  setEffectsItemPlayTime (id: string, time: number): void {
    this.playbackService.setEffectsItemPlayTime(id, time);
  }

  /** Pause the subcomposition held by an animation item without changing main-composition or other-item playback. @param id Animation item ID */
  pauseEffectsItem (id: string): void {
    this.playbackService.pauseEffectsItem(id);
  }

  /** Play the subcomposition held by an animation item without changing main-composition or other-item playback. @param id Animation item ID */
  playEffectsItem (id: string): void {
    this.playbackService.playEffectsItem(id);
  }

  /** Unified distribution of videos and Effects playback control.
   * @param input Playback Control Parameters
   */
  applyMediaPlayback (input: MediaPlaybackInput): void {
    this.playbackService.applyPlayback(input);
  }
}
