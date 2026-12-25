// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { SceneEntry } from '../../../src/core/store/scene-editor-store';
import { IgnoredInteractionError } from '../../../src/artis/ignored-interaction-error';
import { SceneArtis } from '../../../src/artis/scene-artis';
import { SceneEditorStore } from '../../../src/core/store';
import { CommandService, HistoryManager } from '../../../src/core';
import type { Renderer, StateManager } from '../../../src/core';
import { registerGeometryCommands } from '../../../src/artis/wiring/register-commands';
import type { RegisterCommandsContext } from '../../../src/artis/wiring/register-commands';
import { EditingOperations } from '../../../src/artis/operations/editing-operations';

function createFixture (stateId = 'move') {
  const store = new SceneEditorStore();
  const entry: SceneEntry = {
    id: 'scene-a',
    scene: { compositions: [] } as never,
    items: [],
    source: 'origin',
    contentSize: [800, 600],
  };

  store.addScene(entry);
  store.setActiveIndex(0);
  store.playing = stateId === 'play';

  const states = {
    activeState: { id: stateId },
    activate: vi.fn((id: string): void => { states.activeState = { id }; }),
  };
  const renderer = { goto: vi.fn() };
  const artis = Object.create(SceneArtis.prototype) as SceneArtis;

  Object.assign(artis as unknown as { store: SceneEditorStore; states: StateManager; renderer: Renderer; reapplyPreferenceViewport: () => void; pendingSwitchRequests: number }, {
    store: store,
    states,
    renderer,
    reapplyPreferenceViewport: vi.fn(),
    pendingSwitchRequests: 0,
    stateBeforePlay: undefined,
    _lifecycleState: {
      _disposed: false,
      contextLost: false,
      rebuilding: false,
    },
    editor2D: undefined,
  });
  const gizmoManager = { configs: { set: vi.fn() } };

  Object.defineProperty(artis, 'gizmoManager', { value: gizmoManager, configurable: true });

  return { artis, store, states, renderer, gizmoManager };
}

describe('SceneArtis playback controls', () => {
  it('play/stop 更新会话状态、恢复编辑状态并同步 Player', () => {
    const fixture = createFixture();

    fixture.artis.play(5);
    expect(fixture.store.time).toBe(5);
    expect(fixture.store.playing).toBe(true);
    expect(fixture.states.activate).toHaveBeenNthCalledWith(1, 'play', { time: 5 });
    expect(fixture.renderer.goto).toHaveBeenNthCalledWith(1, 5, true);

    fixture.artis.stop(7);
    expect(fixture.store.time).toBe(7);
    expect(fixture.store.playing).toBe(false);
    expect(fixture.states.activate).toHaveBeenNthCalledWith(2, 'move', { time: 7 });
    expect(fixture.renderer.goto).toHaveBeenNthCalledWith(2, 7, false);
    expect((fixture.artis as unknown as { stateBeforePlay: string | undefined }).stateBeforePlay).toBeUndefined();
  });

  it('缺省时间沿用当前游标，seek 和 setPlaying 委托到当前播放态', () => {
    const fixture = createFixture();

    fixture.store.time = 2;
    const play = vi.spyOn(fixture.artis, 'play').mockImplementation(() => {});
    const stop = vi.spyOn(fixture.artis, 'stop').mockImplementation(() => {});

    fixture.artis.seek(4);
    expect(fixture.store.time).toBe(4);
    expect(fixture.renderer.goto).toHaveBeenCalledWith(4, false);
    fixture.artis.setPlaying(true);
    fixture.artis.setPlaying(false);
    expect(play).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('切换安全区只更新 viewport overlay 配置', () => {
    const fixture = createFixture();

    fixture.artis.setSafeAreaEnabled(true);

    expect(fixture.gizmoManager.configs.set).toHaveBeenCalledWith(
      expect.anything(),
      { safeAreaEnabled: true },
    );
  });

  it('播放态拦截编辑命令，仅允许名称更新和系统命令', () => {
    const fixture = createFixture('play');
    const assertEditable = (commandId: string, args?: unknown) =>
      (fixture.artis as unknown as { assertEditable: (id: string, args?: unknown) => void }).assertEditable(commandId, args);

    expect(() => assertEditable('item.delete', { itemId: 'item-a' })).toThrow(IgnoredInteractionError);
    expect(() => assertEditable('item.updateProperty', { itemId: 'item-a', property: { opacity: 0.5 } }))
      .toThrow(IgnoredInteractionError);
    expect(() => assertEditable('item.updateProperty', { itemId: 'item-a', property: { name: 'renamed' } }))
      .not.toThrow();
    expect(() => assertEditable('scene.switch', { targetIndex: 1 })).not.toThrow();
    const command = new CommandService(new HistoryManager());

    command.setEditableGuard(assertEditable);
    registerGeometryCommands({ commandService: command, getStateManager: () => fixture.states } as unknown as RegisterCommandsContext);
    const operations = new EditingOperations({ command, editor2D: { focus: vi.fn() } } as unknown as ConstructorParameters<typeof EditingOperations>[0]);

    expect(() => operations.openShapeGizmo()).toThrow('play-state');
    fixture.states.activeState = { id: 'hand' };
    expect(() => operations.openPenGizmo()).toThrow('play-state');
    fixture.artis.stop();
    operations.openShapeGizmo();
    expect(fixture.states.activeState.id).toBe('shape');
    fixture.store.getMutableEntry()!.readonly = true;
    expect(() => operations.openPenGizmo()).toThrow('readonly-scene');
    expect(() => assertEditable('item.create', {})).toThrow('readonly-scene');

    ;(fixture.artis as unknown as { pendingSwitchRequests: number }).pendingSwitchRequests = 1;
    expect(() => assertEditable('selection.set', { itemIds: ['item-a'] })).toThrow('scene-switch-pending');
    expect(() => assertEditable('scene.switch', { targetIndex: 1 })).not.toThrow();
  });
});
