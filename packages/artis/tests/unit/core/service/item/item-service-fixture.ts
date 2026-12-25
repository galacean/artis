import { vi } from 'vitest';
import { LoadingTipController } from '../../../../../src/core/gizmo/loading-tip-controller';
import { createLoadingImageLoader } from '../../../../../src/core/asset/load-sprite-texture';
import type { LoadingImageLoader } from '../../../../../src/core/asset/load-sprite-texture';
import { ElementRegistry,RegistryIdentityStrategy } from '../../../../../src/core';
import { ArtisItemType } from '../../../../../src/core/item';
import { ItemService } from '../../../../../src/core/service';
import { FrameManager, LoadingManager, Matrix4, Vector2, Vector3 } from '../../../../../src/shared';
import type { Engine } from '../../../../../src/shared';
import type { AssetManager } from '../../../../../src/core/asset';
import type { UserPreferencesManager } from '../../../../../src/core/preferences';
import type { Renderer } from '../../../../../src/core/renderer';
import type { InteractionService } from '../../../../../src/core/service/interaction';
import type { ViewService } from '../../../../../src/core/service/view';
import type { ArtisStore } from '../../../../../src/core/store';

/** createItemService supports optional coverage of constructor dependencies. */
export interface ItemServiceFixtureOverrides {
  /** Cover the `Store` mock. */
  store?: unknown;
  /** Cover the renderer mock. */
  renderer?: unknown;
  /** Cover the viewService mock. */
  viewService?: unknown;
  /** Cover the interactionService mock. */
  interactionService?: unknown;
  /** Cover the assetManager mock. */
  assetManager?: unknown;
  /** Cover the `userPreferences` configuration object. */
  userPreferences?: unknown;
  /** Cover the `frameService` spy. */
  frameService?: unknown;
  /** Cover the loadingManager. */
  loadingManager?: unknown;
  loadingImageLoader?: LoadingImageLoader;
  /** Base size for 0. */
  fallbackSize?: [number, number];
  /** Maximum number of attempts to load the font. */
  fontLoadMaxAttempts?: number;
}

/** Construct a mock Store with the minimum `items` array. @param items Initial element list. */
export function createMockStore (items: unknown[] = []): ArtisStore {
  return { items } as unknown as ArtisStore;
}

export function createMockRenderer () {
  const items = [{
    id: 'item-1',
    getInstanceId: vi.fn(() => 'item-1'),
    dispose: vi.fn(),
    translate: vi.fn(),
    children: [],
    transform: {
      setSize: vi.fn(), translate: vi.fn(), rotateByQuat: vi.fn(), scaleBy: vi.fn(),
      getParentMatrix: vi.fn(() => new Matrix4()), updateLocalMatrix: vi.fn(),
    },
  }];
  const composition = {
    engine: { effectsObjectServer: { objectsCache: {} } },
    sceneRoot: { id: 'root', children: items },
    items,
  };

  return {
    player: { composition, getCompositions: vi.fn(() => [composition]) },
    goto: vi.fn(), gotoEdit: vi.fn(), time: 0,
  };
}

export function createMockViewService () {
  return {
    size: new Vector2(800, 600),
    reset: vi.fn(),
    fitToBox: vi.fn(),
  };
}

export function createMockInteractionService () {
  return {
    viewportParam: { width: 800, height: 600, scale: 1, contentRatio: 1, translation: new Vector2() },
    getViewPositionByPixelPoint: vi.fn((point: Vector2) => point),
    getWorldPositionByViewPosition: vi.fn(() => new Vector3()),
    getWorldSizeByViewSize: vi.fn(() => new Vector3(1, 1, 1)),
    getViewSizeByPixelSize: vi.fn((point: Vector2) => point),
    getWorldSizeByPixelSize: vi.fn((point: Vector2) => point),
    refreshViewport: vi.fn(),
    refreshCamera: vi.fn(),
    initInteractionPlane: vi.fn(),
  };
}

