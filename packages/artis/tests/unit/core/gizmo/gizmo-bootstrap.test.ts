import { it, vi, expect, describe } from 'vitest';
import { normalizeRulerData } from '../../../../src/core/types/page';
import { ArtisStore } from '../../../../src/core/store';
import { GizmoBootstrap } from '../../../../src/core/gizmo/gizmo-bootstrap';
import type { GizmoBootstrapContext } from '../../../../src/core/gizmo/gizmo-bootstrap';
import { registerBuiltinCommandBindings, registerEditingCommandBindings } from '../../../../src/core/gizmo/bindings';
import type { GizmoCommandBinder } from '../../../../src/core/gizmo/gizmo-command-binder';
import { TextItem } from '../../../../src/core/item';
import { ItemCreateType, GizmoManager, rulerConfig } from '../../../../src/shared';

/** Test the smallest morph of the Gizmo, corresponding to Editor2D's input and operation events. */
type GestureEvent =
  | { source: { type: string }; itemId: string; text: string; fontFamily: string }
  | { source: { type: string }; guides: { horizontal: number[]; vertical: number[] } }
  | { source: { type: string }; createInfo: { type: ItemCreateType; id: string; position: { x: number; y: number } } };

type GestureListener = (event: GestureEvent) => void

/** Build a Bootstrap test runtime covering only capabilities needed for Gizmo event bridging. */
function createHarness (getArtisItem: (id: string) => unknown, autoAssemble = true) {
  const listeners = new Map<string, Set<GestureListener>>();
  const on = vi.fn((event: string, listener: GestureListener) => {
    const eventListeners = listeners.get(event) ?? new Set<GestureListener>();

    eventListeners.add(listener);
    listeners.set(event, eventListeners);

    return () => eventListeners.delete(listener);
  });
  const off = vi.fn((event: string, listener: GestureListener) => {
    listeners.get(event)?.delete(listener);
  });
  const loadingOff = vi.fn();
  const loadingManager = { on: vi.fn(() => loadingOff) };
  const viewportNavigationOff = vi.fn();
  const viewportNavigationOn = vi.fn(() => viewportNavigationOff);
  const setScaleRange = vi.fn();
  const viewportNavigation = { on: viewportNavigationOn, setScaleRange };
  const textAreaElement = new EventTarget() as HTMLTextAreaElement;
  const textGizmo = { textAreaElement };
  const configs = new GizmoManager().configs;
  const commandService = {
    registerCommand: vi.fn(), unregisterCommand: vi.fn(),
    execute: vi.fn(() => ({ createdIds: ['created-text'] })),
    record: vi.fn(),
  };
  const editor2D = {
    on,
    off,
    getActiveEditMode: vi.fn(),
    getGizmoManager: vi.fn(() => ({ get: vi.fn(() => textGizmo) })),
    getRulerManager: () => ({ hydrate: vi.fn() }),
    getLoadingManager: vi.fn(() => loadingManager),
    getSelection: vi.fn(() => ({ setSelectedItems: vi.fn() })),
    getConfigManager: vi.fn(() => configs),
    getViewportNavigation: vi.fn(() => viewportNavigation),
    init: vi.fn(),
  };
  const emitGizmoEvent = vi.fn();
  const enterMoveState = vi.fn();
  const beginCreatedTextEditing = vi.fn();
  const itemService = {
    interactionService: {},
    toVfxItemId: vi.fn((id: string) => id),
    toElementId: vi.fn((id: string) => id === 'runtime-text' ? 'text-1' : id),
    getArtisItem: vi.fn(getArtisItem),
    syncItemTransform: vi.fn(),
    syncSelectedItemsTransform: vi.fn(),
  };
  const store = new ArtisStore();
  const viewServiceOff = vi.fn();
  let viewServiceChange: (() => void) | undefined;
  const viewServiceOn = vi.fn((_event: string, listener: () => void) => {
    viewServiceChange = listener;

    return viewServiceOff;
  });
  const viewService = {
    pixelRatio: 1,
    contentRatio: 1,
    minZoom: 0.05,
    maxZoom: 10,
    on: viewServiceOn,
  };
  const bootstrap = new GizmoBootstrap({
    commandService,
    store,
    itemService,
    viewService,
    editor2D,
    enterMoveState,
    beginCreatedTextEditing,
    notifyItemCreated: vi.fn(),
    beginPenEditing: vi.fn(),
    emitGizmoEvent,
    registerCommandBindings: (binder: GizmoCommandBinder) => {
      registerBuiltinCommandBindings(binder);
      registerEditingCommandBindings(binder);
    },
  } as unknown as GizmoBootstrapContext);

  if (autoAssemble) {
    bootstrap.assemble();
  }

  return {
    bootstrap,
    commandService,
    emitGizmoEvent,
    editor2D,
    enterMoveState,
    beginCreatedTextEditing,
    listeners,
    loadingOff,
    itemService,
    store,
    viewportNavigationOff,
    setScaleRange,
    viewService,
    viewServiceOff,
    viewServiceOn,
    textAreaElement,
    emitViewChange: () => viewServiceChange?.(),
    emitTextInput: (fontFamily: string, text = '1入文本请输') => {
      for (const listener of listeners.get('textinput') ?? []) {
        listener({
          source: { type: 'text' },
          itemId: 'runtime-text',
          text,
          fontFamily,
        });
      }
    },
  };
}

