// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { SceneEntry } from '../../../src/core/store/scene-editor-store';
import { SceneArtis } from '../../../src/artis/scene-artis';
import { RulerUpdateCommand } from '../../../src/core/command/commands/viewport/ruler-update-command';
import { normalizeRulerData } from '../../../src/core/types/page';
import { SceneSwitchCommand } from '../../../src/core/command';
import { CommandService } from '../../../src/core/command/command-service';
import { HistoryManager } from '../../../src/core/history';
import { SceneEditorStore } from '../../../src/core/store';
import type { Renderer, StateManager } from '../../../src/core';

type Deferred = {
  promise: Promise<void>;
  resolve: () => void;
  reject: (error: unknown) => void;
}

function deferred (): Deferred {
  let resolve = () => {};
  let reject = (_error: unknown) => {};
  // eslint-disable-next-line promise/param-names
  const promise = new Promise<void>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, resolve, reject };
}

function entry (id: string): SceneEntry {
  return {
    id,
    scene: { compositions: [] } as never,
    items: [],
    source: 'origin',
    contentSize: [800, 600],
  };
}

function createFixture (loadSceneEntry: (target: SceneEntry) => Promise<void>) {
  const store = new SceneEditorStore();
  const entries = [entry('a'), entry('b'), entry('c')];

  entries.forEach(current => store.addScene(current));
  store.setActiveIndex(0);
  store.time = 3;
  store.playing = true;

  const history = new HistoryManager();
  const command = new CommandService(history);
  const selection = {
    getSelectedIds: vi.fn(() => ['selected-a']),
    clearSelectedItems: vi.fn(),
    setSelectedItems: vi.fn(),
  };
  const view = {
    state: { zoom: 2, translation: [12, -8] as [number, number], contentRatio: 1, source: 'view' },
    reset: vi.fn(),
    applyViewport: vi.fn(),
  };
  const states = {
    activeState: { id: 'move' },
    activate: vi.fn(),
  };
  const playerAdapter = { currentScene: entries[0].scene };
  const renderer = { playerAdapter, goto: vi.fn() };
  const artis = Object.create(SceneArtis.prototype) as SceneArtis;

  Object.assign(artis as unknown as {
    store: SceneEditorStore;
    states: StateManager;
    renderer: Renderer;
    reapplyPreferenceViewport: () => void;
    pendingSwitchRequests: number;
  }, {
    store: store,
    item: { restoreLoadingFeedback: vi.fn(), waitForSchemaPatches: vi.fn(async () => {}) },
    command,
    editor2D: { getSelection: () => selection },
    view,
    states,
    renderer,
    switchChain: Promise.resolve(),
    switchRequestChain: Promise.resolve(),
    pendingSwitchRequests: 0,
    stateBeforePlay: 'move',
    loadSceneEntry: vi.fn(loadSceneEntry),
  });
  command.registerCommand('scene.switch', ({ targetIndex }) =>
    new SceneSwitchCommand({
      targetIndex,
      previousIndex: store.activeIndex,
      applySwitchScene: index => (artis as unknown as { applySwitchSceneByIndex: (index: number) => Promise<void> }).applySwitchSceneByIndex(index),
    }),
  );

  return { artis, store, history, selection, view, renderer, entries };
}

describe('SceneArtis scene switch transaction', () => {
  it('跨场景切换及撤销重做时恢复各自的标尺', async () => {
    const { artis, store, history } = createFixture(async () => {});
    const command = artis.command;
    const initialRuler = normalizeRulerData({ guides: { horizontal: [10], vertical: [20] } });

    store.ruler = initialRuler;
    command.registerCommand('ruler.update', ({ data }) => new RulerUpdateCommand(store, data));

    command.execute('ruler.update', { data: { origin: { x: 30, y: -40 }, guides: { horizontal: [50], vertical: [90] } } });
    const editedA = store.ruler;

    expect(await artis.switchScene('b')).toMatchObject({ ok: true });
    expect(store.ruler).toEqual(normalizeRulerData());

    await history.undo()?.completion;
    expect(store.activeSceneId).toBe('a');
    expect(store.ruler).toEqual(editedA);
    history.undo();
    expect(store.ruler).toEqual(initialRuler);
    history.redo();
    expect(store.ruler).toEqual(editedA);
    await history.redo()?.completion;
    expect(store.activeSceneId).toBe('b');
    expect(store.ruler).toEqual(normalizeRulerData());
  });

  it('按当前激活场景导出单个、按 id、按 index 及全部副本', () => {
    const fixture = createFixture(async () => {});
    const current = fixture.artis.exportScene();
    const byId = fixture.artis.exportSceneById('b');
    const byIndex = fixture.artis.exportSceneByIndex(2);
    const all = fixture.artis.exportAllScenes();

    expect(current).toEqual(fixture.entries[0].scene);
    expect(byId).toEqual(fixture.entries[1].scene);
    expect(byIndex).toEqual(fixture.entries[2].scene);
    expect(all).toHaveLength(3);
    expect(fixture.artis.exportSceneById('missing')).toBeUndefined();
    expect(fixture.artis.exportSceneByIndex(-1)).toBeUndefined();
    expect(fixture.artis.exportSceneByIndex(3)).toBeUndefined();
    expect(all[0]).not.toBe(fixture.entries[0].scene);
  });

  it('快速 A→B→C 时在实际执行点捕获 previousIndex', async () => {
    const loads = [deferred(), deferred()];
    let loadIndex = 0;
    const fixture = createFixture(async target => {
      const current = loads[loadIndex++];

      await current.promise;
      fixture.renderer.playerAdapter.currentScene = target.scene;
    });

    void fixture.artis.switchScene('b');
    void fixture.artis.switchScene('c');
    await vi.waitFor(() => {
      expect(loadIndex).toBe(1);
    });

    loads[0].resolve();
    await loads[0].promise;
    await vi.waitFor(() => {
      expect(fixture.store.activeSceneId).toBe('b');
      expect(loadIndex).toBe(2);
    });

    loads[1].resolve();
    await (fixture.artis as unknown as { switchRequestChain: Promise<void> }).switchRequestChain;
    await Promise.resolve();

    expect(fixture.store.activeSceneId).toBe('c');
    const commands = fixture.history.getHistory() as SceneSwitchCommand[];

    expect(commands).toHaveLength(2);
    expect((commands[0] as unknown as { args: { previousIndex: number } }).args.previousIndex).toBe(0);
    expect((commands[1] as unknown as { args: { previousIndex: number } }).args.previousIndex).toBe(1);
  });

  it('加载失败时保留 active/history，并恢复视口、播放态和选区', async () => {
    const error = new Error('target load failed');
    const fixture = createFixture(async () => {
      throw error;
    });

    void fixture.artis.switchScene('b');
    await (fixture.artis as unknown as { switchRequestChain: Promise<void> }).switchRequestChain;
    await Promise.resolve();

    expect(fixture.store.activeSceneId).toBe('a');
    expect(fixture.store.time).toBe(3);
    expect(fixture.store.playing).toBe(true);
    expect(fixture.history.getHistory()).toEqual([]);
    expect(fixture.view.applyViewport).toHaveBeenCalledWith(2, expect.anything(), undefined, 'view');
    expect(fixture.renderer.goto).toHaveBeenCalledWith(3, true);
    expect(fixture.selection.setSelectedItems).toHaveBeenCalledWith(['selected-a']);
    expect(fixture.artis.item.restoreLoadingFeedback).toHaveBeenCalledOnce();
  });
});
