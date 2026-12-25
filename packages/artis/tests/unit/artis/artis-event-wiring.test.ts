import { it, vi, expect, describe } from 'vitest';
import { registerBaseCommands } from '../../../src/artis/wiring/register-commands';
import { setupCommands } from '../../../src/artis/wiring/setup-commands';
import { setupCoreEventBindings, setupSelectionBindings } from '../../../src/artis/wiring/setup-event-bindings';
import type { CommandBindingContext, CommandBindingFactory, GizmoCommandBinder } from '../../../src/core/gizmo/gizmo-command-binder';
import { Box2, GizmoManager, rulerConfig } from '../../../src/shared';
import type { Gizmo } from '../../../src/shared';
import { Artis } from '../../../src/artis/artis';
import { CommandService } from '../../../src/core/command';
import type { Command, CommandLifecycleEvent, CommandSyncSource } from '../../../src/core/command';
import { HistoryManager } from '../../../src/core/history';
import { UserPreferencesManager } from '../../../src/core/preferences';

describe('Artis canonical event wiring', () => {
  function setupRealCommandWiring (sync = vi.fn()) {
    const history = new HistoryManager();
    const command = new CommandService(history);
    const emit = vi.fn();
    const item = { syncAllItemsFromPlayer: vi.fn() };
    const preferences = { page: { ignoredInteractionNames: [] as string[] } };
    const store = { items: [] };

    setupCommands({
      commandPersistence: { target: () => store, sync },
      command,
      preferences,
      history,
      item,
      emit,
      store,
      editor2D: { getSelection: () => ({}), getGizmoManager: vi.fn(() => ({})) },
      view: {},
      states: { get: () => ({}) },
      stateGizmos: { itemCreateType: undefined },
      assetImport: {},
      on: vi.fn(() => () => undefined),
    } as never, registerBaseCommands);

    return { command, history, emit, item, preferences, sync };
  }

  it.each([
    ['vendor.review.set', { syncSource: 'skip' }, 0, 0],
    ['viewport.vendor', { syncSource: 'store' }, 0, 3],
    ['vendor.transform', { syncSource: 'player' }, 3, 3],
    ['state.vendor', {}, 3, 3],
  ] as const)('自定义命令 %s 在执行、撤销和重做时按声明同步，省略时默认使用 player', (commandId, options, reads, writes) => {
    const { command, history, emit, item, sync } = setupRealCommandWiring();

    command.registerCommand(commandId, () => ({
      id: 'custom', commandId, ...options, execute: vi.fn(), undo: vi.fn(), redo: vi.fn(),
    }));
    command.execute(commandId, {});
    history.undo();
    history.redo();
    expect(item.syncAllItemsFromPlayer).toHaveBeenCalledTimes(reads);
    expect(sync).toHaveBeenCalledTimes(writes);
    expect(emit.mock.calls.filter(([event]) => event === 'scene.datachange')).toHaveLength(writes);
  });

  it('整批执行同步所有成功写入，撤销重做只同步入栈命令', () => {
    const { command, history, item, sync } = setupRealCommandWiring();
    const record = (syncSource: CommandSyncSource, isHistorical = true) => command.record({
      id: syncSource, commandId: 'vendor.edit', syncSource, isHistorical, execute: vi.fn(), undo: vi.fn(), redo: vi.fn(),
    });

    command.beginBatch();
    record('skip');
    record('player', false);
    record('store');
    expect(command.endBatch()?.syncSource).toBe('store');
    expect(item.syncAllItemsFromPlayer).toHaveBeenCalledOnce();
    history.undo();
    history.redo();
    expect(sync).toHaveBeenCalledTimes(3);
    expect(item.syncAllItemsFromPlayer).toHaveBeenCalledOnce();

    command.beginBatch();
    record('store', false);
    record('skip', false);
    expect(command.endBatch()).toBeUndefined();
    expect(sync).toHaveBeenCalledTimes(4);
    expect(item.syncAllItemsFromPlayer).toHaveBeenCalledOnce();
  });

  it('异步回写失败经命令错误通道上报，仍派发已生效的属性修改', async () => {
    const sync = vi.fn().mockImplementationOnce(() => {}).mockImplementation(() => { throw new Error('sync'); });
    const { command, emit } = setupRealCommandWiring(sync);
    const report = vi.fn();

    command.setErrorEventHandler(report);
    command.registerCommand('test.write', () => ({
      id: 'test', commandId: 'test.write', undo: vi.fn(), redo: vi.fn(),
      execute () {
        const sink = command.captureMutationSink();

        this.completion = Promise.resolve().then(() => sink?.({ type: 'item.property', itemId: 'x', propertyKeys: ['image'] }));
      },
    }));
    command.execute('test.write', {});
    await command.waitForPendingWrites();
    expect(report).toHaveBeenCalledWith(expect.any(Error), 'command-execute', { commandId: 'test.write' });
    expect(emit).toHaveBeenCalledWith('item.propertychange', { id: 'x', propertyKeys: ['image'] });
  });

  it('emits scene.datachange after command data synchronization', () => {
    let afterExecute: ((command: Command) => void) | undefined;
    const emit = vi.fn();
    const data = { items: [] };
    const ctx = {
      command: {
        registerCommand: vi.fn(),
        setCommandGuard: vi.fn(),
        setAfterExecute: (callback: (command: Command) => void) => {
          afterExecute = callback;
        },
        onCommandLifecycle: vi.fn(),
      },
      history: { addOnChange: vi.fn() },
      item: { syncAllItemsFromPlayer: vi.fn() },
      store: { items: data.items, toArtisData: () => data },
      emit,
      stateGizmos: { itemCreateType: undefined },
      states: { get: () => ({}) },
    };

    setupCommands(ctx as never, registerBaseCommands);
    afterExecute?.({ id: 'test.datachange_1', commandId: 'test.datachange', execute: vi.fn(), undo: vi.fn(), redo: vi.fn() });

    expect(ctx.item.syncAllItemsFromPlayer).toHaveBeenCalledOnce();
    expect(emit).toHaveBeenCalledWith('scene.datachange', data);
  });

  it.each(['undo', 'redo'] as const)('emits scene.datachange after %s synchronization', operationType => {
    let onHistoryChange: ((operation: { type: string }) => void) | undefined;
    const emit = vi.fn();
    const items = [{ id: 'item-1' }];
    const ctx = {
      command: {
        registerCommand: vi.fn(),
        setCommandGuard: vi.fn(),
        setAfterExecute: vi.fn(),
        onCommandLifecycle: vi.fn(),
      },
      history: {
        addOnChange: (callback: typeof onHistoryChange) => {
          onHistoryChange = callback;
        },
      },
      item: { syncAllItemsFromPlayer: vi.fn() },
      store: { items },
      emit,
      stateGizmos: { itemCreateType: undefined },
      states: { get: () => ({}) },
    };

    setupCommands(ctx as never, registerBaseCommands);
    onHistoryChange?.({ type: operationType });

    expect(ctx.item.syncAllItemsFromPlayer).toHaveBeenCalledOnce();
    expect(emit).toHaveBeenCalledWith('scene.datachange', { items });
    expect(emit).toHaveBeenCalledWith('history.change', { type: operationType });
  });

  it('emits item.propertychange for mutations collected from any command', async () => {
    let onCommandLifecycle: ((event: CommandLifecycleEvent) => void) | undefined;
    const emit = vi.fn();
    const ctx = {
      command: {
        registerCommand: vi.fn(),
        setCommandGuard: vi.fn(),
        setAfterExecute: vi.fn(),
        onCommandLifecycle: (callback: typeof onCommandLifecycle) => {
          onCommandLifecycle = callback;
        },
      },
      history: { addOnChange: vi.fn() },
      item: { syncAllItemsFromPlayer: vi.fn() },
      store: { items: [] },
      emit,
      stateGizmos: { itemCreateType: undefined },
      states: { get: () => ({}) },
    };

    setupCommands(ctx as never, registerBaseCommands);
    onCommandLifecycle?.({
      runId: 1,
      phase: 'execute',
      command: {} as Command,
      mutations: [],
      completion: Promise.resolve({
        mutations: [{
          type: 'item.property',
          itemId: 'text-1',
          propertyKeys: ['fontFamily', 'fontUrl'],
        }],
        deferredMutations: [],
      }),
    });
    await Promise.resolve();

    expect(emit).toHaveBeenCalledWith('item.propertychange', {
      id: 'text-1',
      propertyKeys: ['fontFamily', 'fontUrl'],
    });
  });

  it('emits batched property changes only after command completion', async () => {
    let onCommandLifecycle: ((event: CommandLifecycleEvent) => void) | undefined;
    const emit = vi.fn();
    let complete: (() => void) | undefined;
    const gate = new Promise<void>(resolve => {
      complete = resolve;
    });
    const completion: CommandLifecycleEvent['completion'] = gate.then(() => ({
      mutations: [
        { type: 'item.property', itemId: 'sprite-1', propertyKeys: ['image'] },
        { type: 'item.property', itemId: 'video-1', propertyKeys: ['video', 'width'] },
      ],
      deferredMutations: [],
    }));
    const ctx = {
      command: {
        registerCommand: vi.fn(),
        setCommandGuard: vi.fn(),
        setAfterExecute: vi.fn(),
        onCommandLifecycle: (callback: typeof onCommandLifecycle) => {
          onCommandLifecycle = callback;
        },
      },
      history: { addOnChange: vi.fn() },
      item: { syncAllItemsFromPlayer: vi.fn() },
      store: { items: [] },
      emit,
      stateGizmos: { itemCreateType: undefined },
      states: { get: () => ({}) },
    };

    setupCommands(ctx as never, registerBaseCommands);
    onCommandLifecycle?.({
      runId: 1,
      completion,
    } as CommandLifecycleEvent);

    await Promise.resolve();
    expect(emit).not.toHaveBeenCalled();

    complete?.();
    await completion;
    await Promise.resolve();
    expect(emit).toHaveBeenCalledWith('item.propertychange', {
      id: 'sprite-1',
      propertyKeys: ['image'],
    });
    expect(emit).toHaveBeenCalledWith('item.propertychange', {
      id: 'video-1',
      propertyKeys: ['video', 'width'],
    });
  });

  it('does not emit when a command records no effective mutation', async () => {
    let onCommandLifecycle: ((event: CommandLifecycleEvent) => void) | undefined;
    const emit = vi.fn();
    const completion = Promise.resolve({ mutations: [], deferredMutations: [] });
    const ctx = {
      command: {
        registerCommand: vi.fn(),
        setCommandGuard: vi.fn(),
        setAfterExecute: vi.fn(),
        onCommandLifecycle: (callback: typeof onCommandLifecycle) => {
          onCommandLifecycle = callback;
        },
      },
      history: { addOnChange: vi.fn() },
      item: { syncAllItemsFromPlayer: vi.fn() },
      store: { items: [] },
      emit,
      stateGizmos: { itemCreateType: undefined },
      states: { get: () => ({}) },
    };

    setupCommands(ctx as never, registerBaseCommands);
    onCommandLifecycle?.({
      runId: 1,
      phase: 'execute',
      command: {} as Command,
      mutations: [],
      completion,
    });
    await completion;
    await Promise.resolve();

    expect(emit).not.toHaveBeenCalled();
  });

  it('execute/undo/redo/replay 各发送一次规范属性、场景和历史事件', async () => {
    const { command, history, emit } = setupRealCommandWiring();
    let sequence = 0;

    command.registerCommand('test.property', (args: unknown) => {
      const itemId = (args as { itemId: string }).itemId;
      const record = () => {
        command.recordMutation({
          type: 'item.property',
          itemId,
          propertyKeys: ['position'],
        });
      };

      return {
        id: `test.property_${++sequence}`,
        commandId: 'test.property',
        execute: record,
        undo: record,
        redo: record,
        serializeReplay: () => ({ args: { itemId }, replayable: true }),
      };
    });

    const executedCommand = command.execute('test.property', { itemId: 'item-1' });

    await Promise.resolve();
    history.undo();
    await Promise.resolve();
    history.redo();
    await Promise.resolve();
    command.execute('test.property', executedCommand.serializeReplay!().args);
    await Promise.resolve();

    expect(emit.mock.calls.filter(call => call[0] === 'item.propertychange')).toEqual([
      ['item.propertychange', { id: 'item-1', propertyKeys: ['position'] }],
      ['item.propertychange', { id: 'item-1', propertyKeys: ['position'] }],
      ['item.propertychange', { id: 'item-1', propertyKeys: ['position'] }],
      ['item.propertychange', { id: 'item-1', propertyKeys: ['position'] }],
    ]);
    expect(emit.mock.calls.filter(call => call[0] === 'scene.datachange')).toHaveLength(4);
    expect(emit.mock.calls.filter(call => call[0] === 'history.change').map(call => call[1].type))
      .toEqual(['push', 'undo', 'redo', 'push']);
  });

  it('Composite undo 发布子命令记录的 transaction mutations', async () => {
    const { command, history, emit } = setupRealCommandWiring();

    command.registerCommand('test.recordedMutation', (args: unknown) => {
      const itemId = (args as { itemId: string }).itemId;
      const record = () => {
        command.recordMutation({
          type: 'item.property',
          itemId,
          propertyKeys: ['position'],
        });
      };

      return {
        id: `test.recordedMutation_${itemId}`,
        commandId: 'test.recordedMutation',
        execute: record,
        undo: record,
        redo: record,
      };
    });

    command.beginBatch();
    command.execute('test.recordedMutation', { itemId: 'a' });
    command.execute('test.recordedMutation', { itemId: 'b' });
    const composite = command.endBatch('test.compositeMutation');

    await Promise.resolve();
    emit.mockClear();

    history.undo();
    await composite?.completion;
    await Promise.resolve();

    expect(emit.mock.calls.filter(call => call[0] === 'item.propertychange')).toEqual([
      ['item.propertychange', { id: 'b', propertyKeys: ['position'] }],
      ['item.propertychange', { id: 'a', propertyKeys: ['position'] }],
    ]);
  });

  it.each([['store', 0], ['player', 2]] as const)('异步元素写在 completion 后发送最终属性并按 %s 再次同步场景', async (syncSource, reads) => {
    const { command, emit, item } = setupRealCommandWiring();
    let complete!: () => void;
    const gate = new Promise<void>(resolve => {
      complete = resolve;
    });
    let executedCommand!: Command;

    command.registerCommand('test.asyncProperty', () => {
      executedCommand = {
        id: 'test.asyncProperty_1',
        commandId: 'test.asyncProperty',
        syncSource,
        completion: Promise.resolve(),
        execute: () => {
          const mutationSink = command.captureMutationSink();

          executedCommand.completion = gate.then(() => {
            mutationSink?.({
              type: 'item.property',
              itemId: 'sprite-1',
              propertyKeys: ['width', 'height', 'image'],
            });
          });
        },
        undo: vi.fn(),
        redo: vi.fn(),
      };

      return executedCommand;
    });

    command.execute('test.asyncProperty', {});
    await Promise.resolve();
    expect(emit.mock.calls.filter(call => call[0] === 'item.propertychange')).toHaveLength(0);
    expect(emit.mock.calls.filter(call => call[0] === 'scene.datachange')).toHaveLength(1);

    complete();
    await executedCommand.completion;
    await Promise.resolve();

    expect(emit.mock.calls.filter(call => call[0] === 'item.propertychange')).toEqual([
      ['item.propertychange', {
        id: 'sprite-1',
        propertyKeys: ['width', 'height', 'image'],
      }],
    ]);
    expect(emit.mock.calls.filter(call => call[0] === 'scene.datachange')).toHaveLength(2);
    expect(item.syncAllItemsFromPlayer).toHaveBeenCalledTimes(reads);
  });

  it('routes renderer restoration through one internal completion entry', () => {
    const playerCallbacks = new Map<string, () => void>();
    const handleRendererContextRestored = vi.fn();
    const emit = vi.fn();
    const ctx = {
      preferences: new UserPreferencesManager(),
      editor2D: { getConfigManager: () => new GizmoManager().configs },
      view: { on: vi.fn() },
      renderer: {
        playerAdapter: {
          on: (event: string, callback: () => void) => playerCallbacks.set(event, callback),
        },
      },
      states: { on: vi.fn() },
      interaction: {},
      emit,
      handleRendererContextLost: vi.fn(),
      handleRendererContextRestored,
    };

    setupCoreEventBindings(ctx as never);
    playerCallbacks.get('contextRestored')?.();

    expect(handleRendererContextRestored).toHaveBeenCalledOnce();
    expect(emit).not.toHaveBeenCalledWith('renderer.contextrestored', expect.anything());
  });

  it('delegates StateManager changes to the variant hook', () => {
    let stateChange: ((event: unknown) => void) | undefined;
    const handleStateChange = vi.fn();
    const ctx = {
      preferences: new UserPreferencesManager(),
      editor2D: { getConfigManager: () => new GizmoManager().configs },
      view: { on: vi.fn() },
      renderer: { playerAdapter: { on: vi.fn() } },
      states: {
        on: (_event: string, callback: (event: unknown) => void) => {
          stateChange = callback;
        },
      },
      interaction: {},
      emit: vi.fn(),
      handleRendererContextLost: vi.fn(),
      handleRendererContextRestored: vi.fn(),
      handleStateChange,
    };
    const event = { previousState: { id: 'move' }, currentState: { id: 'imageCut' }, transition: 'set' };

    setupCoreEventBindings(ctx as never);
    stateChange?.(event);

    expect(handleStateChange).toHaveBeenCalledExactlyOnceWith(event);
  });

  it('keeps locked elements out of pointer selection across load, lock, unlock and removal', () => {
    const listeners = new Map<string, () => void>();
    const ownedByPlugin = 'plugin';
    const selection = {
      on: vi.fn(), off: vi.fn(),
      ignoreIds: [ownedByPlugin],
      addIgnoreIds(ids: string[]) { this.ignoreIds.push(...ids); },
      deleteIgnoreIds(ids: string[]) { this.ignoreIds = this.ignoreIds.filter(id => !ids.includes(id)); },
      getSelectedIds: () => ['free', 'other'],
      setSelectedItems: vi.fn(),
    };
    const bg = { id: 'bg', vfxItemId: 'background', isLocked: true };
    const movable = { id: 'free-item', vfxItemId: 'free', isLocked: false };
    const store = { items: [bg, movable, { id: 'mask', vfxItemId: ownedByPlugin, isLocked: true }] };
    const dispose = setupSelectionBindings({
      editor2D: { getSelection: () => selection }, store,
      on(event: string, listener: () => void) {
        listeners.set(event, listener);

        return () => listeners.delete(event);
      },
    } as never);

    listeners.get('artis.ready')!();
    expect(selection.ignoreIds).toEqual([ownedByPlugin, 'background']);
    bg.isLocked = false;
    movable.isLocked = true;
    listeners.get('scene.datachange')!();
    expect(selection.ignoreIds).toEqual([ownedByPlugin, 'free']);
    expect(selection.setSelectedItems).toHaveBeenCalledWith(['other']);
    store.items = [bg];
    listeners.get('scene.datachange')!();
    expect(selection.ignoreIds).toEqual([ownedByPlugin]);
    bg.isLocked = true;
    bg.vfxItemId = 'reloaded';
    listeners.get('scene.datachange')!();
    expect(selection.ignoreIds).toEqual([ownedByPlugin, 'reloaded']);
    dispose();
    expect(listeners.size).toBe(0);
    expect(selection.ignoreIds).toEqual([ownedByPlugin]);
  });

  it('synchronizes ruler preferences and disposes core and selection event subscriptions', () => {
    const viewOff = vi.fn();
    const playerOff = vi.fn();
    const stateOff = vi.fn();
    const selectionOff = vi.fn();
    const selection = { on: vi.fn(), off: selectionOff };
    const configs = new GizmoManager().configs;
    const preferences = new UserPreferencesManager({ ruler: { enabled: false, linesVisible: false } });
    const ctx = {
      preferences,
      on: () => vi.fn(),
      editor2D: { getConfigManager: () => configs, getSelection: () => selection },
      view: { on: vi.fn(), off: viewOff },
      renderer: { playerAdapter: { on: vi.fn(), off: playerOff } },
      states: { on: vi.fn(), off: stateOff },
      interaction: {},
      item: {},
      emit: vi.fn(),
      handleRendererContextLost: vi.fn(),
      handleRendererContextRestored: vi.fn(),
      handleStateChange: vi.fn(),
    };

    const disposeCore = setupCoreEventBindings(ctx as never);
    const disposeSelection = setupSelectionBindings(ctx as never);

    expect(configs.get(rulerConfig)).toMatchObject({ enabled: false, linesVisible: false });
    preferences.setRuler({ enabled: true });
    expect(configs.get(rulerConfig)).toMatchObject({ enabled: true, linesVisible: false });
    // Gizmo automatically shows guides when a new guide is created; synchronize this back to user preferences.
    configs.set(rulerConfig, { linesVisible: true });
    expect(preferences.getPreferences().ruler).toEqual({ enabled: true, linesVisible: true });
    preferences.setPreferences({ ruler: { enabled: false, linesVisible: false } });
    expect(configs.get(rulerConfig)).toMatchObject({ enabled: false, linesVisible: false });
    preferences.reset();
    expect(configs.get(rulerConfig)).toMatchObject({ enabled: false, linesVisible: true });
    expect(ctx.emit).not.toHaveBeenCalled();

    disposeCore();
    disposeCore();
    disposeSelection();
    disposeSelection();

    preferences.setRuler({ enabled: true });
    expect(configs.get(rulerConfig).enabled).toBe(false);
    configs.set(rulerConfig, { linesVisible: false });
    expect(preferences.ruler.linesVisible).toBe(true);
    expect(viewOff).toHaveBeenCalledTimes(2);
    expect(playerOff).toHaveBeenCalledTimes(3);
    expect(stateOff).toHaveBeenCalledOnce();
    expect(selectionOff).toHaveBeenCalledTimes(3);
  });

  it('refreshes viewport before camera when a Player scene loads', () => {
    let sceneLoaded: ((composition: { camera?: { clipMode?: number } }) => void) | undefined;
    const setClipMode = vi.fn();
    const refreshViewport = vi.fn();
    const refreshCamera = vi.fn();
    const initInteractionPlane = vi.fn();
    const ctx = {
      preferences: new UserPreferencesManager(),
      editor2D: { getConfigManager: () => new GizmoManager().configs },
      view: { on: vi.fn(), off: vi.fn(), setClipMode },
      renderer: {
        playerAdapter: {
          on: (event: string, callback: typeof sceneLoaded) => {
            if (event === 'sceneLoaded') {
              sceneLoaded = callback;
            }
          },
          off: vi.fn(),
        },
      },
      states: { on: vi.fn(), off: vi.fn() },
      interaction: { refreshViewport, refreshCamera, initInteractionPlane },
      emit: vi.fn(),
      handleRendererContextLost: vi.fn(),
      handleRendererContextRestored: vi.fn(),
      handleStateChange: vi.fn(),
    };

    setupCoreEventBindings(ctx as never);
    sceneLoaded?.({ camera: { clipMode: 1 } });

    expect(setClipMode).toHaveBeenCalledWith(1);
    expect(refreshViewport).toHaveBeenCalledOnce();
    expect(refreshCamera).toHaveBeenCalledOnce();
    expect(initInteractionPlane).toHaveBeenCalledOnce();
    expect(refreshViewport.mock.invocationCallOrder[0]).toBeLessThan(refreshCamera.mock.invocationCallOrder[0]);
  });

  it('isolates view synchronization failures and continues remaining steps', () => {
    let viewChange: ((state: { source: string }) => void) | undefined;
    let flushFrame: FrameRequestCallback | undefined;
    const refreshViewport = vi.fn();
    const emit = vi.fn();
    const ctx = {
      preferences: new UserPreferencesManager(),
      editor2D: { getConfigManager: () => new GizmoManager().configs },
      view: {
        size: { x: 100, y: 100 },
        on: (event: string, callback: (state: { source: string }) => void) => {
          if (event === 'change') {
            viewChange = callback;
          }
        },
        off: vi.fn(),
      },
      renderer: {
        resize: vi.fn(),
        applyViewportToPlayer: () => {
          throw new Error('viewport apply failed');
        },
        playerAdapter: { on: vi.fn(), off: vi.fn(), flushResize: vi.fn() },
      },
      states: { on: vi.fn(), off: vi.fn() },
      interaction: {
        refreshViewport,
        refreshCamera: vi.fn(),
        initInteractionPlane: vi.fn(),
      },
      emit,
      handleRendererContextLost: vi.fn(),
      handleRendererContextRestored: vi.fn(),
      handleStateChange: vi.fn(),
    };
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      flushFrame = callback;

      return 1;
    }));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    try {
      setupCoreEventBindings(ctx as never);
      expect(() => viewChange?.({ source: 'view' })).not.toThrow();
      expect(refreshViewport).not.toHaveBeenCalled();
      expect(() => flushFrame?.(0)).not.toThrow();
      expect(refreshViewport).toHaveBeenCalledOnce();
      expect(emit).toHaveBeenCalledWith('view.transform', { source: 'view' });
    } finally {
      consoleError.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('resizes only for size changes and coalesces viewport refreshes per frame', () => {
    const viewCallbacks = new Map<string, (...args: unknown[]) => void>();
    let flushFrame: FrameRequestCallback | undefined;
    const resize = vi.fn();
    const applyViewportToPlayer = vi.fn();
    const flushResize = vi.fn();
    const refreshViewport = vi.fn();
    const refreshCamera = vi.fn();
    const initInteractionPlane = vi.fn();
    const emit = vi.fn();
    const ctx = {
      preferences: new UserPreferencesManager(),
      editor2D: { getConfigManager: () => new GizmoManager().configs },
      view: {
        size: { x: 640, y: 480 },
        state: { zoom: 1, source: 'view' },
        on: (event: string, callback: (...args: unknown[]) => void) => viewCallbacks.set(event, callback),
        off: vi.fn(),
      },
      renderer: {
        resize,
        applyViewportToPlayer,
        playerAdapter: { on: vi.fn(), off: vi.fn(), flushResize },
      },
      states: { on: vi.fn(), off: vi.fn() },
      interaction: { refreshViewport, refreshCamera, initInteractionPlane },
      emit,
      handleRendererContextLost: vi.fn(),
      handleRendererContextRestored: vi.fn(),
      handleStateChange: vi.fn(),
    };

    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      flushFrame = callback;

      return 1;
    }));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    try {
      setupCoreEventBindings(ctx as never);
      viewCallbacks.get('change')?.({ zoom: 1, source: 'view' });
      viewCallbacks.get('change')?.({ zoom: 2, source: 'view' });
      viewCallbacks.get('change')?.({ zoom: 3, source: 'view' });

      expect(requestAnimationFrame).toHaveBeenCalledOnce();
      expect(resize).not.toHaveBeenCalled();
      expect(applyViewportToPlayer).not.toHaveBeenCalled();

      viewCallbacks.get('resize')?.([800, 600]);
      expect(resize).toHaveBeenCalledOnce();
      expect(resize.mock.calls[0][0].toArray()).toEqual([800, 600]);
      expect(applyViewportToPlayer).not.toHaveBeenCalled();

      flushFrame?.(0);
      expect(applyViewportToPlayer).toHaveBeenCalledOnce();
      expect(applyViewportToPlayer.mock.calls[0][0]).toEqual({ zoom: 3, source: 'view' });
      expect(flushResize).toHaveBeenCalledOnce();
      expect(refreshViewport).toHaveBeenCalledOnce();
      expect(refreshCamera).toHaveBeenCalledOnce();
      expect(initInteractionPlane).toHaveBeenCalledOnce();
      expect(emit).toHaveBeenCalledExactlyOnceWith('view.transform', { zoom: 3, source: 'view' });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(['imageCut', 'imageExpand'])('Artis adds the selected item pixel box when entering %s', stateId => {
    const box = { min: { x: 10, y: 20 }, max: { x: 110, y: 220 } };
    const previousState = { id: 'move' };
    const currentState = { id: stateId };
    const emit = vi.fn();
    const artis = {
      selection: { getSelectedIds: () => ['vfx-item-1'] },
      item: {
        toElementId: (id: string) => id.replace('vfx-', ''),
        getPixelBox: vi.fn(() => box),
      },
      emit,
    };

    // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
    (Artis.prototype as unknown as { onStateChange: Function }).onStateChange.call(artis, {
      previousState,
      currentState,
      transition: 'set',
      source: { mode: 'precise' },
    });

    expect(artis.item.getPixelBox).toHaveBeenCalledWith('item-1');
    expect(emit).toHaveBeenCalledWith('state.change', previousState, currentState, { mode: 'precise', box });
  });

  it.each(['image-cut', 'image-expand'] as const)('Artis 通过 %s 的功能绑定发布专属事件', type => {
    const emit = vi.fn();
    const bindings = new Map<string, CommandBindingFactory>();
    const binder = { register: (id: string, factory: CommandBindingFactory) => bindings.set(id, factory) } as unknown as GizmoCommandBinder;
    const artis = Object.assign(Object.create(Artis.prototype), { emit }) as { registerGizmoBindings: (binder: GizmoCommandBinder) => void };

    artis.registerGizmoBindings(binder);
    const binding = bindings.get(type)!({ editor2D: { getSelection: () => ({ getSelectedIds: () => [] }) } } as unknown as CommandBindingContext);
    const source = { type, getCutBox: () => undefined, getExpandBox: () => undefined } as unknown as Gizmo;

    binding.actionupdate?.({ source });
    expect(emit).toHaveBeenCalledExactlyOnceWith(`${type}.change`, { box: new Box2() });
  });
});
