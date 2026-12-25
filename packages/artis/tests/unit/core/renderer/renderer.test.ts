import { it, vi, expect, describe } from 'vitest';
import { Renderer } from '../../../../src/core/renderer/renderer';
import { spec, Vector2 } from '../../../../src/shared';

/** Media playback-state snapshot shape matching MediaPlayState in src/core/renderer/renderer.ts. */
type MediaPlayState = { playing: boolean; currentTime: number };

/** Tests the private methods of the Renderer's media state (see src/core/renderer/renderer.ts for the actual signature). */
type RendererInternals = {
  captureMediaPlayStates (player: unknown): Map<string, MediaPlayState>;
  restoreMediaPlayStates (player: unknown, states: Map<string, MediaPlayState>, restoreVideoTime?: boolean): void;
};

/** Create a test double for an uninitialized WebGL Renderer. */
function createRenderer () {
  const player = {
    gotoAndPlay: vi.fn(),
    gotoAndStop: vi.fn(),
    getCompositions: vi.fn((): spec.Composition[] => []),
  };
  const playerAdapter = {
    player,
    playing: false,
    time: 0,
    resize: vi.fn(),
    dispose: vi.fn(),
  };
  const background = { dispose: vi.fn() };
  const renderer = Object.create(Renderer.prototype) as Renderer;

  Object.assign(renderer, {
    container: { offsetWidth: 800, offsetHeight: 600 },
    disposed: false,
    editGotoPlaying: true,
    playerAdapter,
    background,
  });

  return { renderer, player, playerAdapter, background };
}

describe('Renderer media state semantics', () => {
  it('gotoEdit 按编辑策略刷新，同时保持每个媒体元素原有播放态', () => {
    const { renderer, player } = createRenderer();
    const snapshot = new Map([['video-1', { playing: false, currentTime: 2.25 }]]);
    const capture = vi.spyOn(renderer as unknown as RendererInternals, 'captureMediaPlayStates').mockReturnValue(snapshot);
    const restore = vi.spyOn(renderer as unknown as RendererInternals, 'restoreMediaPlayStates').mockImplementation(() => undefined);

    renderer.gotoEdit(1.5);

    expect(capture).toHaveBeenCalledWith(player);
    expect(restore).toHaveBeenCalledWith(player, snapshot, true);
    expect(player.gotoAndPlay).toHaveBeenCalledWith(1.5);
  });

  it('preserveMediaPlayState=true 时才捕获并恢复媒体状态', () => {
    const { renderer, player, playerAdapter } = createRenderer();
    const snapshot = new Map([['video-1', { playing: true, currentTime: 3.5 }]]);
    const capture = vi.spyOn(renderer as unknown as RendererInternals, 'captureMediaPlayStates').mockReturnValue(snapshot);
    const restore = vi.spyOn(renderer as unknown as RendererInternals, 'restoreMediaPlayStates').mockImplementation(() => undefined);

    renderer.goto(3.5, false, true);

    expect(capture).toHaveBeenCalledWith(player);
    expect(restore).toHaveBeenCalledWith(player, snapshot, false);
    expect(player.gotoAndStop).toHaveBeenCalledWith(3.5);
    expect(playerAdapter.time).toBe(3.5);
    expect(playerAdapter.playing).toBe(false);
  });

  it('捕获并恢复视频当前播放时间', () => {
    const { renderer, player } = createRenderer();
    const setCurrentTime = vi.fn();
    const pauseVideo = vi.fn();
    const videoComponent = {
      video: { paused: true, ended: false },
      isVideoActive: true,
      getCurrentTime: vi.fn(() => 4.75),
      setCurrentTime,
      pauseVideo,
      playVideo: vi.fn(),
    };
    const item = {
      type: spec.ItemType.video,
      getInstanceId: () => 'video-1',
      getComponent: () => videoComponent,
      children: [],
    };

    player.getCompositions.mockReturnValue([{ items: [item] } as unknown as spec.Composition]);

    const states = (renderer as unknown as RendererInternals).captureMediaPlayStates(player);

    expect(states.get('video-1')).toEqual({ playing: false, currentTime: 4.75 })

    ; (renderer as unknown as RendererInternals).restoreMediaPlayStates(player, states, true);
    expect(setCurrentTime).toHaveBeenCalledWith(4.75);
    expect(pauseVideo).toHaveBeenCalledOnce();
  });

  it('缺省 goto 让 Player 决定媒体状态，不执行额外恢复', () => {
    const { renderer } = createRenderer();
    const capture = vi.spyOn(renderer as unknown as RendererInternals, 'captureMediaPlayStates');
    const restore = vi.spyOn(renderer as unknown as RendererInternals, 'restoreMediaPlayStates');

    renderer.goto(2, true);

    expect(capture).not.toHaveBeenCalled();
    expect(restore).not.toHaveBeenCalled();
  });
});

describe('Renderer viewport and lifecycle', () => {
  it('显式 resize 即使等于宿主当前尺寸也交给 PlayerAdapter 的缓存判定', () => {
    const { renderer, playerAdapter } = createRenderer();

    renderer.resize(new Vector2(800, 600));

    expect(playerAdapter.resize).toHaveBeenCalledWith(800, 600);
  });

  it('零或非有限 effectiveScale 不写入相机矩阵', () => {
    const { renderer, player } = createRenderer();
    const setViewportMatrix = vi.fn();

    player.getCompositions.mockReturnValue([{ camera: { setViewportMatrix } } as unknown as spec.Composition]);

    renderer.applyViewportToPlayer(
      { zoom: 1, translation: [0, 0], contentRatio: 0 },
      new Vector2(800, 600),
    );

    expect(setViewportMatrix).not.toHaveBeenCalled();
  });

  it('一个子系统 dispose 抛错时仍释放另一个子系统', () => {
    const { renderer, playerAdapter, background } = createRenderer();

    background.dispose.mockImplementation(() => {
      throw new Error('background dispose failed');
    });

    expect(() => renderer.dispose()).toThrow('background dispose failed');
    expect(playerAdapter.dispose).toHaveBeenCalledOnce();
  });
});
