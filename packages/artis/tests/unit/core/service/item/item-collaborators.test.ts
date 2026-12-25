import { describe,expect,it,vi } from 'vitest';
import { LoadingTipController } from '../../../../../src/core/gizmo/loading-tip-controller';
import type { ItemAssetRequestOptions } from '../../../../../src/core/service/item/types';
import { AssetType } from '../../../../../src/core/asset';
import { ArtisItemType,EffectsItem,SpriteItem } from '../../../../../src/core/item';
import { ItemPlaybackService,ItemResourceService,ItemSchemaPatchService } from '../../../../../src/core/service/item';
import type { ItemSchema } from '../../../../../src/core/types';
import { CompositionComponent,LoadingManager,spec } from '../../../../../src/shared';

describe('ItemPlaybackService', () => {
  it('只控制目标视频组件并保持单元素播放语义', () => {
    const videoComponent = {
      getCurrentTime: vi.fn(() => 3.5),
      setCurrentTime: vi.fn(),
      pauseVideo: vi.fn(),
      playVideo: vi.fn(),
    };
    const playerItem = {
      type: spec.ItemType.video,
      getComponent: vi.fn(() => videoComponent),
    };
    const service = new ItemPlaybackService({
      store: { items: [] } as never,
      renderer: { player: { getCompositions: vi.fn(() => []) } } as never,
      findPlayerItemById: id => id === 'video-1' ? playerItem as never : undefined,
    });

    expect(service.getVideoItemPlayTime('video-1')).toBe(3.5);
    service.setVideoItemPlayTime('video-1', 8);
    service.pauseVideoItem('video-1');
    service.playVideoItem('video-1');
    service.playVideoItem('missing');

    expect(videoComponent.setCurrentTime).toHaveBeenCalledWith(8);
    expect(videoComponent.pauseVideo).toHaveBeenCalledOnce();
    expect(videoComponent.playVideo).toHaveBeenCalledOnce();
  });

  it('按 EffectsItem 最新子合成 ID 控制播放状态', () => {
    const effectsItem = new EffectsItem({ id: 'effects-1', name: 'effects' });

    effectsItem.subCompositionItemId = 'new-sub-composition';
    const effectsComponent = {
      getTime: vi.fn(() => 2.5),
      setTime: vi.fn(),
      pause: vi.fn(),
      play: vi.fn(),
    };
    const subCompositionItem = {
      type: spec.ItemType.composition,
      children: [],
      getInstanceId: () => 'new-sub-composition',
      getComponent: (component: unknown) => component === CompositionComponent ? effectsComponent : undefined,
    };
    const service = new ItemPlaybackService({
      store: { items: [effectsItem] } as never,
      renderer: {
        player: { getCompositions: () => [{ engine: { effectsObjectServer: { objectsCache: {} } }, sceneRoot: { children: [subCompositionItem] }, items: [subCompositionItem] }] },
      } as never,
      findPlayerItemById: () => undefined,
    });

    expect(service.getEffectsItemPlayTime('effects-1')).toBe(2.5);
    service.setEffectsItemPlayTime('effects-1', 6);
    service.pauseEffectsItem('effects-1');
    service.playEffectsItem('effects-1');

    expect(effectsComponent.setTime).toHaveBeenCalledWith(6);
    expect(effectsComponent.pause).toHaveBeenCalledOnce();
    expect(effectsComponent.play).toHaveBeenCalledOnce();
  });
});