describe('GizmoBootstrap text.input bridge', () => {
  it('创建文本提交后先回到 Move，再调用宿主的文本编辑入口', () => {
    const harness = createHarness(() => undefined);

    for (const listener of harness.listeners.get('actioncommit') ?? []) {
      listener({
        source: { type: 'item-create' },
        createInfo: { type: ItemCreateType.TEXT, id: 'created-text', position: { x: 0, y: 0 } },
      });
    }

    expect(harness.enterMoveState).toHaveBeenCalledOnce();
    expect(harness.beginCreatedTextEditing).toHaveBeenCalledOnce();
    expect(harness.enterMoveState.mock.invocationCallOrder[0])
      .toBeLessThan(harness.beginCreatedTextEditing.mock.invocationCallOrder[0]);
  });

  it.each(['resize-selection', 'corner-rotation'])('%s 提交后先同步变换再发布拖拽结束事件', type => {
    const harness = createHarness(() => undefined);

    for (const listener of harness.listeners.get('actioncommit') ?? []) { listener({ source: { type } } as GestureEvent); }
    expect(harness.itemService.syncSelectedItemsTransform).toHaveBeenCalledOnce();
    expect(harness.emitGizmoEvent).toHaveBeenCalledWith('item.dragend', type);
    expect(harness.itemService.syncSelectedItemsTransform.mock.invocationCallOrder[0])
      .toBeLessThan(harness.emitGizmoEvent.mock.invocationCallOrder[0]);
    harness.bootstrap.dispose();
  });

  it('按 contentRatio 同步 ViewService 的逻辑缩放边界到相机 scale', () => {
    const harness = createHarness(() => undefined);

    expect(harness.setScaleRange).toHaveBeenLastCalledWith(0.05, 10);

    harness.viewService.contentRatio = 0.5;
    harness.emitViewChange();

    expect(harness.setScaleRange).toHaveBeenLastCalledWith(0.025, 5);
  });

  it('对外返回 TextItem 持久化的业务字体名', () => {
    const textItem = new TextItem({
      id: 'text-1',
      name: 'Text',
      property: {
        text: '入文本请输',
        fontFamily: 'AlimamaShuHeiTi-Bold',
      },
    });
    const harness = createHarness(() => textItem);

    harness.emitTextInput('ArtisFont-hls4yn');

    expect(harness.emitGizmoEvent).toHaveBeenCalledWith('text.input', {
      itemId: 'text-1',
      text: '1入文本请输',
      fontFamily: 'AlimamaShuHeiTi-Bold',
    });
  });

  it('输入后从 Player 回写 TextItem 几何和文字布局属性，并上报真实变化字段', () => {
    const textItem = new TextItem({
      id: 'text-1',
      name: 'Text',
      property: {
        position: [0, 0],
        width: 120,
        height: 24,
        text: '入文本请输',
        fontFamily: 'AlimamaShuHeiTi-Bold',
        fontSize: 24,
        lineHeight: 24,
      },
    });

    const harness = createHarness(() => textItem);

    harness.store.items.push(textItem);
    harness.itemService.syncItemTransform.mockImplementation(() => {
      textItem.property.position = [12, 16];
      textItem.property.width = 180;
      textItem.property.height = 48;
      textItem.property.fontSize = 32;
      textItem.property.lineHeight = 40;
    });

    harness.emitTextInput('ArtisFont-hls4yn');

    expect(harness.itemService.syncItemTransform).toHaveBeenCalledWith('text-1');
    expect(textItem.property).toMatchObject({
      position: [12, 16],
      width: 180,
      height: 48,
      text: '1入文本请输',
      fontFamily: 'AlimamaShuHeiTi-Bold',
      fontSize: 32,
      lineHeight: 40,
    });
    expect(harness.emitGizmoEvent).toHaveBeenCalledWith('item.propertychange', {
      id: 'text-1',
      propertyKeys: ['position', 'width', 'height', 'text', 'fontSize', 'lineHeight'],
    });
    expect(harness.emitGizmoEvent).toHaveBeenCalledWith('scene.datachange', {
      items: [textItem], ruler: harness.store.ruler,
    });
  });

  it.each(['blur', 'mode-exit'])('将连续文本输入合并为一次历史记录，%s 时提交且不重复记录', trigger => {
    const textItem = new TextItem({
      id: 'text-1',
      name: 'Text',
      property: {
        position: [0, 0],
        width: 120,
        height: 24,
        text: '旧文本',
        fontFamily: 'Arial',
      },
    });
    const harness = createHarness(() => textItem);

    harness.store.items.push(textItem);
    harness.itemService.syncItemTransform.mockImplementation(() => {
      textItem.property.width = 180;
      textItem.property.height = 48;
    });

    harness.emitTextInput('Arial', '新');
    harness.emitTextInput('Arial', '新文本');

    expect(harness.commandService.record).not.toHaveBeenCalled();
    if (trigger === 'mode-exit') {
      for (const listener of harness.listeners.get('editmodechange') ?? []) { listener({} as GestureEvent); }
    }
    harness.textAreaElement.dispatchEvent(new Event('blur'));
    harness.bootstrap.dispose();

    expect(harness.commandService.record).toHaveBeenCalledOnce();
    expect(harness.commandService.record.mock.calls[0][0]).toMatchObject({
      commandId: 'text.updateContent',
      oldContent: { text: '旧文本', width: 120, height: 24 },
      newContent: { text: '新文本', width: 180, height: 48 },
    });
  });

  it('元素已移除时回退到 Gizmo 事件携带的字体名', () => {
    const harness = createHarness(() => undefined);

    harness.emitTextInput('sans-serif');

    expect(harness.emitGizmoEvent).toHaveBeenCalledWith('text.input', {
      itemId: 'text-1',
      text: '1入文本请输',
      fontFamily: 'sans-serif',
    });
  });

  it('装配末段失败时回滚全部订阅，并允许原实例重试', () => {
    const harness = createHarness(() => undefined, false);

    harness.viewServiceOn.mockImplementationOnce(() => {
      throw new Error('view subscribe failed');
    });

    expect(() => harness.bootstrap.assemble()).toThrow('view subscribe failed');
    expect([...harness.listeners.values()].every(listeners => listeners.size === 0)).toBe(true);
    expect(harness.loadingOff).toHaveBeenCalledTimes(2);
    expect(harness.viewportNavigationOff).toHaveBeenCalledOnce();

    harness.viewServiceOn.mockImplementation(() => harness.viewServiceOff);
    expect(() => harness.bootstrap.assemble()).not.toThrow();
    harness.emitTextInput('sans-serif');
    expect(harness.emitGizmoEvent).toHaveBeenCalledOnce();
  });

  it('dispose 可重复调用，完成后可重新装配且不会累积监听', () => {
    const harness = createHarness(() => undefined);

    harness.emitTextInput('sans-serif');
    expect(harness.emitGizmoEvent).toHaveBeenCalledOnce();

    harness.bootstrap.dispose();
    harness.bootstrap.dispose();
    harness.emitTextInput('sans-serif');
    expect(harness.emitGizmoEvent).toHaveBeenCalledOnce();

    harness.bootstrap.assemble();
    harness.emitTextInput('sans-serif');
    expect(harness.emitGizmoEvent).toHaveBeenCalledTimes(2);
  });
});