export function createMockFrameService () {
  return {
    moveItemsToFrame: vi.fn(),
    moveItemsOutOfFrame: vi.fn(),
    updateFrameLayoutMode: vi.fn(),
    updateFrameChildren: vi.fn(),
    applyFrameAutoLayout: vi.fn(),
    updateFrameItemSize: vi.fn(),
    refreshFrameChildren: vi.fn(),
    computeLayoutInfosAfterReorder: vi.fn(),
    adjustFrameLayoutOrder: vi.fn(),
  };
}

export function createMockAssetManager () {
  return {
    resolveResource: (url: string) => url,
    resolveSceneResources: <T>(scene: T): T => scene,
    registerAsset: vi.fn((url: string) => `asset_${url}`),
    getAsset: vi.fn(),
    findLoadedAssetByUrl: vi.fn(),
    findLoadedEffectByUrl: vi.fn(),
    loadEffectAsset: vi.fn(async (url: string) => ({
      id: `asset_${url}`, url, type: 'effect', state: 'loaded', users: [],
      effectData: { compositions: [] }, mainCompositionSize: [750, 1624],
    })),
    getMainCompositionSize: vi.fn(() => [750, 1624]),
    getAssetsByType: vi.fn(() => []),
    getAllAssets: vi.fn(() => []),
    bindAssetToElement: vi.fn(),
    unbindElement: vi.fn(),
    unbindAssetFromElement: vi.fn(),
    getBoundAssets: vi.fn(() => []),
    getUnusedAssets: vi.fn(() => []),
    purgeUnused: vi.fn(),
    updateTexture: vi.fn(),
    unloadAsset: vi.fn(),
    dispose: vi.fn(),
  };
}

export function createItemService (overrides: ItemServiceFixtureOverrides = {}) {
  const store = (overrides.store ?? createMockStore()) as unknown as ArtisStore;
  const renderer = (overrides.renderer ?? createMockRenderer()) as unknown as ReturnType<typeof createMockRenderer>;
  const viewService = (overrides.viewService ?? createMockViewService()) as unknown as ReturnType<typeof createMockViewService>;
  const interactionService = (overrides.interactionService ?? createMockInteractionService()) as unknown as ReturnType<typeof createMockInteractionService>;
  const assetManager = (overrides.assetManager ?? createMockAssetManager()) as unknown as ReturnType<typeof createMockAssetManager>;
  const userPreferences = (overrides.userPreferences ?? {}) as unknown as UserPreferencesManager;
  const frameService = (overrides.frameService ?? createMockFrameService()) as unknown as ReturnType<typeof createMockFrameService>;
  const loadingManager = (overrides.loadingManager ?? new LoadingManager()) as LoadingManager;

  const loadingTips = new LoadingTipController(loadingManager,
    overrides.loadingImageLoader ?? createLoadingImageLoader((renderer as unknown as Renderer).player.engine),
    (id: string): string => service.toVfxItemId(id));
  const service: ItemService = new ItemService({
    renderer: renderer as unknown as Renderer,
    viewService: viewService as unknown as ViewService,
    store,
    assetManager: assetManager as unknown as AssetManager,
    userPreferences,
    interactionService: interactionService as unknown as InteractionService,
    frameManager: new FrameManager({} as unknown as Engine),
    identityStrategy: new RegistryIdentityStrategy(new ElementRegistry()),
    loadingTips,
    fallbackSize: overrides.fallbackSize,
    fontLoadMaxAttempts: overrides.fontLoadMaxAttempts,
  })

    ; (service as unknown as { frameService: unknown }).frameService = frameService;

  return { service, store, renderer, viewService, interactionService, frameService, assetManager, loadingManager, loadingTips };
}

export function createMockSpriteItem (id: string) {
  return {
    id,
    type: ArtisItemType.SPRITE,
    name: 'sprite',
    property: {
      position: [100, 200],
      rotation: [0, 0, 0],
      scale: [1, 1],
      width: 100,
      height: 100,
      image: 'test.png',
    },
    parentId: undefined,
    pixelWidth: 100,
    pixelHeight: 100,
    toSchema: vi.fn(() => ({
      id,
      type: ArtisItemType.SPRITE,
      name: 'sprite',
      property: {
        position: [100, 200],
        rotation: [0, 0, 0],
        scale: [1, 1],
        width: 100,
        height: 100,
        image: 'test.png',
      },
    })),
  };
}
