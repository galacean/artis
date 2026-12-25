import { it, vi, expect, describe } from 'vitest';
import { LoadingTipController } from '../../../../src/core/gizmo/loading-tip-controller';
import type { ElementIdentityStrategy } from '../../../../src/core/element-registry/element-identity-strategy';
import { Vector2, Vector3, LoadingManager } from '../../../../src/shared';
import type { FrameManager, VFXItem } from '../../../../src/shared';
import type { Renderer } from '../../../../src/core/renderer';
import type { InteractionService } from '../../../../src/core/service/interaction';
import type { ViewService } from '../../../../src/core/service/view';
import type { AssetManager } from '../../../../src/core/asset';
import type { UserPreferencesManager } from '../../../../src/core/preferences';
import { CommandService } from '../../../../src/core/command/command-service';
import { HistoryManager } from '../../../../src/core/history/history-manager';
import { ArtisStore } from '../../../../src/core/store/artis-store';
import { ItemService } from '../../../../src/core/service/item';
import { TransformMoveCommand, ItemUpdatePropertyCommand } from '../../../../src/core/command';
import { CardItem } from '../../../../src/core/item/card-item';

/**
 * Testing the lifecycle central listener for the command.
 *
 * CommandService.onCommandLifecycle covers execute/undo/redo consistently:
 * - execute and afterExecute are triggered at the same time (including batch endBatch representative aggregation).
 * - side bridge to HistoryManager.addOnChange(command-service when subscribing)
 * - All mutations are sourced from the underlying transaction recorder, not reported by the Command.
 *
 * Use a real `CommandService` with `Command` and isolate `ItemService`'s rendering dependencies.
 */
