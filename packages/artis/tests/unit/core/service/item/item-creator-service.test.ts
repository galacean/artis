import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssetType } from '../../../../../src/core/asset';
import { FrameItem } from '../../../../../src/core/item';
import type { ItemAssetLoadOptions, ItemService } from '../../../../../src/core/service';
import { GeneratorType } from '../../../../../src/core/types';
import { DefaultVFXItems, FrameLayoutMode, Vector3 } from '../../../../../src/shared';
import { createItemService } from './item-service-fixture';

/** Test spies on private methods of ItemCreatorService. */
interface CreatorServiceSpyPort {
  /** Export the element resource loader. */
  loadItemAsset: (id: string, url: string, options?: ItemAssetLoadOptions) => Promise<void>;
  /** Load the export from the child scene. */
  loadFrameAsset: (...args: unknown[]) => Promise<unknown>;
  /** The element enters the Frame and exits. */
  moveItemsToFrame: (itemIds: string[], frameId: string) => void;
  /** Element to be fully rewritten. */
  syncAllItemsFromPlayer: () => void;
}

/** Make ItemService's creatorService an internally spyable private dependency port. @param service The under test ItemService */
function asCreatorSpyPort (service: ItemService): CreatorServiceSpyPort {
  return (service as unknown as { creatorService: CreatorServiceSpyPort }).creatorService;
}

function createRuntimeItem (id: string) {
  const component = {
    getInstanceId: vi.fn(() => `${id}-component`),
    fromData: vi.fn(),
    setText: vi.fn(),
    setFontFamily: vi.fn(),
    setTextHeight: vi.fn(),
    getLineCount: vi.fn(() => 2),
    textLayout: { lineHeight: 36 },
    setColor: vi.fn(),
    color: undefined,
  };

  return {
    getInstanceId: vi.fn(() => id),
    duration: 0,
    endBehavior: 0,
    definition: { content: {} },
    components: [component],
    transform: {
      size: { x: 100, y: 50 },
      setSize: vi.fn(),
      setPosition: vi.fn(),
      setRotation: vi.fn(),
      setScale: vi.fn(),
    },
    getComponent: vi.fn(() => component),
    addComponent: vi.fn(() => component),
  };
}

