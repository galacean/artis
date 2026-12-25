// @vitest-environment jsdom
import { afterEach, it, vi, expect, describe } from 'vitest';
import { ScreenshotRenderer } from '../../../../src/features/screenshot';
import type { spec, Player, Composition } from '../../../../src/shared';

/** Create an observable low-level screenshot renderer without bypassing WebGL initialization. */
function createScreenshotRenderer () {
  const canvas = document.createElement('canvas');
  const encode = vi.spyOn(canvas, 'toDataURL').mockReturnValue('data:image/png;base64,result');
  const player = {
    canvas,
    disposed: false,
    getCompositions: vi.fn(() => []),
    destroyCurrentCompositions: vi.fn(),
    resize: vi.fn(),
    loadScene: vi.fn().mockResolvedValue([]),
    gotoAndStop: vi.fn(),
    dispose: vi.fn(),
  } as unknown as Player;
  const renderer = new ScreenshotRenderer();
  const loseContext = vi.fn();

  Object.assign(renderer, {
    player,
    playerContext: { isContextLost: () => false, getExtension: () => ({ loseContext }) },
  });

  return { renderer, player, encode, loseContext };
}

/** Expose observable 2D drawing calls to the jsdom canvas. */
function mockCanvas2D () {
  const context = {
    fillStyle: '',
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  };

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((name: string) =>
    name === '2d' ? context : null) as unknown as HTMLCanvasElement['getContext']);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,result');

  return context;
}