describe('Ruler editing data', () => {
  it('将场景标尺同步到 Gizmo，并通过命令提交参考线编辑', () => {
    const { store, editor2D, bootstrap, commandService, listeners } = createHarness(() => undefined, false);
    const configs = editor2D.getConfigManager();

    store.ruler = normalizeRulerData({ origin: { x: 10, y: -20 }, guides: { horizontal: [50], vertical: [90] } });
    configs.set(rulerConfig, { enabled: false, linesVisible: false });
    bootstrap.assemble();
    expect(configs.get(rulerConfig)).toMatchObject({ enabled: false, linesVisible: false, origin: { x: 10, y: -20 } });
    const saved = store.ruler;

    configs.set(rulerConfig, { enabled: true });
    expect(store.ruler).toEqual(saved);
    expect(commandService.execute).not.toHaveBeenCalled();
    store.ruler = normalizeRulerData({ ...saved, origin: { x: 30, y: 40 } });
    expect(configs.get(rulerConfig)).toMatchObject({ enabled: true, linesVisible: false, origin: { x: 30, y: 40 } });
    const guides = { horizontal: [60], vertical: [90] };

    for (const listener of listeners.get('actioncommit') ?? []) {
      listener({ source: { type: 'ruler' }, guides });
    }
    expect(commandService.execute).toHaveBeenCalledExactlyOnceWith('ruler.update', { data: { guides, origin: { x: 30, y: 40 } } });
    bootstrap.dispose();
  });
});