describe('ItemSchemaPatchService', () => {
  it('只路由既有 property patch，不额外改写基础字段', async () => {
    const persistedSchema = {
      id: 'sprite-1',
      type: ArtisItemType.SPRITE,
      name: 'original',
      property: { image: 'old.png' },
    } as ItemSchema;
    const item = {
      id: 'sprite-1',
      name: 'original',
      type: ArtisItemType.SPRITE,
      toSchema: vi.fn(() => persistedSchema),
    };
    const updateItemLoadingTips = vi.fn();
    const updateItemTransform = vi.fn();
    const updateSpriteImage = vi.fn(async () => undefined);
    const service = new ItemSchemaPatchService({
      store: { items: [item] } as never,
      updateItemLoadingTips,
      updateItemTransform,
      updateSpriteImage,
      updateVideoSource: vi.fn(async () => undefined),
      updateTextContent: vi.fn(async () => undefined),
      updateRichTextContent: vi.fn(async () => undefined),
      replaceSpriteSource: vi.fn(async () => undefined),
      updateSpriteFrameAnimation: vi.fn(),
      updateSpriteColorAdjustment: vi.fn(async () => undefined),
    });

    const updated = await service.changeItemPropertyBySchema({
      ...persistedSchema,
      name: 'must-not-be-applied-by-property-router',
      property: {
        image: 'new.png',
        loadingTips: { type: 'text', text: 'loading' },
        position: [12, 24],
      },
    } as ItemSchema);

    expect(updated).toEqual(['sprite-1']);
    expect(item.name).toBe('original');
    expect(updateItemLoadingTips).toHaveBeenCalledWith('sprite-1', { type: 'text', text: 'loading' });
    expect(updateItemTransform).toHaveBeenCalledWith('sprite-1', { position: [12, 24] }, undefined);
    expect(updateSpriteImage).toHaveBeenCalledWith('sprite-1', 'new.png');
  });
});

describe('ItemResourceService initial request ownership', () => {
  it('undo 后旧资源不得提交到同 ID 的 redo 元素', async () => {
    const firstItem = new SpriteItem({ id: 'sprite-1', name: 'first' });
    const secondItem = new SpriteItem({ id: 'sprite-1', name: 'second' });
    const store = { items: [firstItem] };
    const resolvers: (() => void)[] = [];
    const committedUrls: string[] = [];
    const applyAutoSizeByElementAsset = vi.fn();
    const loadingManager = new LoadingManager();
    const loadingTips = new LoadingTipController(loadingManager, vi.fn(), id => id);
    const loadingClose = vi.spyOn(loadingTips, 'close');
    const service = new ItemResourceService({
      store,
      renderer: { gotoEdit: vi.fn(), player: {} },
      getAssetManager: () => ({}) as never,
      interactionService: {},
      loadingTips,
      animationRefresher: { refreshByItem: vi.fn() },
      assetPort: {
        loadItemAsset: async (_id: string, url: string, { shouldApply }: ItemAssetRequestOptions = {}) => {
          await new Promise<void>(resolve => resolvers.push(resolve));
          if (!shouldApply?.()) {
            return { success: false, error: new Error('canceled') };
          }
          committedUrls.push(url);

          return { success: true, assetId: url };
        },
      },
      findPlayerItemById: vi.fn(),
      toVfxItemId: (id: string) => id,
      syncAllItemsFromPlayer: vi.fn(),
      applyAutoSizeByElementAsset,
      emitResourceError: vi.fn(),
      getPerfMonitor: () => undefined,
      mutationPort: { snapshot: vi.fn(() => []), recordDiff: vi.fn(), captureSink: vi.fn(), recordDelete: vi.fn() },
    } as never);

    const oldCompletion = service.loadInitialItemAsset('sprite-1', 'old.png', { assetType: AssetType.IMAGE });

    await vi.waitFor(() => expect(resolvers).toHaveLength(1));
    service.cancelPendingRequests('sprite-1');
    store.items = [secondItem];
    const redoCompletion = service.loadInitialItemAsset('sprite-1', 'new.png', { assetType: AssetType.IMAGE });

    await vi.waitFor(() => expect(resolvers).toHaveLength(2));

    resolvers[0]();
    await oldCompletion;
    expect(committedUrls).toEqual([]);
    expect(applyAutoSizeByElementAsset).not.toHaveBeenCalled();
    expect(loadingClose).not.toHaveBeenCalled();

    resolvers[1]();
    await redoCompletion;
    expect(committedUrls).toEqual(['new.png']);
    expect(applyAutoSizeByElementAsset).toHaveBeenCalledOnce();
    expect(secondItem.loadError).toBeNull();
    expect(loadingClose).toHaveBeenCalledOnce();
    expect(loadingManager.ids).toEqual([]);
    loadingTips.dispose();
  });
});
