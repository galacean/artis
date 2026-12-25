import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditingOperations } from '../../../../src/artis/operations/editing-operations';
import { LoadingTipController } from '../../../../src/core/gizmo/loading-tip-controller';
import type { LoadingImageLoader } from '../../../../src/core/asset/load-sprite-texture';
import { LoadingManager, LoadingTextTipType, Vector2 } from '../../../../src/shared';
import type { Texture } from '../../../../src/shared';

const controllers: LoadingTipController[] = [];

afterEach(() => controllers.splice(0).forEach(controller => controller.dispose()));

function fixture (loader: LoadingImageLoader = vi.fn()) {
  const manager = new LoadingManager();
  const controller = new LoadingTipController(manager, loader, id => `runtime-${id}`);

  controllers.push(controller);

  return { manager, controller };
}

function resource () {
  const texture = {} as Texture;

  return { texture, start: vi.fn<(onFrame: (texture: Texture) => void) => void>(), dispose: vi.fn() };
}

describe('LoadingTipController lifecycle', () => {
  it('Operations 按元素 ID 打开、更新并关闭运行时文字提示', async () => {
    const { manager, controller } = fixture();
    const operations = new EditingOperations({ loadingTips: controller } as never);

    await operations.openLoadingGizmo('item', { text: 'loading' });
    expect(manager.get('runtime-item')).toMatchObject({ type: LoadingTextTipType.TEXT, text: 'loading' });
    await operations.updateLoadingGizmo('item', { text: '50%' });
    expect(manager.get('runtime-item')).toMatchObject({ text: '50%' });
    operations.closeLoadingGizmo('item');
    expect(manager.ids).toEqual([]);
  });

  it('图片提示失败时保留等待文案，重试后更新动画布局并释放资源', async () => {
    const image = resource();
    const loader = vi.fn<LoadingImageLoader>().mockRejectedValueOnce(new Error('decode failed')).mockResolvedValueOnce(image);
    const { manager, controller } = fixture(loader);
    const options = { type: 'image', url: '/icon', imageType: 'svg', fallbackText: 'waiting', iconSize: { width: 48, height: 32 } } as const;
    const session = controller.begin('item', options);

    await expect(session.ready).rejects.toThrow('decode failed');
    expect(manager.get('runtime-item')).toMatchObject({ type: LoadingTextTipType.TEXT, text: 'waiting' });

    await session.update(options);
    expect(loader).toHaveBeenLastCalledWith('/icon', expect.objectContaining({ imageType: 'svg' }));
    expect(manager.get('runtime-item')).toMatchObject({ type: LoadingTextTipType.TEXTURE, texture: image.texture, size: new Vector2(48, 32) });
    expect(image.start).toHaveBeenCalledOnce();
    const nextFrame = {} as Texture;

    await session.update({ iconSize: { width: 24, height: 16 }, position: new Vector2(8, 9) });
    image.start.mock.calls[0][0](nextFrame);
    expect(manager.get('runtime-item')).toMatchObject({ texture: nextFrame, position: new Vector2(8, 9), size: new Vector2(24, 16) });
    await session.update({ iconSize: undefined, position: undefined });
    expect(manager.get('runtime-item')).toMatchObject({ texture: nextFrame, position: undefined, size: undefined });
    expect(loader).toHaveBeenCalledTimes(2);

    await session.update({ text: '完成' });
    expect(manager.get('runtime-item')).toMatchObject({ type: LoadingTextTipType.TEXT, text: '完成' });
    expect(image.dispose).toHaveBeenCalledOnce();
    session.close();
    expect(session.active).toBe(false);
    expect(manager.ids).toEqual([]);
  });

  it('清空提示时结束所有会话并释放各自的图片资源', async () => {
    const first = resource();
    const second = resource();
    const loader = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    const { manager, controller } = fixture(loader);
    const a = controller.begin('a', { type: 'image', url: 'a.png' });
    const b = controller.begin('b', { type: 'image', url: 'b.png' });

    await Promise.all([a.ready, b.ready]);
    expect(manager.ids).toEqual(['runtime-a', 'runtime-b']);
    controller.clear();
    expect(a.active).toBe(false);
    expect(b.active).toBe(false);
    expect(manager.ids).toEqual([]);
    expect(first.dispose).toHaveBeenCalledOnce();
    expect(second.dispose).toHaveBeenCalledOnce();
  });
});
