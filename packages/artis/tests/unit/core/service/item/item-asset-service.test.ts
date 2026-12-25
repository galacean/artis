/**
 * Unit test for the ItemAssetService resource switching responsibility unit.
 *
 * The ItemAssetService is responsible for preparing new Textures, binding them, applying them to Components, and releasing old resources.
 * Do not write ArtisItem.property, call gotoEdit, or handle loading; ItemService centralizes those operations.
 * updateSpriteImage returns a Promise<boolean>(indicating success of image attachment); switchVideoAsset follows the same physics, no property/gotoEdit.
 */
import { it, vi, expect, describe } from 'vitest';
import type { ItemAssetRequestOptions } from '../../../../../src/core/service/item/types';
import { AssetManager, AssetType } from '../../../../../src/core/asset';
import { ItemAssetService } from '../../../../../src/core/service/item';
import type { ItemAssetLoadOptions } from '../../../../../src/core/service/item';
import { DefaultVFXItems, Texture } from '../../../../../src/shared';
import type { spec, VFXItem } from '../../../../../src/shared';
import type { Renderer } from '../../../../../src/core/renderer';
import type { InteractionService } from '../../../../../src/core/service/interaction';
import type { ArtisStore } from '../../../../../src/core/store';

/** The switchItemAsset transaction result shape (including commit and rollback export). */
interface PreparedItemAssetSwitch {
  texture: unknown;
  previousTexture?: unknown;
  commit: () => void;
  rollback: () => void;
}

/** The private `switchItemAsset` method on the `ItemAssetService` is used for testing purposes, specifically to spy on the method and assert its behavior. */
interface ItemAssetSwitchPort {
  switchItemAsset: (id: string, newUrl: string, options: ItemAssetLoadOptions & ItemAssetRequestOptions) => Promise<PreparedItemAssetSwitch | undefined>;
}

/**
 * Construct an ItemAssetService to control the PlayerItem query results.
 *
 * @param findPlayerItemById - Returns a runtime query function for PlayerItem by element ID.
 */
function createAssetService (
  findPlayerItemById: (id: string) => unknown = () => undefined,
  assetManager: AssetManager | Record<string, unknown> = {},
  previewResourceResolver?: (url: string) => string | Promise<string>,
) {
  const gotoEdit = vi.fn();
  const service = new ItemAssetService({
    store: { items: [] } as unknown as ArtisStore,
    renderer: { gotoEdit, player: { renderer: { engine: {} } } } as unknown as Renderer,
    assetManager: assetManager instanceof AssetManager ? assetManager : {
      resolveResource: (url: string) => url,
      resolveSceneResources: (scene: spec.JSONScene) => scene,
      ...assetManager,
    } as unknown as AssetManager,
    interactionService: { getWorldSizeByPixelSize: vi.fn((p: unknown) => p) } as unknown as InteractionService,
    findPlayerItemById: findPlayerItemById as unknown as (id: string) => VFXItem | undefined,
    registerMapping: vi.fn(),
    previewResourceResolver,
  });

  return { service, gotoEdit };
}

/** Create an interface stub for recording resources of image and video component behaviors. */
function createComponentStub () {
  return {
    setTexture: vi.fn(),
    setLoop: vi.fn(),
    setMuted: vi.fn(),
    pauseVideo: vi.fn(),
  };
}