describe('ItemCreatorService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('创建视频元素时归一化 URL、透传配置并安排资源加载', async () => {
    const { service } = createItemService();
    const runtime = createRuntimeItem('video-runtime');

    vi.spyOn(DefaultVFXItems, 'createVideo').mockReturnValue(runtime as never);
    const load = vi.spyOn(asCreatorSpyPort(service), 'loadItemAsset').mockResolvedValue(undefined);

    const result = service.creatorService.createVideoItem('video-1', {
      name: 'Video',
      pixelPosition: [10, 20],
      rotation: 15,
      scale: [1, 1],
      width: 320,
      height: 180,
      worldSize: [320, 180],
      worldPosition: new Vector3(1, 2, 3),
      worldRotation: new Vector3(0, 0, 15),
      worldScale: new Vector3(1, 1, 1),
      videoUrl: '  movie.mp4  ',
      sizeMode: 'auto',
      muted: false,
      transparent: true,
      loadingTips: { type: 'text', text: 'loading' },
    });

    expect(result.artisItem.property).toMatchObject({
      video: 'movie.mp4',
      sizeMode: 'auto',
      muted: false,
      transparent: true,
      loadingTips: { type: 'text', text: 'loading' },
    });
    await result.resourcePromise;
    expect(load).toHaveBeenCalledWith('video-1', 'movie.mp4', { assetType: AssetType.VIDEO });
    expect(runtime.transform.setSize).toHaveBeenCalledWith(320, 180);
  });

  it('生成器根据类型选择名称并写入运行时 content 标记', () => {
    const { service } = createItemService();
    const runtime = createRuntimeItem('generator-runtime');

    vi.spyOn(DefaultVFXItems, 'createSprite').mockReturnValue(runtime as never);

    const item = service.creatorService.createGeneratorItem('generator-1', {
      pixelPosition: [0, 0],
      rotation: 0,
      scale: [1, 1],
      width: 100,
      height: 100,
      worldSize: [100, 100],
      worldPosition: new Vector3(),
      worldRotation: new Vector3(),
      worldScale: new Vector3(),
      generatorType: GeneratorType.VIDEO,
    });

    expect(item.name).toBe('视频生成器');
    expect(item.property.generatorType).toBe(GeneratorType.VIDEO);
    expect(runtime.definition.content).toMatchObject({
      generatorType: GeneratorType.VIDEO,
      isVideoGenerator: true,
    });
  });

  it('创建文本元素时使用默认字号与归一化排版数据', () => {
    const { service } = createItemService();
    const runtime = createRuntimeItem('text-runtime');

    vi.spyOn(DefaultVFXItems, 'createText').mockReturnValue(runtime as never);

    const item = service.creatorService.createTextItem('text-1', {
      name: 'Text',
      pixelPosition: [5, 6],
      rotation: 0,
      scale: [1, 1],
      width: 200,
      height: 0,
      worldSize: [200, 40],
      worldPosition: new Vector3(1, 2, 0),
      worldRotation: new Vector3(),
      property: {
        text: 'hello',
        lineHeight: 36,
        width: 200,
        position: [0, 0],
        fontSize: 40,
        fontFamily: 'Arial',
        color: [255, 255, 255, 1],
      },
    });

    expect(item.property.height).toBe(72);
    expect(item.property.lineHeight).toBe(36);
    expect(runtime.transform.setScale).toHaveBeenCalledWith(2, 2, 1);
    const component = runtime.getComponent.mock.results[0]?.value;

    expect(component.fromData).toHaveBeenCalledWith(expect.objectContaining({
      options: expect.objectContaining({ text: 'hello', fontSize: 40, textHeight: 36 }),
    }));
    expect(component.setText).toHaveBeenCalledWith('hello');
    expect(component.setTextHeight).toHaveBeenCalledWith(72);
  });

  it('创建卡片时使用透明占位 Sprite 并保留自动高度配置', () => {
    const { service } = createItemService();
    const runtime = createRuntimeItem('card-runtime');

    vi.spyOn(DefaultVFXItems, 'createSprite').mockReturnValue(runtime as never);

    const item = service.creatorService.createCardItem('card-1', {
      name: 'Card',
      pixelPosition: [0, 0],
      rotation: 0,
      scale: [1, 1],
      width: 200,
      height: 100,
      worldSize: [200, 100],
      worldPosition: new Vector3(),
      worldRotation: new Vector3(),
      worldScale: new Vector3(1, 1, 1),
      cardType: 'preview',
      autoHeight: true,
    });

    expect(item.property).toMatchObject({ cardType: 'preview', autoHeight: true });
    expect(runtime.getComponent().setColor).toHaveBeenCalled();
    expect(runtime.transform.setScale).toHaveBeenCalledWith(1, 1, 1);
  });

  it('创建 Frame 时透传布局配置并按模式设置背景色', () => {
    const { service } = createItemService({
      userPreferences: {
        item: {
          frame: {
            freeLayoutBackgroundColor: [0.1, 0.2, 0.3, 1],
            autoLayoutBackgroundColor: [0.4, 0.5, 0.6, 1],
          },
        },
      },
    });
    const runtime = createRuntimeItem('frame-runtime');

    vi.spyOn(DefaultVFXItems, 'createEmpty').mockReturnValue(runtime as never);
    vi.spyOn(FrameItem.prototype, 'bindFrameManager').mockImplementation(() => {});

    const item = service.creatorService.createFrameItemSync('frame-1', {
      name: 'Frame',
      pixelPosition: [0, 0],
      rotation: 0,
      scale: [1, 1],
      width: 500,
      height: 400,
      worldSize: [500, 400],
      worldPosition: new Vector3(),
      worldRotation: new Vector3(),
      worldScale: new Vector3(),
      layoutMode: FrameLayoutMode.AUTO,
      children: ['child-1'],
      autoLayoutConfig: { maxRowWidth: 500 },
      layoutInfos: { 'child-1': { row: 0, column: 0 } },
    });

    expect(item.property.layoutMode).toBe(FrameLayoutMode.AUTO);
    expect(item.property.children).toEqual(['child-1']);
    expect(runtime.addComponent).toHaveBeenCalled();
    expect(runtime.addComponent.mock.results[0]?.value.fills[0].color).toEqual({
      r: 0.4, g: 0.5, b: 0.6, a: 1,
    });
  });

  it('创建动效时缺省使用白色包装层背景', () => {
    const { service } = createItemService();
    const runtime = createRuntimeItem('effects-runtime');

    vi.spyOn(DefaultVFXItems, 'createEmpty').mockReturnValue(runtime as never);

    const { artisItem } = service.creatorService.createEffectsItem('effects-1', {
      name: 'Effects',
      pixelPosition: [0, 0],
      rotation: 0,
      scale: [1, 1],
      width: 100,
      height: 100,
      worldSize: [1, 1],
      worldPosition: new Vector3(),
      worldRotation: new Vector3(),
      worldScale: new Vector3(),
      effectsUrl: '',
      autoFit: false,
    });

    expect(artisItem.property.backgroundColor).toEqual([1, 1, 1, 1]);
    expect(runtime.addComponent.mock.results[0]?.value.fills[0].color).toEqual({ r: 1, g: 1, b: 1, a: 1 });
  });

  it('创建动效时应用显式透明包装层背景', () => {
    const { service } = createItemService();
    const runtime = createRuntimeItem('effects-runtime');

    vi.spyOn(DefaultVFXItems, 'createEmpty').mockReturnValue(runtime as never);

    const { artisItem } = service.creatorService.createEffectsItem('effects-1', {
      name: 'Effects',
      pixelPosition: [0, 0],
      rotation: 0,
      scale: [1, 1],
      width: 100,
      height: 100,
      worldSize: [1, 1],
      worldPosition: new Vector3(),
      worldRotation: new Vector3(),
      worldScale: new Vector3(),
      effectsUrl: '',
      autoFit: false,
      backgroundColor: [1, 1, 1, 0],
    });

    expect(artisItem.property.backgroundColor).toEqual([1, 1, 1, 0]);
    expect(runtime.addComponent.mock.results[0]?.value.fills[0].color).toEqual({ r: 1, g: 1, b: 1, a: 0 });
  });

  it('Frame 资源加载完成后移动子元素并同步运行时变换', async () => {
    const { service } = createItemService();
    const frame = { id: 'frame-1', subCompositionItemId: 'sub-1' } as never

    ;(service as unknown as { store: { items: unknown[] } }).store.items.push(frame);
    const load = vi.spyOn(asCreatorSpyPort(service), 'loadFrameAsset').mockResolvedValue(undefined);
    const move = vi.spyOn(asCreatorSpyPort(service), 'moveItemsToFrame').mockImplementation(() => {});
    const sync = vi.spyOn(asCreatorSpyPort(service), 'syncAllItemsFromPlayer').mockImplementation(() => {});

    await service.creatorService.loadFrameAssetFor(frame, {} as never, { worldSize: [320, 240], children: ['child-1'] });

    expect(load).toHaveBeenCalledWith('frame-1', {}, { compositionItemId: 'sub-1', worldSize: [320, 240] });
    expect(move).toHaveBeenCalledWith(['child-1'], 'frame-1');
    expect(sync).toHaveBeenCalledOnce();
  });

  it('Frame 被删除后忽略迟到的资源完成回调', async () => {
    const { service } = createItemService();
    const frame = { id: 'deleted-frame', subCompositionItemId: 'sub-1' } as never;

    vi.spyOn(asCreatorSpyPort(service), 'loadFrameAsset').mockResolvedValue(undefined);
    const move = vi.spyOn(asCreatorSpyPort(service), 'moveItemsToFrame').mockImplementation(() => {});
    const sync = vi.spyOn(asCreatorSpyPort(service), 'syncAllItemsFromPlayer').mockImplementation(() => {});

    await service.creatorService.loadFrameAssetFor(frame, {} as never, { worldSize: [320, 240], children: ['child-1'] });

    expect(move).not.toHaveBeenCalled();
    expect(sync).not.toHaveBeenCalled();
  });
});