describe('CommandService.onCommandLifecycle 中央监听', () => {
  /** Construct a Player element replacement that supports write transformations. */
  function makePlayerItemStub (): VFXItem {
    return {
      transform: {
        setSize: () => {},
        translate: () => {},
        rotateByQuat: () => {},
        scaleBy: () => {},
        updateLocalMatrix: () => {},
        getParentMatrix: () => null,
      },
    } as unknown as VFXItem;
  }

  /** Create a coordinate transformation substitute that preserves the Vector2/Vector3 signature while keeping the numerical value unchanged. */
  function makeInteractionServiceStub (): InteractionService {
    return {
      viewportParam: { contentRatio: 1 },
      getWorldSizeByPixelSize: (v: Vector2) => new Vector3(v.x, v.y, 0),
      getViewSizeByPixelSize: (v: Vector2) => new Vector2(v.x, v.y),
      getWorldSizeByViewSize: (v: Vector2) => new Vector3(v.x, v.y, 0),
    } as unknown as InteractionService;
  }

  /** Construct a Renderer replacement that does not produce actual rendering side effects. */
  function makeRendererStub (): Renderer {
    return { player: { getCompositions: () => [] }, gotoEdit: () => {} } as unknown as Renderer;
  }

  /**
   * Construct an ItemService that uses real transformation logic but isolates Player lookups.
   * @param store Command and service sharing store.
   */
  function makeItemService (store: ArtisStore): ItemService {
    const itemService = new ItemService({
      renderer: makeRendererStub(),
      viewService: {} as unknown as ViewService,
      store,
      assetManager: {} as unknown as AssetManager,
      userPreferences: {} as unknown as UserPreferencesManager,
      interactionService: makeInteractionServiceStub(),
      frameManager: {} as unknown as FrameManager,
      identityStrategy: {} as unknown as ElementIdentityStrategy,
      loadingTips: new LoadingTipController(new LoadingManager(), vi.fn(), id => id),
    });

    vi.spyOn(itemService, 'findPlayerItemById').mockReturnValue(makePlayerItemStub());

    return itemService;
  }

  /**
   * Construct a card with a specified height and position.
   * @param id Card ID.
   * @param height Initial height.
   * @param position Initial center point.
   */
  function makeCardItem (id: string, height: number, position: [number, number]): CardItem {
    return new CardItem({
      id,
      name: 'card',
      property: { width: 100, height, position, rotation: [0, 0, 0], scale: [1, 1] },
      isCoreEditable: true,
    });
  }

  /** Create a shared history manager and register lifecycle tests for real property commands. */
  function setup (): {
    commandService: CommandService;
    historyManager: HistoryManager;
    item: CardItem;
    itemService: ItemService;
    store: ArtisStore;
    } {
    const store = new ArtisStore();
    const item = makeCardItem('c1', 100, [10, 20]);

    store.items = [item];
    const itemService = makeItemService(store);
    const historyManager = new HistoryManager();
    const commandService = new CommandService(historyManager);

    itemService.setMutationRecorder({
      record: mutation => {
        commandService.recordMutation(mutation);
      },
      capture: () => commandService.captureMutationSink(),
    });
    commandService.registerCommand('item.updateProperty', args =>
      new ItemUpdatePropertyCommand({
        ...args,
        store,
        itemService,
      }),
    );
    // Player replacement does not support reverse synchronization. This only observes lifecycle events.
    commandService.setAfterExecute(() => {});

    return { commandService, historyManager, item, itemService, store };
  }

  it('execute：listener 收到 phase=execute + 真实 mutation', () => {
    const { commandService } = setup();
    const listener = vi.fn();

    commandService.onCommandLifecycle(listener);

    commandService.execute('item.updateProperty', { itemId: 'c1', property: { height: 250 } });

    expect(listener).toHaveBeenCalledTimes(1);
    const event = listener.mock.calls[0][0];

    expect(event.phase).toBe('execute');
    expect(event.command.commandId).toBe('item.updateProperty');
    expect(event.mutations).toEqual([{
      type: 'item.property',
      itemId: 'c1',
      propertyKeys: ['height'],
    }]);
  });

  it('生命周期事件保留稳定 runId 与原始 completion', async () => {
    const { commandService } = setup();
    let settle!: () => void;
    const rawCompletion = new Promise<void>(resolve => { settle = resolve; });
    const command = {
      id: 'raw-completion',
      commandId: 'external.raw-completion',
      completion: rawCompletion,
      execute: vi.fn(),
      undo: vi.fn(),
      redo: vi.fn(),
    };
    const listener = vi.fn();

    commandService.onCommandLifecycle(listener);
    commandService.record(command);

    expect(listener.mock.calls[0][0]).toMatchObject({ runId: 1, rawCompletion });
    settle();
    await rawCompletion;
    commandService.dispose();
  });

  it('批量 execute：单个 lifecycle mutation 携带完整属性集合', () => {
    const { commandService, historyManager } = setup();
    const listener = vi.fn();

    commandService.onCommandLifecycle(listener);

    commandService.execute('item.updateProperty', {
      itemId: 'c1',
      property: { height: 250, position: [30, 40] },
    });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0].mutations).toEqual([{
      type: 'item.property',
      itemId: 'c1',
      propertyKeys: ['height', 'position'],
    }]);
    expect(historyManager.getHistory()).toHaveLength(1);
  });

  it('undo/redo：listener 收到对应 phase 与各阶段真实 mutation', () => {
    const { commandService, historyManager } = setup();
    const listener = vi.fn();

    commandService.onCommandLifecycle(listener);

    commandService.execute('item.updateProperty', { itemId: 'c1', property: { height: 250 } });
    listener.mockClear();

    historyManager.undo();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0]).toMatchObject({ phase: 'undo' });
    expect(listener.mock.calls[0][0].mutations).toEqual([{
      type: 'item.property', itemId: 'c1', propertyKeys: ['height'],
    }]);

    listener.mockClear();
    historyManager.redo();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0]).toMatchObject({ phase: 'redo' });
  });

  it('TransformMove 不声明属性载荷，由 mutation recorder 覆盖 execute/undo/redo', () => {
    const { commandService, historyManager, item, itemService, store } = setup();

    commandService.registerCommand('transform.move', args => new TransformMoveCommand({
      ...args,
      itemService,
      store,
    }));
    const listener = vi.fn();

    commandService.onCommandLifecycle(listener);

    commandService.execute('transform.move', {
      itemIds: ['c1'],
      deltaPosition: [5, 6],
    });
    historyManager.undo();
    historyManager.redo();

    expect(item.property.position).toEqual([15, 26]);
    expect(listener.mock.calls.map(([event]) => ({
      phase: event.phase,
      mutations: event.mutations,
    }))).toEqual([
      {
        phase: 'execute',
        mutations: [{ type: 'item.property', itemId: 'c1', propertyKeys: ['position'] }],
      },
      {
        phase: 'undo',
        mutations: [{ type: 'item.property', itemId: 'c1', propertyKeys: ['position'] }],
      },
      {
        phase: 'redo',
        mutations: [{ type: 'item.property', itemId: 'c1', propertyKeys: ['position'] }],
      },
    ]);
  });

  it('batch：逐条发 execute（每条 command.execute() 后即发，贴合"所有调用都通知"）', () => {
    const { commandService } = setup();
    const listener = vi.fn();

    commandService.onCommandLifecycle(listener);

    commandService.beginBatch();
    try {
      commandService.execute('item.updateProperty', { itemId: 'c1', property: { height: 250 } });
      commandService.execute('item.updateProperty', { itemId: 'c1', property: { position: [30, 40] } });
    } finally {
      commandService.endBatch('card.autoHeight');
    }

    // Notify lifecycle events sequentially, while the more heavyweight `afterExecute` is aggregated at the end of the batch.
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener.mock.calls.every(c => c[0].phase === 'execute')).toBe(true);
  });

  it('cancelBatch：execute 已逐条发 lifecycle，cancel 仅放弃历史不再追加事件', () => {
    const { commandService } = setup();
    const listener = vi.fn();

    commandService.onCommandLifecycle(listener);

    commandService.beginBatch();
    commandService.execute('item.updateProperty', { itemId: 'c1', property: { height: 250 } });
    expect(listener).toHaveBeenCalledTimes(1);
    commandService.cancelBatch();
    // cancel only discards history insertion, without adding lifecycle events or triggering afterExecute aggregation again.
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('多订阅 + dispose：各自独立，dispose 后不再收', () => {
    const { commandService } = setup();
    const a = vi.fn();
    const b = vi.fn();
    const disposeA = commandService.onCommandLifecycle(a);

    commandService.onCommandLifecycle(b);

    commandService.execute('item.updateProperty', { itemId: 'c1', property: { height: 250 } });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);

    disposeA();
    a.mockClear();
    b.mockClear();
    commandService.execute('item.updateProperty', { itemId: 'c1', property: { height: 300 } });
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('不破坏既有 onChange 订阅：history 多订阅与 lifecycle 桥接共存', () => {
    const { commandService, historyManager } = setup();
    // Additional subscriptions are used to validate historical notifications and lifecycle bridging.
    const existingOnChange = vi.fn();

    historyManager.addOnChange(existingOnChange);

    const lifecycle = vi.fn();

    commandService.onCommandLifecycle(lifecycle);

    commandService.execute('item.updateProperty', { itemId: 'c1', property: { height: 250 } });

    expect(existingOnChange).toHaveBeenCalledTimes(1);
    expect(existingOnChange.mock.calls[0][0].type).toBe('push');

    historyManager.undo();
    // "addOnChange still receives undo, and the lifecycle bridge also receives undo. These two mechanisms coexist without overlapping."
    const undoOnChange = existingOnChange.mock.calls.filter(c => c[0].type === 'undo');

    expect(undoOnChange).toHaveLength(1);
    expect(lifecycle.mock.calls.some(c => c[0].phase === 'undo')).toBe(true);
  });
});

/**
 * Verify that the `item.updateProperty` lifecycle event forwards to `item.propertychange`.
 *
 * wiring a filter callback on `commandService.onCommandLifecycle` to handle `item.updateProperty`
 * The `emit('item.propertychange', { id, propertyKeys })` is used to trigger the `item.propertychange` event. This is typically used to collect array-based simulations of the callback.
 * (verify execute/undo/redo/batch by mocking artis instance, focusing on the forwarding logic alone)
 * Each timing and payload correctness, and non-item.updateProperty does not forward.
 */
describe('wiring 转发：item.updateProperty → item.propertychange', () => {
  /** Construct a Player element replacement that supports write transformations. */
  function makePlayerItemStub (): VFXItem {
    return {
      transform: {
        setSize: () => {}, translate: () => {}, rotateByQuat: () => {},
        scaleBy: () => {}, updateLocalMatrix: () => {}, getParentMatrix: () => null,
      },
    } as unknown as VFXItem;
  }

  /** Create a test environment for the lifecycle of registering real properties command and event forwarder. */
  function setup (): { commandService: CommandService; historyManager: HistoryManager; emitted: { id: string; propertyKeys: string[] }[] } {
    // 1. Assemble a real command execution chain with a substitute to isolate rendering dependencies.
    const store = new ArtisStore();
    const item = new CardItem({
      id: 'c1', name: 'card',
      property: { width: 100, height: 100, position: [10, 20], rotation: [0, 0, 0], scale: [1, 1] },
      isCoreEditable: true,
    });

    store.items = [item];
    const itemService = new ItemService({
      renderer: { player: { getCompositions: () => [] }, gotoEdit: () => {} } as unknown as Renderer,
      viewService: {} as unknown as ViewService, store, assetManager: {} as unknown as AssetManager, userPreferences: {} as unknown as UserPreferencesManager,
      interactionService: {
        viewportParam: { contentRatio: 1 },
        getWorldSizeByPixelSize: (v: Vector2) => new Vector3(v.x, v.y, 0),
        getViewSizeByPixelSize: (v: Vector2) => new Vector2(v.x, v.y),
        getWorldSizeByViewSize: (v: Vector2) => new Vector3(v.x, v.y, 0),
      } as unknown as InteractionService,
      frameManager: {} as unknown as FrameManager, identityStrategy: {} as unknown as ElementIdentityStrategy,
      loadingTips: new LoadingTipController(new LoadingManager(), vi.fn(), id => id),
    });

    vi.spyOn(itemService, 'findPlayerItemById').mockReturnValue(makePlayerItemStub());
    const historyManager = new HistoryManager();
    const commandService = new CommandService(historyManager);

    itemService.setMutationRecorder({
      record: mutation => {
        commandService.recordMutation(mutation);
      },
      capture: () => commandService.captureMutationSink(),
    });
    commandService.registerCommand('item.updateProperty', args =>
      new ItemUpdatePropertyCommand({
        ...args,
        store, itemService,
      }),
    );
    commandService.setAfterExecute(() => {});

    // 2. Collect attribute change events that are allowed to be forwarded based on the production filtering rules.
    const emitted: { id: string; propertyKeys: string[] }[] = [];

    commandService.onCommandLifecycle(({ mutations }) => {
      for (const mutation of mutations) {
        if (mutation.type === 'item.property') {
          emitted.push({ id: mutation.itemId, propertyKeys: mutation.propertyKeys });
        }
      }
    });

    return { commandService, historyManager, emitted };
  }

  it('execute：emit item.propertychange，payload { id, propertyKeys:[key] }', () => {
    const { commandService, emitted } = setup();

    commandService.execute('item.updateProperty', { itemId: 'c1', property: { height: 250 } });
    expect(emitted).toEqual([{ id: 'c1', propertyKeys: ['height'] }]);
  });

  it('批量 execute / undo / redo：每个阶段均一次 emit 完整 propertyKeys', () => {
    const { commandService, historyManager, emitted } = setup();

    commandService.execute('item.updateProperty', {
      itemId: 'c1',
      property: { height: 250, position: [30, 40] },
    });
    historyManager.undo();
    historyManager.redo();

    expect(emitted).toEqual([
      { id: 'c1', propertyKeys: ['height', 'position'] },
      { id: 'c1', propertyKeys: ['position', 'height'] },
      { id: 'c1', propertyKeys: ['height', 'position'] },
    ]);
  });

  it('undo/redo：均 emit（属性确被改回/重应用，订阅方需重绘）', () => {
    const { commandService, historyManager, emitted } = setup();

    commandService.execute('item.updateProperty', { itemId: 'c1', property: { height: 250 } });
    expect(emitted).toHaveLength(1);
    historyManager.undo();
    expect(emitted).toHaveLength(2);
    historyManager.redo();
    expect(emitted).toHaveLength(3);
    expect(emitted.every(e => e.id === 'c1' && e.propertyKeys[0] === 'height')).toBe(true);
  });

  it('CommandService batch：逐条 execute 仍分别 emit', () => {
    const { commandService, emitted } = setup();

    commandService.beginBatch();
    try {
      commandService.execute('item.updateProperty', { itemId: 'c1', property: { height: 250 } });
      commandService.execute('item.updateProperty', { itemId: 'c1', property: { position: [30, 40] } });
    } finally {
      commandService.endBatch('test.updatePropertyBatch');
    }
    expect(emitted).toEqual([
      { id: 'c1', propertyKeys: ['height'] },
      { id: 'c1', propertyKeys: ['position'] },
    ]);
  });
});