describe('ItemAssetService · 切换力学层契约', () => {
  it.each(['cors', 'decode'])('调色图片 %s 失败仅探测一次，保留业务与预览地址并允许重试', async mode => {
    const component = createComponentStub();
    const previewUrl = 'https://cdn.example/preview.png';
    const resourceUrl = 'https://assets.example/original.png';
    const { service } = createAssetService(() => ({ getComponent: () => component }), {
      findLoadedAssetByUrl: vi.fn(),
    }, () => previewUrl);
    const fetch = mode === 'cors'
      ? vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
      : vi.fn().mockResolvedValue({ ok: true, status: 200 });

    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('Image', class {
      onerror?: () => void;
      /** Simulate media load failure independently of HTTP probe results. */
      set src (_url: string) { queueMicrotask(() => this.onerror?.()); }
    });
    try {
      for (let attempt = 1; attempt <= 2; attempt++) {
        const result = await service.loadItemAsset('image', resourceUrl, {
          assetType: AssetType.IMAGE,
          colorAdjustment: { hue: 0, saturation: 0, brightness: 10, contrast: 0 },
        });

        expect(result).toMatchObject({ success: false, resourceUrl, requestUrl: previewUrl });
        expect(result.status).toBeUndefined();
        expect(fetch).toHaveBeenCalledTimes(attempt);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([true, false])('创建动效实例时克隆缓存场景并保留可见状态 %s', async visible => {
    const cachedScene = {
      compositions: [{ id: 'main' }],
      marker: { value: 1 },
    } as unknown as spec.JSONScene & { marker: { value: number } };
    const setVisible = vi.fn();
    const createEffects = vi.spyOn(DefaultVFXItems, 'createEffects').mockImplementation(async (_composition, scene) => {
      ;(scene as unknown as { marker: { value: number } }).marker.value = 2;

      return {
        setInstanceId: vi.fn(),
        getInstanceId: vi.fn(() => 'sub-composition'),
        dispose: vi.fn(),
        transform: { setScale: vi.fn() },
        setParent: vi.fn(),
        setVisible,
      } as unknown as VFXItem;
    });
    const assetManager = {
      loadEffectAsset: vi.fn(async () => ({
        id: 'effect-asset',
        effectData: cachedScene,
        mainCompositionSize: [100, 100],
      })),
      bindAssetToElement: vi.fn(),
      purgeUnused: vi.fn(),
    };
    const placeholder = { getInstanceId: vi.fn(() => 'placeholder') };
    const item = {
      id: 'effects-1',
      visible,
      subCompositionItemId: '',
      property: { width: 100, height: 100 },
    };
    const composition = {
      camera: { getInverseVPRatio: vi.fn(() => ({ multiply: vi.fn(() => ({ x: 1, y: 1 })) })) },
    };
    const service = new ItemAssetService({
      store: { items: [item] } as unknown as ArtisStore,
      renderer: { player: { getCompositions: () => [composition] } } as unknown as Renderer,
      assetManager: assetManager as unknown as AssetManager,
      interactionService: { getWorldSizeByPixelSize: vi.fn() } as unknown as InteractionService,
      findPlayerItemById: vi.fn(() => placeholder as unknown as VFXItem),
      registerMapping: vi.fn(),
    });

    try {
      await service.loadEffectsAsset('effects-1', 'effect.json', { name: '动效', worldSize: [100, 100] });

      expect(createEffects).toHaveBeenCalledOnce();
      expect(createEffects.mock.calls[0][1]).not.toBe(cachedScene);
      expect(cachedScene.marker.value).toBe(1);
      expect(setVisible.mock.calls).toEqual(visible ? [] : [[false]]);
    } finally {
      createEffects.mockRestore();
    }
  });

  it('元素复用缓存图片，全部换源后才释放旧纹理', async () => {
    const texture = { width: 160, height: 90, dispose: vi.fn() } as unknown as Texture;
    const replacement = { width: 160, height: 90, dispose: vi.fn() } as unknown as Texture;
    const assetManager = new AssetManager();
    const sharedId = assetManager.registerAsset('cached.png', { type: AssetType.IMAGE, texture });
    const replacementId = assetManager.registerAsset('next.png', { type: AssetType.IMAGE, texture: replacement });
    const first = createComponentStub();
    const second = createComponentStub();
    const playerItems = new Map([['id-1', { getComponent: () => first }], ['id-2', { getComponent: () => second }]]);
    const { service } = createAssetService(id => playerItems.get(id), assetManager);

    for (const id of playerItems.keys()) {
      await expect(service.loadItemAsset(id, 'cached.png')).resolves.toEqual({ success: true, assetId: sharedId });
    }
    expect(first.setTexture).toHaveBeenLastCalledWith(texture);
    expect(second.setTexture).toHaveBeenLastCalledWith(texture);

    await expect(service.updateSpriteImage('id-1', 'next.png')).resolves.toBe(true);
    expect(first.setTexture).toHaveBeenLastCalledWith(replacement);
    expect(second.setTexture).toHaveBeenLastCalledWith(texture);
    expect(assetManager.getAsset(sharedId)?.users).toEqual(['id-2']);
    expect(texture.dispose).not.toHaveBeenCalled();

    await expect(service.updateSpriteImage('id-2', 'next.png')).resolves.toBe(true);
    expect(second.setTexture).toHaveBeenLastCalledWith(replacement);
    expect(assetManager.getAsset(sharedId)).toBeUndefined();
    expect(texture.dispose).toHaveBeenCalledOnce();
    expect(assetManager.getAsset(replacementId)?.users).toEqual(['id-1', 'id-2']);
  });

  it('首次视频加载配置 VideoComponent 并注册视频资源', async () => {
    const texture = { width: 640, height: 360, dispose: vi.fn() };
    const component = createComponentStub();
    const assetManager = {
      findLoadedAssetByUrl: vi.fn(),
      registerAsset: vi.fn(() => 'video-asset'),
      bindAssetToElement: vi.fn(),
    };

    vi.spyOn(Texture, 'fromVideo').mockResolvedValue(texture as never);
    const playerItem = { getComponent: () => component };
    const { service } = createAssetService(() => playerItem, assetManager);

    await expect(service.loadItemAsset('id-1', 'movie.mp4', { assetType: AssetType.VIDEO })).resolves.toEqual({
      success: true,
      assetId: 'video-asset',
    });
    expect(component.setTexture).toHaveBeenCalledWith(texture);
    expect(component.setLoop).toHaveBeenCalledWith(true);
    expect(component.setMuted).toHaveBeenCalledWith(true);
    expect(component.pauseVideo).toHaveBeenCalledOnce();
    expect(assetManager.bindAssetToElement).toHaveBeenCalledWith('video-asset', 'id-1');
  });

  it('视频纹理没有有效内尺寸时返回可诊断错误且不注册资源', async () => {
    const texture = { width: 0, height: 360, dispose: vi.fn() };
    const assetManager = {
      findLoadedAssetByUrl: vi.fn(),
      registerAsset: vi.fn(),
      bindAssetToElement: vi.fn(),
    };

    vi.spyOn(Texture, 'fromVideo').mockResolvedValue(texture as never);
    const playerItem = { getComponent: () => createComponentStub() };
    const { service } = createAssetService(() => playerItem, assetManager);

    const result = await service.loadItemAsset('id-1', 'broken.mp4', { assetType: AssetType.VIDEO });

    expect(result.success).toBe(false);
    expect(result.error?.message).toContain('Video intrinsic size unavailable');
    expect(assetManager.registerAsset).not.toHaveBeenCalled();
  });

  it('Player 元素缺失和不支持的资源类型均返回失败结果', async () => {
    const { service } = createAssetService(() => undefined);

    await expect(service.loadItemAsset('missing', 'image.png')).resolves.toMatchObject({
      success: false,
      error: expect.objectContaining({ message: 'Player item \'missing\' not found.' }),
    });

    const playerItem = { getComponent: vi.fn(() => undefined), components: [] };
    const available = createAssetService(() => playerItem);

    await expect(available.service.loadItemAsset('id-1', 'asset.bin', { assetType: 'audio' as never })).resolves.toMatchObject({
      success: false,
      error: expect.objectContaining({ message: 'Unsupported asset type.' }),
    });
  });

  it('图片加载使用预览地址创建纹理，并在 Asset 中保留真实地址与 previewUrl', async () => {
    const texture = { width: 640, height: 360, dispose: vi.fn() };
    const fromImage = vi.spyOn(Texture, 'fromImage').mockResolvedValue(texture as never);
    const component = createComponentStub();
    const registerAsset = vi.fn(() => 'asset-preview');
    const assetManager = {
      findLoadedAssetByUrl: vi.fn(() => undefined),
      registerAsset,
      bindAssetToElement: vi.fn(),
    };
    const resolver = vi.fn((url: string) => `${url}.webp`);
    const playerItem = { getComponent: () => component };
    const { service } = createAssetService(() => playerItem, assetManager, resolver);

    await expect(service.loadItemAsset('id-1', 'https://cdn/image/origin', { assetType: AssetType.IMAGE })).resolves.toEqual({
      success: true,
      assetId: 'asset-preview',
    });
    expect(resolver).toHaveBeenCalledWith('https://cdn/image/origin');
    expect(fromImage).toHaveBeenCalledWith('https://cdn/image/origin.webp', expect.anything(), expect.anything());
    expect(registerAsset).toHaveBeenCalledWith('https://cdn/image/origin', expect.objectContaining({
      previewUrl: 'https://cdn/image/origin.webp',
    }));
    fromImage.mockRestore();
  });

  it('首次图片加载晚于取消完成时释放候选贴图且不注册、不绑定', async () => {
    let resolveTexture = (_texture: unknown) => {};
    const texturePromise = new Promise(resolve => {
      resolveTexture = resolve;
    });
    const texture = { width: 100, height: 80, dispose: vi.fn() };
    const fromImage = vi.spyOn(Texture, 'fromImage').mockReturnValue(texturePromise as never);
    const component = createComponentStub();
    const playerItem = { getComponent: vi.fn(() => component) };
    const assetManager = {
      findLoadedAssetByUrl: vi.fn(() => undefined),
      registerAsset: vi.fn(() => 'asset-1'),
      bindAssetToElement: vi.fn(),
    };
    const { service } = createAssetService(() => playerItem, assetManager);
    let current = true;

    const result = service.loadItemAsset('id-1', 'slow.png', { assetType: AssetType.IMAGE, shouldApply: () => current });

    current = false;
    resolveTexture(texture);

    await expect(result).resolves.toMatchObject({ success: false });
    expect(texture.dispose).toHaveBeenCalledOnce();
    expect(component.setTexture).not.toHaveBeenCalled();
    expect(assetManager.registerAsset).not.toHaveBeenCalled();
    expect(assetManager.bindAssetToElement).not.toHaveBeenCalled();
    fromImage.mockRestore();
  });

  it('updateSpriteImage: playerItem 缺失 → 返回 false,不触 switchItemAsset', async () => {
    const { service } = createAssetService(() => undefined);
    const spy = vi.spyOn(service as unknown as ItemAssetSwitchPort, 'switchItemAsset');

    await expect(service.updateSpriteImage('id-1', 'img.png')).resolves.toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it('updateSpriteImage: 成功 → setTexture + commit + 返回 true;不 gotoEdit(收敛在 ItemService)', async () => {
    const comp = createComponentStub();
    const { service, gotoEdit } = createAssetService(() => ({ getComponent: () => comp }));
    const commit = vi.fn();
    const rollback = vi.fn();

    vi.spyOn(service as unknown as ItemAssetSwitchPort, 'switchItemAsset')
      .mockResolvedValue({ texture: 'tex', previousTexture: 'old-tex', commit, rollback });
    const result = await service.updateSpriteImage('id-1', 'img.png');

    expect(result).toBe(true);
    expect(comp.setTexture).toHaveBeenCalledWith('tex');
    expect(commit).toHaveBeenCalled();
    expect(rollback).not.toHaveBeenCalled();
    expect(gotoEdit).not.toHaveBeenCalled();
  });

  it('switchVideoAsset: 成功 → VideoComponent setTexture/loop/muted/pause + commit;不 gotoEdit', async () => {
    const comp = createComponentStub();
    const { service, gotoEdit } = createAssetService(() => ({ getComponent: () => comp }));
    const commit = vi.fn();
    const rollback = vi.fn();

    vi.spyOn(service as unknown as ItemAssetSwitchPort, 'switchItemAsset')
      .mockResolvedValue({ texture: 'vtex', previousTexture: 'old-vtex', commit, rollback });
    const result = await service.switchVideoAsset('id-1', 'v.mp4');

    expect(result).toBe(true);
    expect(comp.setTexture).toHaveBeenCalledWith('vtex');
    expect(comp.setLoop).toHaveBeenCalledWith(true);
    expect(comp.setMuted).toHaveBeenCalledWith(true);
    expect(comp.pauseVideo).toHaveBeenCalled();
    expect(commit).toHaveBeenCalled();
    expect(rollback).not.toHaveBeenCalled();
    expect(gotoEdit).not.toHaveBeenCalled();
  });

  it('switchVideoAsset: switchItemAsset 失败(undefined) → 提前返回,不触 Component', async () => {
    const comp = createComponentStub();
    const { service } = createAssetService(() => ({ getComponent: () => comp }));

    vi.spyOn(service as unknown as ItemAssetSwitchPort, 'switchItemAsset')
      .mockResolvedValue(undefined);
    const result = await service.switchVideoAsset('id-1', 'v.mp4');

    expect(result).toBe(false);
    expect(comp.setTexture).not.toHaveBeenCalled();
    expect(comp.pauseVideo).not.toHaveBeenCalled();
  });

  it('updateSpriteImage: setTexture 失败时恢复旧贴图并回滚候选绑定', async () => {
    const error = new Error('setTexture failed');
    const comp = createComponentStub();

    comp.setTexture.mockImplementationOnce(() => {
      throw error;
    });
    const { service } = createAssetService(() => ({ getComponent: () => comp }));
    const commit = vi.fn();
    const rollback = vi.fn();

    vi.spyOn(service as unknown as ItemAssetSwitchPort, 'switchItemAsset').mockResolvedValue({
      texture: 'candidate',
      previousTexture: 'previous',
      commit,
      rollback,
    });

    await expect(service.updateSpriteImage('id-1', 'img.png')).rejects.toBe(error);

    expect(comp.setTexture.mock.calls.map(call => call[0])).toEqual(['candidate', 'previous']);
    expect(rollback).toHaveBeenCalledTimes(1);
    expect(commit).not.toHaveBeenCalled();
  });

  it('switchVideoAsset: 后续配置失败时恢复旧 gpuAsset 并回滚候选绑定', async () => {
    const error = new Error('setLoop failed');
    const comp = createComponentStub();

    comp.setLoop.mockImplementationOnce(() => {
      throw error;
    });
    const { service } = createAssetService(() => ({ getComponent: () => comp, components: [comp] }));
    const commit = vi.fn();
    const rollback = vi.fn();

    vi.spyOn(service as unknown as ItemAssetSwitchPort, 'switchItemAsset').mockResolvedValue({
      texture: 'candidate-video',
      previousTexture: 'previous-video',
      commit,
      rollback,
    });

    await expect(service.switchVideoAsset('id-1', 'video.mp4')).rejects.toBe(error);

    expect(comp.setTexture.mock.calls.map(call => call[0])).toEqual(['candidate-video', 'previous-video']);
    expect(rollback).toHaveBeenCalledTimes(1);
    expect(commit).not.toHaveBeenCalled();
  });

  it('commit 清理旧资源失败时仍保留新绑定且不向调用方抛错', async () => {
    const oldTexture = { id: 'old-texture' };
    const candidateTexture = { id: 'candidate-texture' };
    const oldAsset = { id: 'old', type: 'image', texture: oldTexture, users: ['id-1'] };
    const candidateAsset = { id: 'candidate', type: 'image', texture: candidateTexture, users: [] as string[] };
    const assetManager = {
      getBoundAssets: vi.fn(() => [oldAsset]),
      findLoadedAssetByUrl: vi.fn(() => candidateAsset),
      bindAssetToElement: vi.fn(() => candidateAsset.users.push('id-1')),
      unbindAssetFromElement: vi.fn(() => {
        throw new Error('old unbind failed');
      }),
      unloadAsset: vi.fn(),
    };
    const { service } = createAssetService(() => undefined, assetManager);

    const prepared = (await (service as unknown as ItemAssetSwitchPort).switchItemAsset('id-1', 'next.png', { assetType: AssetType.IMAGE })) as PreparedItemAssetSwitch;

    expect(prepared.previousTexture).toBe(oldTexture);
    expect(() => prepared.commit()).not.toThrow();
    expect(assetManager.bindAssetToElement).toHaveBeenCalledWith('candidate', 'id-1');
    expect(candidateAsset.users).toContain('id-1');
  });

  it('视频事务从 gpuAsset 读取旧贴图，rollback 只撤销候选绑定', async () => {
    const oldTexture = { id: 'old-video-texture' };
    const candidateTexture = { id: 'candidate-video-texture' };
    const oldAsset = { id: 'old-video', type: 'video', gpuAsset: oldTexture, users: ['id-1'] };
    const candidateAsset = { id: 'candidate-video', type: 'video', gpuAsset: candidateTexture, users: [] as string[] };
    const assetManager = {
      getBoundAssets: vi.fn(() => [oldAsset]),
      findLoadedAssetByUrl: vi.fn(() => candidateAsset),
      bindAssetToElement: vi.fn(() => candidateAsset.users.push('id-1')),
      unbindAssetFromElement: vi.fn(),
      unloadAsset: vi.fn(),
    };
    const { service } = createAssetService(() => undefined, assetManager);

    const prepared = (await (service as unknown as ItemAssetSwitchPort).switchItemAsset('id-1', 'next.mp4', { assetType: AssetType.VIDEO })) as PreparedItemAssetSwitch;

    prepared.rollback();

    expect(prepared.previousTexture).toBe(oldTexture);
    expect(assetManager.unbindAssetFromElement).toHaveBeenCalledTimes(1);
    expect(assetManager.unbindAssetFromElement).toHaveBeenCalledWith('candidate-video', 'id-1');
    expect(assetManager.unloadAsset).not.toHaveBeenCalled();
  });
});