function expectCoverDraw (
  drawImage: ReturnType<typeof vi.fn>,
  source: HTMLCanvasElement,
  sourceY: number,
): void {
  const [image, sx, sy, sw, sh, dx, dy, dw, dh] = drawImage.mock.calls[0];

  expect(image).toBe(source);
  expect(sx).toBeCloseTo(0);
  expect(sy).toBeCloseTo(sourceY);
  expect(sw).toBeCloseTo(390);
  expect(sh).toBeCloseTo(390);
  expect([dx, dy, dw, dh]).toEqual([0, 0, 1000, 1000]);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ScreenshotRenderer lifecycle', () => {
  it('构造时不预先分配截图 Player', () => {
    const renderer = new ScreenshotRenderer();

    expect((renderer as unknown as { player?: Player }).player).toBeUndefined();
    renderer.dispose();
  });

  it('场景加载失败时仍清理截图 Player 的临时资源', async () => {
    const { renderer, player, loseContext } = createScreenshotRenderer();

    vi.mocked(player.loadScene).mockRejectedValueOnce(new Error('load failed'));

    await expect(renderer.generate({} as spec.JSONScene, { sceneSize: [100, 100] }))
      .rejects.toThrow('load failed');

    expect(player.destroyCurrentCompositions).toHaveBeenCalledOnce();
    expect(player.dispose).toHaveBeenCalledOnce();
    expect(loseContext).toHaveBeenCalledOnce();
  });

  it('dispose 可重复调用且销毁后拒绝继续生成', async () => {
    const { renderer, player } = createScreenshotRenderer();

    renderer.dispose();
    renderer.dispose();

    expect(player.dispose).toHaveBeenCalledOnce();
    await expect(renderer.generate({} as spec.JSONScene, { sceneSize: [100, 100] }))
      .rejects.toThrow('Cannot generate after dispose');
    expect(player.destroyCurrentCompositions).not.toHaveBeenCalled();
  });

  it('串行执行并发截图，第二个场景不会覆盖第一个在途 Player', async () => {
    const { renderer, player } = createScreenshotRenderer();
    const firstLoad = Promise.withResolvers<Composition[]>();

    vi.mocked(player.loadScene).mockReturnValueOnce(firstLoad.promise);

    const first = renderer.generate({ version: 'first' } as unknown as spec.JSONScene, { sceneSize: [100, 100] });
    const second = renderer.generate({ version: 'second' } as unknown as spec.JSONScene, { sceneSize: [100, 100] });

    await Promise.resolve();

    expect(player.loadScene).toHaveBeenCalledOnce();
    firstLoad.resolve([]);
    await expect(first).resolves.toBe('data:image/png;base64,result');
    await expect(second).resolves.toBe('data:image/png;base64,result');
    expect(player.loadScene).toHaveBeenCalledTimes(2);
    expect(vi.mocked(player.loadScene).mock.calls.map(([scene]) => (scene as unknown as spec.JSONScene).version))
      .toEqual(['first', 'second']);
    expect(player.dispose).toHaveBeenCalledOnce();
  });

  it('原尺寸 PNG 直接从离屏画布导出，队列空闲后释放 Player 和上下文', async () => {
    const { renderer, player, encode, loseContext } = createScreenshotRenderer();

    await expect(renderer.generate('scene', { sceneSize: [320, 180] })).resolves.toBe('data:image/png;base64,result');
    expect(encode).toHaveBeenCalledWith('image/png');
    expect(player.dispose).toHaveBeenCalledOnce();
    expect(loseContext).toHaveBeenCalledOnce();
    expect((renderer as unknown as { player?: Player }).player).toBeUndefined();
  });

  it('同一批次逐张等待时复用 Player，批次结算后释放上下文', async () => {
    const { renderer, player, loseContext } = createScreenshotRenderer();

    await renderer.withBatch(async () => {
      await renderer.generate('first');
      await renderer.generate('second');
      expect(player.dispose).not.toHaveBeenCalled();
      expect(loseContext).not.toHaveBeenCalled();
    });

    expect(vi.mocked(player.loadScene).mock.calls.map(([scene]) => scene)).toEqual(['first', 'second']);
    expect(player.destroyCurrentCompositions).toHaveBeenCalledTimes(2);
    expect(player.dispose).toHaveBeenCalledOnce();
    expect(loseContext).toHaveBeenCalledOnce();
  });

  it('把归一化 RGB 转成 CSS 0..255，alpha 保持 0..1', async () => {
    const { renderer } = createScreenshotRenderer();
    const context = mockCanvas2D();

    await renderer.generate({} as spec.JSONScene, {
      sceneSize: [100, 100],
      backgroundColor: [1, 0.5, -1, 0.25],
    });

    expect(context.fillStyle).toBe('rgba(255, 128, 0, 0.25)');
  });

  it('在途截图期间 dispose 会取消任务，结算后再释放 Player', async () => {
    const { renderer, player } = createScreenshotRenderer();
    const load = Promise.withResolvers<Composition[]>();

    vi.mocked(player.loadScene).mockReturnValueOnce(load.promise);

    const task = renderer.generate({} as spec.JSONScene, { sceneSize: [100, 100] });

    await Promise.resolve();
    renderer.dispose();

    expect(player.dispose).not.toHaveBeenCalled();
    load.resolve([]);
    await expect(task).rejects.toThrow('Cannot generate after dispose');
    expect(player.dispose).toHaveBeenCalledOnce();
    await expect(renderer.generate({} as spec.JSONScene, { sceneSize: [100, 100] }))
      .rejects.toThrow('Cannot generate after dispose');
  });
});

describe('ScreenshotRenderer 输出适配', () => {
  it('从场景读取逻辑尺寸，并缺省保持 cover 居中裁剪', async () => {
    const { renderer, player } = createScreenshotRenderer();
    const { drawImage } = mockCanvas2D();

    await renderer.generate({ compositions: [{ previewSize: [390, 2000] }] } as spec.JSONScene, {
      size: [1000, 1000],
    });

    expectCoverDraw(drawImage, player.canvas, 805);
  });

  it('cover + top 从长卡片顶部裁剪封面', async () => {
    const { renderer, player } = createScreenshotRenderer();
    const { drawImage } = mockCanvas2D();

    await renderer.generate(
      {} as spec.JSONScene,
      {
        sceneSize: [390, 2000],
        size: [1000, 1000],
        fit: 'cover',
        position: 'top',
      },
    );

    expectCoverDraw(drawImage, player.canvas, 0);
  });

  it('contain + top 保留完整长卡片并顶部对齐', async () => {
    const { renderer, player } = createScreenshotRenderer();
    const { drawImage } = mockCanvas2D();

    await renderer.generate(
      {} as spec.JSONScene,
      {
        sceneSize: [390, 2000],
        size: [1000, 1000],
        fit: 'contain',
        position: 'top',
      },
    );

    expect(drawImage).toHaveBeenCalledWith(player.canvas, 402.5, 0, 195, 1000);
  });
});
