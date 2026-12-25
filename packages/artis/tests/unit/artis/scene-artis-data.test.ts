// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { SceneArtis } from '../../../src/artis/scene-artis';
import { spec } from '../../../src/shared';

describe('SceneArtis data and viewport contracts', () => {
  it('缺少或传入空 sources 时拒绝初始化，且不占用初始化机会', async () => {
    const artis = Object.create(SceneArtis.prototype) as SceneArtis;
    const beginRun = vi.fn(() => 0);

    Object.assign(artis, { beginRun });

    await expect(artis.run()).rejects.toThrow('requires at least one source');
    await expect(artis.run({ sources: [] })).rejects.toThrow('requires at least one source');
    expect(beginRun).not.toHaveBeenCalled();
  });

  it('按裁剪方向计算 contain-fit 比例，并忽略非法尺寸', () => {
    const setRatios = vi.fn();
    const artis = Object.create(SceneArtis.prototype) as SceneArtis;

    Object.assign(artis as unknown as { view: { size: { x: number; y: number }; setRatios: () => void } }, {
      view: {
        size: { x: 100, y: 100 },
        setRatios,
      },
    });

    artis.refreshContentScale([200, 100], spec.CameraClipMode.portrait);
    artis.refreshContentScale([200, 100], spec.CameraClipMode.landscape);
    artis.refreshContentScale([0, 100], spec.CameraClipMode.portrait);

    expect(setRatios).toHaveBeenNthCalledWith(1, { pixelRatio: 0.5, widthRatio: 1 });
    expect(setRatios).toHaveBeenNthCalledWith(2, { pixelRatio: 0.5, heightRatio: 0.5 });
    expect(setRatios).toHaveBeenCalledTimes(2);
  });

  it('尺寸自适应开关属于 SceneArtis，并写入场景偏好', () => {
    const setSizeAdapt = vi.fn();
    const artis = Object.create(SceneArtis.prototype) as SceneArtis;

    Object.defineProperty(artis, 'preferences', { value: { setSizeAdapt }, configurable: true });

    artis.setSizeAdaptEnabled(false);

    expect(setSizeAdapt).toHaveBeenCalledWith({ enabled: false });
  });

  it('返回场景会话状态，并按忽略名称过滤激活元素', () => {
    const activeItems = [{ id: 'a', name: 'keep' }, { id: 'b', name: 'ignore' }];
    const artis = Object.create(SceneArtis.prototype) as SceneArtis;

    Object.assign(artis as unknown as { store: unknown; preferences: unknown }, {
      store: {
        items: activeItems,
        activeSceneId: 'scene-a',
        time: 2,
        playing: true,
        activeScene: { id: 'scene-a' },
      },
      preferences: { page: { ignoredInteractionNames: ['ignore'] } },
    });

    expect(artis.activeSceneId).toBe('scene-a');
    expect(artis.time).toBe(2);
    expect(artis.playing).toBe(true);
    expect(artis.activeScene).toEqual({ id: 'scene-a' });
    expect((artis as unknown as { getActiveItems: () => unknown }).getActiveItems()).toEqual([{ id: 'a', name: 'keep' }]);

    (artis as unknown as { preferences: { page: { ignoredInteractionNames: string[] } } }).preferences.page.ignoredInteractionNames = [];
    expect((artis as unknown as { getActiveItems: () => unknown }).getActiveItems()).toBe(activeItems);
  });

  it('构造完整错误快照，并在单项采集失败时降级为空集合', () => {
    const scene = { compositions: [] };
    const entry = { id: 'scene-a', scene, source: 'origin', readonly: true };
    const artis = Object.create(SceneArtis.prototype) as SceneArtis;

    Object.assign(artis as unknown as { store: unknown }, {
      store: {
        exportAll: vi.fn(() => [scene]),
        exportEntries: vi.fn(() => [entry]),
        getMutableEntries: vi.fn(() => [entry]),
        activeSceneId: 'scene-a',
        time: 3,
        playing: false,
      },
      editor2D: { getSelection: () => ({ selectedIds: ['item-a'] }) },
      view: { widthRatio: 0.8, heightRatio: 0.6 },
    });

    expect((artis as unknown as { captureErrorSnapshot: () => unknown }).captureErrorSnapshot()).toEqual({
      variant: 'SceneArtis',
      snapshot: {
        scenes: [scene],
        sceneEntries: [entry],
        activeSceneId: 'scene-a',
        selectedItems: ['item-a'],
        widthRatio: 0.8,
        heightRatio: 0.6,
        sceneTime: 3,
        scenePlaying: false,
        standardProduct: true,
      },
    });

    (artis as unknown as { store: { exportAll: () => void } }).store.exportAll = () => {
      throw new Error('scene export failed');
    };
    (artis as unknown as { store: { exportEntries: () => void } }).store.exportEntries = () => {
      throw new Error('entry export failed');
    };
    (artis as unknown as { store: { getMutableEntries: () => void } }).store.getMutableEntries = () => {
      throw new Error('session failed');
    };
    (artis as unknown as { editor2D: { getSelection: () => void } }).editor2D.getSelection = () => {
      throw new Error('selection failed');
    };
    const degraded = (artis as unknown as { captureErrorSnapshot: () => unknown }).captureErrorSnapshot() as { snapshot: { scenes: unknown[]; sceneEntries: unknown[]; standardProduct?: boolean; selectedItems: unknown[] } };

    expect(degraded.snapshot.scenes).toEqual([]);
    expect(degraded.snapshot.sceneEntries).toEqual([]);
    expect(degraded.snapshot.standardProduct).toBeUndefined();
    expect(degraded.snapshot.selectedItems).toEqual([]);
  });

  it('重建捕获期间仅放行场景切换系统命令', () => {
    const artis = Object.create(SceneArtis.prototype) as SceneArtis;

    (artis as unknown as { capturingRecreationSwitch: boolean }).capturingRecreationSwitch = false;
    expect((artis as unknown as { isRecreationSystemCommand: (cmd: string) => boolean }).isRecreationSystemCommand('scene.switch')).toBe(false);
    (artis as unknown as { capturingRecreationSwitch: boolean }).capturingRecreationSwitch = true;
    expect((artis as unknown as { isRecreationSystemCommand: (cmd: string) => boolean }).isRecreationSystemCommand('scene.switch')).toBe(true);
    expect((artis as unknown as { isRecreationSystemCommand: (cmd: string) => boolean }).isRecreationSystemCommand('item.delete')).toBe(false);
  });

  it('按 adapted、previewSize 和 contentSize 依次解析预览尺寸与裁剪模式', () => {
    const artis = Object.create(SceneArtis.prototype) as SceneArtis;
    const resolvePreviewSize = (entry: unknown) => (artis as unknown as { resolvePreviewSize: (entry: unknown) => unknown }).resolvePreviewSize(entry);
    const resolveClipMode = (entry: unknown) => (artis as unknown as { resolveClipMode: (entry: unknown) => unknown }).resolveClipMode(entry);
    const adapted = {
      source: 'adapted',
      adapt: { viewSize: [10, 20] },
      scene: { compositions: [{ previewSize: [30, 40] }] },
      contentSize: [50, 60],
    };
    const preview = {
      source: 'origin',
      scene: { compositions: [{ previewSize: [30, 40], camera: { clipMode: spec.CameraClipMode.landscape } }] },
      contentSize: [50, 60],
    };
    const fallback = {
      source: 'origin',
      scene: { compositions: [{}] },
      contentSize: [50, 60],
    };

    expect(resolvePreviewSize(adapted)).toEqual([10, 20]);
    expect(resolvePreviewSize(preview)).toEqual([30, 40]);
    expect(resolvePreviewSize(fallback)).toEqual([50, 60]);
    expect(resolveClipMode(preview)).toBe(spec.CameraClipMode.landscape);
    expect(resolveClipMode(fallback)).toBe(spec.CameraClipMode.portrait);
  });

  it('解析对象源和 URL 源，并报告 HTTP 错误', async () => {
    const artis = Object.create(SceneArtis.prototype) as SceneArtis;

    Object.assign(artis, { resources: { resolve: (reference: string) => `https://assets.example${reference}` } });
    const source = { compositions: [] };
    const resolveScene = (value: unknown) => (artis as unknown as { resolveScene: (value: unknown) => unknown }).resolveScene(value);

    await expect(resolveScene(source)).resolves.toBe(source);
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => source })
      .mockResolvedValueOnce({ ok: false, status: 404, statusText: 'Not Found' }));
    await expect(resolveScene('/scene.json')).resolves.toEqual(source);
    expect(fetch).toHaveBeenCalledWith('https://assets.example/scene.json', expect.any(Object));
    await expect(resolveScene('/missing.json')).rejects.toThrow('404 Not Found');
    vi.unstubAllGlobals();
  });

  it('只读场景切换对应状态', () => {
    const activate = vi.fn();
    const artis = Object.create(SceneArtis.prototype) as SceneArtis;

    Object.assign(artis as unknown as { states: unknown; store: unknown }, {
      states: { activeState: { id: 'move' }, activate },
      store: { items: [] },
    });

    (artis as unknown as { applyReadonlyState: (state: unknown) => void }).applyReadonlyState({ id: 'scene-a', readonly: true });
    expect(activate).toHaveBeenNthCalledWith(1, 'readonly-view', { sceneId: 'scene-a', readonly: true });
    (artis as unknown as { states: { activeState: { id: string } } }).states.activeState.id = 'readonly-view';
    (artis as unknown as { applyReadonlyState: (state: unknown) => void }).applyReadonlyState({ id: 'scene-a', readonly: false });
    expect(activate).toHaveBeenNthCalledWith(2, 'move', { sceneId: 'scene-a', readonly: false });

  });
});
