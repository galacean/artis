// @vitest-environment jsdom
import { describe,expect,test,vi } from 'vitest';
import type { ViewportFitShiftParam } from '../../../../src/core';
import { Box2, Vector2 } from '../../../../src/shared';

import { createCard,createManager } from './card-service-fixture';
import type { HTMLOverlayState, HTMLCardServiceOptions } from '../../../../src/features/html-card/types';
import { ViewService } from '../../../../src/core/service/view/view-service';

/** This is a test shape of the private member of the HTMLCardService (state/scheduleRender/render, see src/features/html-card/html-card-service.ts). */
type CardServiceInternals = {
  state: HTMLOverlayState;
  scheduleRender: () => void;
  render: () => void;
}

describe('integration behavior', () => {
  test('exits card interaction on pointerdown before the native canvas can suppress mouse events', () => {
    const canvas = document.createElement('canvas');
    const { manager, container } = createManager(createCard(), { canvasEventTarget: canvas });

    canvas.tabIndex = 0;
    container.append(canvas);
    document.body.append(container);
    manager.attach();
    const internals = manager as unknown as { enterEditing(id: string): void; scheduleRender: () => void };
    const listener = vi.fn();
    const nativePointerDown = vi.fn((event: Event) => event.preventDefault());

    internals.scheduleRender = vi.fn();
    manager.onInteractionChange(listener);
    canvas.addEventListener('pointerdown', nativePointerDown);
    internals.enterEditing('card-1');
    const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true });

    canvas.dispatchEvent(event);
    expect(manager.interactionItemId).toBeUndefined();
    expect(listener).toHaveBeenLastCalledWith(undefined);
    expect(event.defaultPrevented).toBe(true);
    expect(nativePointerDown).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(canvas);
    manager.dispose();
    container.remove();
  });

  test('notifies the host when card interaction starts, exits, and is disposed', () => {
    const canvas = document.createElement('canvas');

    canvas.tabIndex = 0;
    document.body.append(canvas);
    const { manager } = createManager(createCard(), { canvasEventTarget: canvas });
    const internals = manager as unknown as { enterEditing(id: string): void; scheduleRender: () => void };
    const listener = vi.fn();

    internals.scheduleRender = vi.fn();
    const unsubscribe = manager.onInteractionChange(listener);

    expect(manager.interactionItemId).toBeUndefined();
    internals.enterEditing('card-1');
    expect(manager.interactionItemId).toBe('card-1');
    expect(listener).toHaveBeenLastCalledWith('card-1');
    internals.enterEditing('card-1');
    expect(listener).toHaveBeenCalledOnce();
    expect(manager.exitInteraction()).toBe(true);
    expect(document.activeElement).toBe(canvas);
    expect(listener).toHaveBeenLastCalledWith(undefined);
    expect(manager.exitInteraction()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
    internals.enterEditing('card-1');
    manager.dispose();
    expect(manager.interactionItemId).toBeUndefined();
    expect(listener).toHaveBeenLastCalledWith(undefined);
    unsubscribe();
    canvas.remove();
  });

  test('locked targeting blocks canvas gestures and iframe wheel while preserving UI and restoring navigation on exit', () => {
    const canvas = document.createElement('canvas');
    const focused = createManager(createCard(), { canvasEventTarget: canvas });

    focused.container.append(canvas);
    focused.manager.attach();
    const iframe = document.createElement('iframe');

    document.body.append(iframe);
    iframe.contentDocument!.body.innerHTML = '<svg><text id="title">Title</text></svg>';
    const internals = focused.manager as unknown as {
      getIframeElement: (id: string) => HTMLIFrameElement;
      flushScheduledRender: () => void;
      scheduleRender: () => void;
      panElementTargetingViewport: (payload: { deltaMode: number; deltaX: number; deltaY: number }) => void;
    };

    vi.spyOn(internals, 'getIframeElement').mockReturnValue(iframe);
    vi.spyOn(internals, 'flushScheduledRender').mockImplementation(() => {});
    vi.spyOn(internals, 'scheduleRender').mockImplementation(() => {});
    const reachedCanvas = vi.fn();
    const gestures = () => [
      new MouseEvent('pointerdown', { bubbles: true, cancelable: true }),
      new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 1 }),
      new Event('touchstart', { bubbles: true, cancelable: true }),
      new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 90 }),
      new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -50 }),
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code: 'Space', key: ' ' }),
    ];

    for (const event of gestures()) {canvas.addEventListener(event.type, reachedCanvas);}
    expect(focused.manager.elementTargeting.enter('card-1', { namespace: 'svg', lockViewport: true })).toBe(true);
    for (const event of gestures()) {
      canvas.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
    expect(reachedCanvas).not.toHaveBeenCalled();
    internals.panElementTargetingViewport({ deltaMode: 0, deltaX: 100, deltaY: 120 });
    expect(focused.setViewport).not.toHaveBeenCalled();
    expect(focused.manager.elementTargeting.select(iframe.contentDocument!.getElementById('title')!)).toBe(true);
    const panel = document.createElement('div');

    panel.dataset.artisElementTargetingUi = '';
    focused.container.append(panel);
    const scrollPanel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 80 });

    panel.dispatchEvent(scrollPanel);
    expect(scrollPanel.defaultPrevented).toBe(false);
    focused.manager.elementTargeting.exit();
    expect(focused.setViewport).toHaveBeenLastCalledWith({ zoom: 1, translation: [0, 0] });
    canvas.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 1 }));
    canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 80 }));
    expect(reachedCanvas).toHaveBeenCalledTimes(2);
    focused.manager.dispose();
    iframe.remove();
  });

  test('locked targeting fits the entire page and restores the prior view on exit', () => {
    const previous = { zoom: 0.35, translation: [120, -80] as [number, number] };
    const focused = createManager(createCard(), { viewport: previous });
    const fullBox = new Box2(new Vector2(0, 0), new Vector2(1280, 720));

    focused.getPixelBox.mockReturnValue(fullBox);
    const iframe = document.createElement('iframe');

    document.body.append(iframe);
    const internals = focused.manager as unknown as { getIframeElement: (id: string) => HTMLIFrameElement; flushScheduledRender: () => void; scheduleRender: () => void };

    vi.spyOn(internals, 'getIframeElement').mockReturnValue(iframe);
    vi.spyOn(internals, 'flushScheduledRender').mockImplementation(() => {});
    vi.spyOn(internals, 'scheduleRender').mockImplementation(() => {});
    expect(focused.manager.elementTargeting.enter('card-1', { namespace: 'svg', lockViewport: true })).toBe(true);
    expect(focused.viewportFit.mock.calls[0][0]).toBe(fullBox);
    expect(focused.getViewportFocusBox).not.toHaveBeenCalled();
    expect(focused.getViewportRangeByBox).not.toHaveBeenCalled();
    previous.zoom = 0.6;
    (focused.manager as unknown as { handleViewportTransform: () => void }).handleViewportTransform();
    focused.manager.elementTargeting.exit();
    expect(focused.setViewport).toHaveBeenLastCalledWith({ zoom: 0.35, translation: [120, -80] });
    iframe.remove();
  });

  test('autoHeight false does not opt into locked viewport behavior', () => {
    const previous = { zoom: 0.35, translation: [120, -80] as [number, number] };
    const focused = createManager(createCard(), { cardTypeConfig: { autoHeight: false }, viewport: previous });
    const fullBox = new Box2(new Vector2(0, 0), new Vector2(1280, 720));

    focused.getPixelBox.mockReturnValue(fullBox);
    const iframe = document.createElement('iframe');

    document.body.append(iframe);
    const internals = focused.manager as unknown as {
      getIframeElement: (id: string) => HTMLIFrameElement;
      flushScheduledRender: () => void;
      handleViewportTransform: () => void;
      scheduleRender: () => void;
    };

    vi.spyOn(internals, 'getIframeElement').mockReturnValue(iframe);
    vi.spyOn(internals, 'flushScheduledRender').mockImplementation(() => {});
    vi.spyOn(internals, 'scheduleRender').mockImplementation(() => {});
    expect(focused.manager.elementTargeting.enter('card-1', { namespace: 'svg' })).toBe(true);
    expect(focused.getViewportFocusBox).toHaveBeenCalledOnce();
    expect(focused.getViewportRangeByBox).toHaveBeenCalledOnce();
    previous.zoom = 0.6;
    internals.handleViewportTransform();
    focused.manager.elementTargeting.exit();
    expect(focused.setViewport).not.toHaveBeenCalled();
    iframe.remove();
  });
  test('switching business selection rules on the same card starts a new session', () => {
    const focused = createManager(createCard());
    const iframe = document.createElement('iframe');

    document.body.append(iframe);
    iframe.contentDocument!.body.innerHTML = '<p id="html">Text</p><svg><path id="svg"/></svg>';
    const internals = focused.manager as unknown as {
      getIframeElement: (id: string) => HTMLIFrameElement;
      flushScheduledRender: () => void;
      scheduleRender: () => void;
    };

    vi.spyOn(internals, 'getIframeElement').mockReturnValue(iframe);
    vi.spyOn(internals, 'flushScheduledRender').mockImplementation(() => {});
    vi.spyOn(internals, 'scheduleRender').mockImplementation(() => {});
    expect(focused.manager.elementTargeting.enter('card-1', { namespace: 'html', excludeSelector: 'svg' })).toBe(true);
    expect(focused.manager.elementTargeting.select(iframe.contentDocument!.getElementById('svg')!)).toBe(false);
    expect(focused.manager.elementTargeting.enter('card-1', { namespace: 'svg' })).toBe(true);
    expect(focused.manager.elementTargeting.select(iframe.contentDocument!.getElementById('svg')!)).toBe(true);
    expect(focused.manager.elementTargeting.select(iframe.contentDocument!.getElementById('html')!)).toBe(false);
    focused.manager.elementTargeting.exit();
    iframe.remove();
  });

  test('targeting wheel pans the viewport with pixel and line deltas', () => {
    const focused = createManager(createCard(), {
      viewport: { zoom: 2, translation: [120, -80] },
    });
    const pan = (focused.manager as unknown as {
      panElementTargetingViewport: (payload: {
        deltaMode: number;
        deltaX: number;
        deltaY: number;
      }) => void;
    }).panElementTargetingViewport.bind(focused.manager);

    pan({ deltaMode: 0, deltaX: 12, deltaY: -24 });
    expect(focused.setViewport).toHaveBeenLastCalledWith({
      zoom: 2,
      translation: [108, -56],
    });

    pan({ deltaMode: 1, deltaX: -2, deltaY: 3 });
    expect(focused.setViewport).toHaveBeenLastCalledWith({
      zoom: 2,
      translation: [152, -128],
    });
  });

  test('the host can exit interaction and restore the viewport without a separate global Escape listener', () => {
    const focused = createManager(createCard());
    const internals = focused.manager as unknown as CardServiceInternals;
    const { setViewport } = (focused.manager as unknown as { options: { setViewport: ReturnType<typeof vi.fn> } }).options;

    focused.manager.attach();
    const idleEscape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

    document.dispatchEvent(idleEscape);
    expect(idleEscape.defaultPrevented).toBe(false);
    expect(focused.manager.exitInteraction()).toBe(false);
    internals.state.editing = { id: 'card-1', restoreViewport: { zoom: 2, translation: [10, 20] }, ignoreViewportZoomChange: false };
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

    document.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(false);
    expect(internals.state.editing?.id).toBe('card-1');
    expect(focused.manager.exitInteraction()).toBe(true);
    expect(internals.state.editing).toBeUndefined();
    expect(setViewport).toHaveBeenCalledWith({ zoom: 2, translation: [10, 20] });
    focused.manager.dispose();
    internals.state.editing = { id: 'card-1', ignoreViewportZoomChange: false };
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(internals.state.editing?.id).toBe('card-1');
  });

  test('iframe Escape messages are forwarded to the host only for the currently interacting card', () => {
    const focused = createManager(createCard());
    const internals = focused.manager as unknown as CardServiceInternals;
    const content = document.createElement('div');
    const iframe = document.createElement('iframe');
    const otherFrame = document.createElement('iframe');

    document.body.append(content, otherFrame);
    content.append(iframe);
    focused.manager.attach();
    const cancelInteraction = vi.fn((event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        focused.manager.exitInteraction();
      }
    });

    focused.container.addEventListener('keydown', cancelInteraction);
    internals.state.contentElements.set('card-1', content);
    internals.state.editing = { id: 'card-1', ignoreViewportZoomChange: false };
    const data = { source: 'artis-card-html-interaction', type: 'escape' };

    window.dispatchEvent(new MessageEvent('message', { source: otherFrame.contentWindow, data }));
    expect(internals.state.editing?.id).toBe('card-1');
    window.dispatchEvent(new MessageEvent('message', { source: iframe.contentWindow, data: { ...data, type: 'other' } }));
    expect(internals.state.editing?.id).toBe('card-1');
    expect(cancelInteraction).not.toHaveBeenCalled();
    window.dispatchEvent(new MessageEvent('message', { source: iframe.contentWindow, data }));
    expect(cancelInteraction).toHaveBeenCalledOnce();
    expect(internals.state.editing).toBeUndefined();
    focused.manager.dispose();
    content.remove();
    otherFrame.remove();
  });

  test('refresh 只接受存在 HTML 描述的卡片，并调度重新渲染', () => {
    const focused = createManager(createCard());
    const manager = focused.manager;
    const scheduleRender = vi.spyOn(manager as unknown as CardServiceInternals, 'scheduleRender').mockImplementation(() => {});

    expect(manager.refresh('missing')).toBe(false);
    expect(manager.refresh('card-1')).toBe(true);
    expect(scheduleRender).toHaveBeenCalledOnce();
  });

  test('extension 更新使动态卡片内容失效并重新渲染', () => {
    const focused = createManager(createCard());
    const manager = focused.manager;
    const refresh = vi.spyOn(manager, 'refresh').mockReturnValue(true);

    manager.attach();
    focused.emit('item.propertychange', { id: 'card-1', propertyKeys: ['extension'] });

    expect(refresh).toHaveBeenCalledWith('card-1');
    manager.dispose();
  });

  test('patch 使用当前挂载容器上下文并支持 false 拒绝更新', () => {
    const focused = createManager(createCard());
    const manager = focused.manager;
    const internals = manager as unknown as CardServiceInternals;
    const container = document.createElement('div');
    const accepted = vi.fn(() => true);
    const rejected = vi.fn(() => false);

    internals.state.contentMountElements.set('card-1', container);
    internals.state.contents.set('card-1', {
      content: { kind: 'dom', render: () => undefined, patch: accepted },
    });

    expect(manager.patch('card-1', { value: 1 })).toBe(true);
    expect(accepted).toHaveBeenCalledWith({ value: 1 }, expect.objectContaining({
      id: 'card-1',
      container,
    }));
    internals.state.contents.set('card-1', {
      content: { kind: 'dom', render: () => undefined, patch: rejected },
    });
    expect(manager.patch('card-1', { value: 2 })).toBe(false);
    expect(manager.patch('missing', {})).toBe(false);
  });

  test('dispatchEvent 向卡片 iframe 发送协议消息并处理无目标情况', () => {
    const focused = createManager(createCard());
    const manager = focused.manager;
    const iframe = document.createElement('iframe');
    const postMessage = vi.fn();

    Object.defineProperty(iframe, 'contentWindow', { configurable: true, value: { postMessage } });
    const contentOverlay = document.createElement('div');

    contentOverlay.append(iframe);
    (manager as unknown as CardServiceInternals).state.contentElements.set('card-1', contentOverlay);

    expect(manager.dispatchEvent('card-1', 'custom', { value: 1 })).toBe(true);
    expect(postMessage).toHaveBeenCalledWith({
      detail: { value: 1 },
      payload: { value: 1 },
      source: 'artis-card-html-event',
      type: 'custom',
    }, '*');
    expect(manager.dispatchEvent('missing', 'custom')).toBe(false);
  });

  test('栅格化前验证目标尺寸，未挂载卡片返回 undefined', async () => {
    const focused = createManager(createCard());
    const manager = focused.manager;

    await expect(manager.rasterize('card-1', { width: 0, height: 100 })).resolves.toBeUndefined();
    await expect(manager.rasterize('missing', { width: 100, height: 100 })).resolves.toBeUndefined();
    expect(() => manager.layerElement).toThrow('[HTMLCardService] 尚未 attach');
  });

  test('渲染可见卡片覆盖层并在卡片隐藏后回收 DOM 状态', () => {
    const card = createCard();
    const focused = createManager(card, { cardTypeConfig: { autoHeight: false } });
    const manager = focused.manager;
    const internals = manager as unknown as CardServiceInternals;

    manager.attach();
    internals.render();

    const state = internals.state;

    expect(state.elements.get('card-1')).toBeTruthy();
    expect(state.contentElements.get('card-1')).toBeTruthy();
    expect(state.selectionElements.get('card-1')).toBeTruthy();
    expect(state.selectionLayer?.style.outline).toBe('none');
    expect(focused.container.querySelector('[data-item-id="card-1"]')).toBeTruthy();

    card.visible = false;
    internals.render();
    expect(state.elements.has('card-1')).toBe(false);
    manager.dispose();
  });

  test('double click enters editing through viewport focus and respects editable false', () => {
    const editable = createManager(createCard());
    const readOnly = createManager(createCard(), { editable: false });
    const fullBox = new Box2(new Vector2(0, 0), new Vector2(200, 1200));

    editable.getPixelBox.mockReturnValue(fullBox);
    const editableInternals = editable.manager as unknown as {
      state: { editing?: { id: string }; layer?: HTMLElement };
      getHTMLCardIdByEvent: (event: MouseEvent) => string | undefined;
      handleContainerDoubleClick: (event: MouseEvent) => void;
      syncContentInteraction: (id: string) => void;
      scheduleRender: () => void;
    };
    const readOnlyInternals = readOnly.manager as unknown as typeof editableInternals;

    editableInternals.state.layer = document.createElement('div');
    editableInternals.syncContentInteraction = vi.fn();
    editableInternals.scheduleRender = vi.fn();
    readOnlyInternals.state.layer = document.createElement('div');
    const editableEvent = new MouseEvent('dblclick', { cancelable: true, clientX: 20, clientY: 20 });
    const readOnlyEvent = new MouseEvent('dblclick', { cancelable: true });

    editableInternals.handleContainerDoubleClick(editableEvent);
    readOnlyInternals.handleContainerDoubleClick(readOnlyEvent);

    expect(editableInternals.state.editing?.id).toBe('card-1');
    expect(editableEvent.defaultPrevented).toBe(true);
    expect(editable.getViewportFocusBox).toHaveBeenCalledWith('card-1', {
      left: 48,
      right: 48,
      top: 48,
      bottom: 48,
      scale: 1.2,
    });
    expect(editable.viewportFit).toHaveBeenCalledTimes(1);
    expect(editable.getViewportRangeByBox).toHaveBeenCalledWith(fullBox, 1.2, 1.2, 1);
    expect(editable.setViewportRange).toHaveBeenCalledWith({
      minScale: 1,
      maxScale: 1.2,
      minTranslation: [-100, -50],
      maxTranslation: [100, 50],
    });
    expect(editable.viewportFit.mock.calls[0][0]).toBe(editable.getViewportFocusBox.mock.results[0].value);
    expect(editable.viewportFit.mock.calls[0][1]).toBe(editable.getViewportFocusBox.mock.calls[0][1]);
    expect(editable.viewportFit).toHaveBeenCalledWith(expect.any(Box2), {
      left: 48,
      right: 48,
      top: 48,
      bottom: 48,
      scale: 1.2,
    });
    expect(readOnlyInternals.state.editing).toBeUndefined();
    expect(readOnlyEvent.defaultPrevented).toBe(false);
    expect(readOnly.getViewportFocusBox).not.toHaveBeenCalled();
    expect(readOnly.viewportFit).not.toHaveBeenCalled();
  });

  test('clicking outside an editing card exits and blurs its focused iframe', () => {
    const focused = createManager(createCard());
    const internals = focused.manager as unknown as CardServiceInternals;
    const overlay = document.createElement('div');
    const content = document.createElement('div');
    const iframe = document.createElement('iframe');

    document.body.appendChild(focused.container);
    focused.manager.attach();
    overlay.appendChild(content);
    const layer = internals.state.layer;

    layer?.appendChild(overlay);
    internals.state.elements.set('card-1', overlay);
    internals.state.contentElements.set('card-1', content);
    content.appendChild(iframe);
    internals.state.editing = { id: 'card-1', ignoreViewportZoomChange: false };
    iframe.focus();

    expect(document.activeElement).toBe(iframe);
    layer?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 300, clientY: 300 }));

    expect(internals.state.editing).toBeUndefined();
    expect(document.activeElement).not.toBe(iframe);
    focused.manager.dispose();
    focused.container.remove();
  });

  test('fit focus uses the full page instead of cropping it to magnify a detail', () => {
    const focused = createManager(createCard(), { cardTypeConfig: { focusMode: 'fit', autoHeight: false } });
    const fullBox = new Box2(new Vector2(0, 0), new Vector2(1440, 900));
    const view = new ViewService(new Vector2(820, 852));
    const internals = focused.manager as unknown as CardServiceInternals & {
      options: HTMLCardServiceOptions;
      handleContainerDoubleClick: (event: MouseEvent) => void;
    };

    internals.options.getViewport = () => ({ zoom: view.zoom, translation: view.translation.toArray() });
    internals.options.getViewportRange = () => view.viewportRange;
    internals.options.getViewportRangeByBox = (...args) => view.getViewportRangeByBox(...args);
    internals.options.setViewportRange = range => view.setViewportRange(range);
    internals.options.setViewport = viewport => view.applyViewport(viewport.zoom, new Vector2(...viewport.translation), undefined, 'view');
    focused.viewportFit.mockImplementation((box: Box2, shiftParam: ViewportFitShiftParam) => view.fitToBox(box, shiftParam));
    focused.getPixelBox.mockReturnValue(fullBox);
    internals.state.layer = document.createElement('div');
    vi.spyOn(internals, 'scheduleRender').mockImplementation(() => {});
    internals.handleContainerDoubleClick(new MouseEvent('dblclick', { clientX: 20, clientY: 20 }));

    expect(focused.getViewportFocusBox).not.toHaveBeenCalled();
    expect(focused.viewportFit).toHaveBeenCalledWith(fullBox, { left: 48, right: 48, top: 48, bottom: 48, scale: 1.2 });
    expect(internals.state.editing?.id).toBe('card-1');
    const project = (point: Vector2): Vector2 => point.clone().subtract(view.center).multiply(view.zoom).add(view.center).add(view.translation);
    const topLeft = project(fullBox.min);
    const bottomRight = project(fullBox.max);

    expect(topLeft.x).toBeGreaterThanOrEqual(48);
    expect(topLeft.y).toBeGreaterThanOrEqual(48);
    expect(bottomRight.x).toBeLessThanOrEqual(820 - 48);
    expect(bottomRight.y).toBeLessThanOrEqual(852 - 48);
    focused.manager.exitInteraction();
    expect(view.zoom).toBe(1);
    expect(view.translation.toArray()).toEqual([0, 0]);
    view.dispose();
  });

  test('focused DOM card forwards wheel to the canvas and cancels native pinch zoom', () => {
    const canvas = document.createElement('canvas');
    const focused = createManager(createCard(), { canvasEventTarget: canvas });

    focused.container.append(canvas);
    focused.manager.attach();
    const layer = focused.manager.layerElement;
    const content = document.createElement('div');

    layer.append(content);
    const received: WheelEvent[] = [];

    canvas.addEventListener('wheel', event => received.push(event));
    canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 20, clientY: 20 }));

    const pinch = new WheelEvent('wheel', {
      bubbles: true, cancelable: true, ctrlKey: true, deltaY: -50, clientX: 80, clientY: 60,
    });

    content.dispatchEvent(pinch);
    const pan = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: 200 });

    content.dispatchEvent(pan);

    expect(pinch.defaultPrevented).toBe(true);
    expect(pan.defaultPrevented).toBe(true);
    expect(received).toHaveLength(2);
    expect(received[0]).toMatchObject({ ctrlKey: true, deltaY: -50, clientX: 80, clientY: 60 });
    expect(received[1].deltaX).toBe(200);
    // Canvas events must not be forwarded recursively.
    canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaX: 10 }));
    expect(received).toHaveLength(3);

    focused.manager.dispose();
    focused.container.append(layer);
    const afterDispose = new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -50 });

    content.dispatchEvent(afterDispose);
    expect(afterDispose.defaultPrevented).toBe(false);
    expect(received).toHaveLength(3);
  });

  test('DOM controls can consume wheel before the card forwards unhandled navigation', () => {
    const canvas = document.createElement('canvas');
    const focused = createManager(createCard(), { canvasEventTarget: canvas });

    focused.container.append(canvas);
    focused.manager.attach();
    const content = document.createElement('canvas');

    focused.manager.layerElement.append(content);
    canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 20, clientY: 20 }));
    const navigate = vi.fn();
    const zoomModel = vi.fn((event: WheelEvent) => event.preventDefault());

    canvas.addEventListener('wheel', navigate);
    content.addEventListener('wheel', zoomModel, { passive: false });
    for (const ctrlKey of [false, true]) {
      content.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 100, ctrlKey }));
    }
    expect(zoomModel).toHaveBeenCalledTimes(2);
    expect(navigate).not.toHaveBeenCalled();
    content.removeEventListener('wheel', zoomModel);
    content.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 100 }));
    expect(navigate).toHaveBeenCalledTimes(1);
    focused.manager.dispose();
  });

  test('card focus shift merges initialization and runtime updates', () => {
    const initialShift: ViewportFitShiftParam = { left: 80, scale: 2 };
    const focused = createManager(createCard(), { cardFocusShiftParam: initialShift });
    const manager = focused.manager;

    initialShift.left = 120;
    manager.setFocusShiftParam({ right: 96 });
    const internals = focused.manager as unknown as {
      state: { layer?: HTMLElement };
      getHTMLCardIdByEvent: (event: MouseEvent) => string | undefined;
      handleContainerDoubleClick: (event: MouseEvent) => void;
      syncContentInteraction: (id: string) => void;
      scheduleRender: () => void;
    };

    internals.state.layer = document.createElement('div');
    internals.syncContentInteraction = vi.fn();
    internals.scheduleRender = vi.fn();

    internals.handleContainerDoubleClick(new MouseEvent('dblclick', { cancelable: true, clientX: 20, clientY: 20 }));

    expect(focused.getViewportFocusBox).toHaveBeenCalledWith('card-1', {
      left: 80,
      right: 96,
      top: 48,
      bottom: 48,
      scale: 2,
    });
    expect(focused.viewportFit.mock.calls[0][1]).toBe(focused.getViewportFocusBox.mock.calls[0][1]);
  });

  test('pixel focus box refits an already closer viewport', () => {
    const focused = createManager(createCard(), {
      viewport: { zoom: 4, translation: [0, 0] },
      viewportSize: { width: 1000, height: 600 },
    });
    const internals = focused.manager as unknown as {
      state: { layer?: HTMLElement };
      getHTMLCardIdByEvent: (event: MouseEvent) => string | undefined;
      handleContainerDoubleClick: (event: MouseEvent) => void;
      syncContentInteraction: (id: string) => void;
      scheduleRender: () => void;
    };

    internals.state.layer = document.createElement('div');
    internals.syncContentInteraction = vi.fn();
    internals.scheduleRender = vi.fn();

    internals.handleContainerDoubleClick(new MouseEvent('dblclick', { cancelable: true, clientX: 20, clientY: 20 }));

    expect(focused.getViewportFocusBox).toHaveBeenCalledOnce();
    expect(focused.viewportFit).toHaveBeenCalledOnce();
  });

  test('pixel focus box refits when zoom 相同但 translation 仍需居中', () => {
    const focused = createManager(createCard(), {
      viewport: { zoom: 1, translation: [120, -80] },
      viewportSize: { width: 336, height: 216 },
    });
    const internals = focused.manager as unknown as {
      state: { layer?: HTMLElement };
      getHTMLCardIdByEvent: (event: MouseEvent) => string | undefined;
      handleContainerDoubleClick: (event: MouseEvent) => void;
      syncContentInteraction: (id: string) => void;
      scheduleRender: () => void;
    };

    internals.state.layer = document.createElement('div');
    internals.syncContentInteraction = vi.fn();
    internals.scheduleRender = vi.fn();

    internals.handleContainerDoubleClick(new MouseEvent('dblclick', { cancelable: true, clientX: 20, clientY: 20 }));

    expect(focused.getViewportFocusBox).toHaveBeenCalledOnce();
    expect(focused.viewportFit).toHaveBeenCalledOnce();
  });

  test('attach 修改静态宿主定位时，dispose 恢复原内联 position', () => {
    const focused = createManager(createCard());

    focused.manager.attach();

    expect(focused.manager.layerElement.parentElement).toBe(focused.container);
    expect(focused.container.style.position).toBe('relative');

    focused.manager.dispose();

    expect(focused.container.style.position).toBe('');
  });

  test('applies selected and preselected edge styles without covering card content', () => {
    const selected = createManager(createCard(), { selectedItemIds: ['card-1'] });
    const preselected = createManager(createCard(), { preSelectedItemId: 'card-1' });
    const selectedOverlay = document.createElement('div');
    const preselectedOverlay = document.createElement('div');
    const syncSelected = selected.manager as unknown as {
      syncOverlaySelection: (id: string, overlay: HTMLElement, selectionOverlay: HTMLElement) => void;
      makeSelectionOverlayTransparent: (selectionOverlay: HTMLElement) => void;
    };
    const syncPreselected = preselected.manager as unknown as {
      syncOverlaySelection: (id: string, overlay: HTMLElement, selectionOverlay: HTMLElement) => void;
    };

    syncSelected.syncOverlaySelection('card-1', document.createElement('div'), selectedOverlay);
    selected.content.makeSelectionOverlayTransparent(selectedOverlay);
    syncPreselected.syncOverlaySelection('card-1', document.createElement('div'), preselectedOverlay);

    expect(selectedOverlay.dataset.selected).toBe('true');
    expect(selectedOverlay.style.boxShadow).toBe('inset 0 0 0 1.5px rgba(255, 0, 0, 1)');
    expect(preselectedOverlay.dataset.preSelected).toBe('true');
    expect(preselectedOverlay.style.boxShadow).toBe('inset 0 0 0 3px rgba(235, 94, 0, 1)');
    expect(selectedOverlay.style.backgroundColor).toBe('transparent');
  });
});
