import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssetManager, AssetType } from '../../../../src/core/asset';
import { resolveSceneResources } from '../../../../src/core/asset/resolve-scene-resources';
import { AssetImportService } from '../../../../src/core/service/asset-import-service';
import type { spec } from '../../../../src/shared';
import { Texture } from '../../../../src/shared';
import { ItemAssetService } from '../../../../src/core/service/item/item-asset-service';
import { ItemTextService } from '../../../../src/core/service/item/item-text-service';
import type { ItemTextServiceHost } from '../../../../src/core/service/item/types';

const reference = 'project-assets/item';
const resolve = (value: string): string => value.startsWith('project-assets/') ? `https://host.example/${value}` : value;

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('instance resource resolution', () => {
  it('keeps resource identity stable and isolates viewing hosts', () => {
    const a = new AssetManager(resolve);
    const b = new AssetManager(value => `https://other.example/${value}`);
    const id = a.registerAsset(reference, { type: AssetType.IMAGE });

    expect(a.resolveResource(reference)).toBe('https://host.example/project-assets/item');
    expect(b.resolveResource(reference)).toBe('https://other.example/project-assets/item');
    expect(a.getAsset(id)?.url).toBe(reference);
    expect(new AssetManager().resolveResource(reference)).toBe(reference);
    a.dispose(); b.dispose();
  });

  it('rejects an empty resolved address before loading', () => {
    expect(() => new AssetManager(() => '').resolveResource(reference)).toThrow('non-empty');
  });

  it('resolves media probes while preserving the uploaded reference', async () => {
    const probeImageSize = vi.fn(async () => ({ width: 120, height: 80 }));
    const service = new AssetImportService({ resolveResource: resolve, probeImageSize,
      provider: { uploadAsset: async () => ({ url: reference }) },
    });
    const session = service.createSession();

    expect(await session.uploadAsset('image', {} as File)).toEqual({ url: reference });
    expect(await session.probeSize('image', reference)).toEqual({ width: 120, height: 80 });
    expect(probeImageSize).toHaveBeenCalledWith(resolve(reference), session.signal);
    service.dispose();
  });

  it('resolves effect file and declared dependencies without changing its cache key', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({
      compositions: [], images: [{ id: 'image', url: reference }],
    }) }));

    vi.stubGlobal('fetch', fetch);
    const manager = new AssetManager(resolve);
    const asset = await manager.loadEffectAsset('project-assets/effect');

    expect(fetch).toHaveBeenCalledWith(resolve('project-assets/effect'), expect.any(Object));
    expect(asset.url).toBe('project-assets/effect');
    expect((asset.effectData as spec.JSONScene).images[0].url).toBe(resolve(reference));
    expect(await manager.loadEffectAsset('project-assets/effect')).toBe(asset);
    expect(fetch).toHaveBeenCalledTimes(1);
    manager.dispose();
  });

  it('loads and replaces video textures through resolved addresses while registering original references', async () => {
    const manager = new AssetManager(resolve);
    const fromVideo = vi.spyOn(Texture, 'fromVideo').mockImplementation(async () => ({ width: 120, height: 80, dispose: vi.fn() }) as unknown as Texture);
    const component = { setTexture: vi.fn(), setLoop: vi.fn(), setMuted: vi.fn(), pauseVideo: vi.fn() };
    const playerItem = { getComponent: () => component };
    const service = new ItemAssetService({ store: { items: [] }, renderer: { player: { renderer: { engine: {} } } },
      assetManager: manager, findPlayerItemById: () => playerItem,
    } as unknown as ConstructorParameters<typeof ItemAssetService>[0]);

    expect(await service.loadItemAsset('video', reference, { assetType: AssetType.VIDEO })).toMatchObject({ success: true });
    expect(fromVideo).toHaveBeenLastCalledWith(resolve(reference), expect.anything());
    expect(manager.getAssetsByElementId('video')[0].url).toBe(reference);
    expect(await service.switchVideoAsset('video', 'project-assets/replacement')).toBe(true);
    expect(fromVideo).toHaveBeenLastCalledWith(resolve('project-assets/replacement'), expect.anything());
    expect(manager.getAssetsByElementId('video')[0].url).toBe('project-assets/replacement');
    manager.dispose();
  });

  it('resolves font loading without changing the stored font reference', async () => {
    const font = { load: vi.fn(async () => font) };
    const requested: string[] = [];

    vi.stubGlobal('FontFace', class { constructor (_family: string, source: string) { requested.push(source); } load = font.load; });
    vi.stubGlobal('document', { fonts: { add: vi.fn() } });
    const service = new ItemTextService({ fontLoadMaxAttempts: 1, resolveResource: resolve } as ItemTextServiceHost);

    await service.loadFontFamily(reference, 'CustomFont');
    expect(requested).toEqual([`url(${JSON.stringify(resolve(reference))})`]);
  });

  it('resolves typed scene pools for screenshots and exports without rewriting metadata', () => {
    const scene = {
      images: [{ id: 'image', url: reference, webp: 'project-assets/preview', template: { background: { url: reference } } }],
      videos: [{ id: 'video', url: reference, hevc: { url: reference } }], audios: [{ id: 'audio', url: reference }],
      bins: [{ id: 'binary', url: reference }], fonts: [{ fontFamily: 'Custom', fontURL: reference }],
      compositions: [], metadata: { url: reference },
    } as unknown as spec.JSONScene;
    const resolved = resolveSceneResources(scene, resolve);

    expect(resolved.images[0].url).toBe(resolve(reference));
    expect(resolved.videos?.[0].hevc?.url).toBe(resolve(reference));
    expect(resolved.audios?.[0].url).toBe(resolve(reference));
    expect(resolved.bins?.[0].url).toBe(resolve(reference));
    expect(resolved.fonts?.[0]).toMatchObject({ fontURL: resolve(reference) });
    expect((resolved as unknown as { metadata: object }).metadata).toEqual({ url: reference });
    expect(scene.images[0].url).toBe(reference);
    expect(scene.fonts?.[0]).toMatchObject({ fontURL: reference });
  });
});
