import { ItemAssetService } from './item-asset-service';
import { ItemCreatorService } from './item-creator-service';
import { ItemHierarchyService } from './item-hierarchy-service';
import { ItemResourceService } from './item-resource-service';
import { ItemSyncService } from './item-sync-service';
import type { CreateItemRuntimeServicesHost, ItemServiceOptions } from './types';
/**
 * @internal
 * Assemble assetService, syncService, resourceService, hierarchyService, and creatorService once each.
 * @param host Host capabilities
 * @param options Create configuration
 */
export function createItemRuntimeServices (host: CreateItemRuntimeServicesHost, options: ItemServiceOptions) {
  const { identityStrategy, assetManager } = options;
  const assetService = new ItemAssetService({
    store: options.store,
    renderer: options.renderer,
    assetManager: options.assetManager,
    interactionService: options.interactionService,
    /**
       * Allow resources services to query Player elements across identities using elementId.
       * @param id elementId or the parsed vfxItemId
       * @returns Return `undefined` if there is no corresponding `Player` element.
       */
    findPlayerItemById: id => host.findPlayerItemById(id),
    /**
       * Create a bi-directional identity mapping between data elements and Player instances.
       * @param elementId Artis Element IDs
       * @param vfxItemId Player side instance ID
       */
    registerMapping: (elementId, vfxItemId) => {
      identityStrategy.registerMapping(elementId, vfxItemId);
    },
    previewResourceResolver: options.previewResourceResolver,
  });

  const syncService = new ItemSyncService({
    store: options.store,
    renderer: options.renderer,
    interactionService: options.interactionService,
    /**
       * Allow synchronization of services to query Player elements across identities using elementId.
       * @param id elementId or the parsed vfxItemId
       * @returns Return `undefined` if there is no corresponding `Player` element.
       */
    findPlayerItemById: id => host.findPlayerItemById(id),
    /**
       * Translate the ID of the Player instance into the elementId that the Store uses.
       * @param vfxItemId Player side instance ID
       * @returns The registered elementId; the fallback result is decided by the policy when no mapping exists.
       */
    elementIdOf: vfxItemId => identityStrategy.elementIdOf(vfxItemId),
  });

  const resourceService = new ItemResourceService({
    store: options.store,
    renderer: options.renderer,
    getAssetManager: () => assetManager,
    interactionService: options.interactionService,
    loadingTips: options.loadingTips,
    animationRefresher: host.animBaseRefresher,
    assetPort: {
      /** Load the current image or video resource. @param id Element ID @param url Resource address @param loadOptions Load and submit options */
      loadItemAsset: (id, url, loadOptions) => assetService.loadItemAsset(id, url, loadOptions),
      /** Switch to the current image resource. @param id Element ID @param imageUrl Image URL @param loadOptions Color and submission options */
      updateSpriteImage: (id, imageUrl, loadOptions) => assetService.updateSpriteImage(id, imageUrl, loadOptions),
      /** Switch to the current video resource. @param id Element ID @param videoUrl Video URL @param loadOptions Load options */
      switchVideoAsset: (id, videoUrl, loadOptions) => assetService.switchVideoAsset(id, videoUrl, loadOptions),
      /** Load the current animation resources. @param id Element ID @param effects Animation resources @param loadOptions Animation loading and submission options */
      loadEffectsAsset: (id, effects, loadOptions) => assetService.loadEffectsAsset(id, effects, loadOptions),
      /** Load the child scene. @param id Element ID @param scene Child scene @param loadOptions Load and submit options for the child composition. */
      loadFrameAsset: (id, scene, loadOptions) => assetService.loadFrameAsset(id, scene, loadOptions),
    },
    /** Query the Player element using the current facade. @param id The ID of the element. */
    findPlayerItemById: id => host.findPlayerItemById(id),
    /** Synchronize all Player items through the current facade. */
    syncAllItemsFromPlayer: () => {
      host.syncAllItemsFromPlayer();
    },
    /** Converge resource sizes to native dimensions using the current facade. @param id Element ID */
    applyAutoSizeByElementAsset: id => {
      host.applyAutoSizeByElementAsset(id);
    },
    captureFailureSink: () => host.captureFailureSink?.(),
    emitResourceError: host.emitResourceError.bind(host),
    emitItemErrorCreate: host.emitItemErrorCreate.bind(host),
    getPerfMonitor: host.getPerfMonitor.bind(host),
    mutationPort: host.createMutationPort(),
  });
  const hierarchyService = new ItemHierarchyService({
    releaseCustomItem: item => host.releaseCustomItems([item]),
    store: options.store,
    renderer: options.renderer,
    frameManager: options.frameManager,
    loadingTips: options.loadingTips,
    assetManager: options.assetManager,
    /** Query the Player element using the current facade. @param id The ID of the element. */
    findPlayerItemById: id => host.findPlayerItemById(id),
    /** Dynamic translation of Player element ID. @param id Element ID */
    toVfxItemId: id => host.toVfxItemId(id),
    /** Synchronize element transformations using the current facade. @param id Element ID */
    syncItemTransform: id => {
      host.syncItemTransform(id);
    },
    /** Move elements into the Frame. @param itemIds IDs of the elements @param frameId ID of the Frame */
    moveItemsToFrame: (itemIds, frameId) => {
      host.moveItemsToFrame(itemIds, frameId);
    },
    /** Remove the elements from the Frame. @param itemIds IDs of the elements to be removed. */
    moveItemsOutOfFrame: itemIds => {
      host.moveItemsOutOfFrame(itemIds);
    },
    /** Use Frame Auto Layout. @param frameId Frame ID */
    applyFrameAutoLayout: frameId => {
      host.frameService.applyFrameAutoLayout(frameId);
    },
    /** Cancel requests for resources and fonts in transit. @param id Element ID */
    cancelPendingRequests: id => {
      host.cancelPendingRequests(id);
    },
    /** Unregister the current element identity. @param id Element ID */
    unregisterIdentity: id => {
      identityStrategy.unregister(id);
    },
    /** Return the current selection set. */
    getSelection: () => host.getSelection(),
    mutationPort: host.createMutationPort(),
  });

  const creatorService = new ItemCreatorService({
    store: options.store,
    renderer: options.renderer,
    userPreferences: options.userPreferences,
    frameManager: options.frameManager,
    /**
     * Load resources for new images or videos and converge the running state and adaptive dimensions upon success.
     * @param id Create a new element with an elementId.
     * @param url The URL of the resource to be loaded.
     * @param loadOptions Resource type and color options
     */
    loadItemAsset: (id, url, loadOptions) => resourceService.loadInitialItemAsset(id, url, loadOptions),
    /**
     * Create a new animation load composite and keep the loading failure state in the element for the host to query.
     * @param id Create an element with the specified elementId for the animation.
     * @param effects "Animate the effect or inline scene."
     * @param loadOptions Load animation options
     */
    loadEffectsAsset: (id, effects, loadOptions) => resourceService.loadInitialEffectsAsset(id, effects, loadOptions),
    /**
       * Mark resources created from empty sources as pending sources, and maintain the loading feedback until the source switching loop ends.
       * @param id elementId of the item whose resources need replenishing
       */
    markResourcePending: resourceService.markResourcePending.bind(resourceService),
    /**
     * Load the Composition resource for the canvas to host the overlay scene.
     * @param id elementId is the canvas element.
     * @param scene mounting the drawing board scene
     * @param loadOptions Load options for sub-synthesis
     * @returns The signal that the board resource loading is complete.
     */
    loadFrameAsset: (id, scene, loadOptions) => resourceService.loadFrameAsset(id, scene, loadOptions),
    /**
       * Create the child element to be inserted into the target canvas and coordinate the transformations of the two layers.
       * @param ids List of child elements with the ID `elementId`.
       * @param frameId target canvas elementId
       */
    moveItemsToFrame: (ids, frameId) => {
      host.frameService.moveItemsToFrame(ids, frameId);
    },
    /** After the parent-child relationship is ready, write the Player back to the Store. */
    syncAllItemsFromPlayer: () => {
      host.syncAllItemsFromPlayer();
    },
    /**
       * Register the new element's ID with the Player instance ID.
       * @param elementId Artis Element IDs
       * @param vfxItemId Player side instance ID
       */
    registerMapping: (elementId, vfxItemId) => {
      identityStrategy.registerMapping(elementId, vfxItemId);
    },
    /**
       * Set the elementId to the Player instance ID.
       * @param elementId Artis Element IDs
       * @returns The ID of the registered Player instance; it is decided by the strategy in case of no mapping.
       */
    vfxItemIdOf: elementId => identityStrategy.vfxItemIdOf(elementId),
    /**
       * Translate the ID of the Player instance into the `elementId` that is written to the Store during the creation process.
       * @param vfxItemId Player side instance ID
       * @returns The registered elementId; the fallback result is decided by the policy when no mapping exists.
       */
    elementIdOf: vfxItemId => identityStrategy.elementIdOf(vfxItemId),
    /**
       * Determine the final unique ID for the new element based on the runtime variant and establish necessary mappings.
       * @param schemaId Input the Schema specifying or generating an ID.
       * @param vfxItem A newly created Player element has been created.
       * @returns The current Artis variant uses the ID of the real elements.
       */
    resolveItemId: (schemaId, vfxItem) => identityStrategy.resolveItemId(schemaId, vfxItem),
  });

  return { assetService, syncService, resourceService, hierarchyService, creatorService };
}
