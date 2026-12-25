// @vitest-environment jsdom
import { describe,expect,test,vi } from 'vitest';

import { createCard,createManager } from './card-service-fixture';

describe('autoHeight behavior', () => {

  test('does not observe same-origin iframe documents in message mode', () => {
    const { state, autoHeight, setCardItemHeight } = createManager(createCard());
    const mount = document.createElement('div');
    const iframe = document.createElement('iframe');

    mount.appendChild(iframe);
    document.body.appendChild(mount);
    const iframeDocument = iframe.contentDocument!;

    iframeDocument.documentElement.style.height = '100%';
    iframeDocument.documentElement.style.minHeight = '100%';
    iframeDocument.body.style.height = '100%';
    iframeDocument.body.style.minHeight = '100%';

    const resizeDisconnect = vi.fn();

    vi.stubGlobal('ResizeObserver', class {
      observe () {}
      disconnect () {
        resizeDisconnect();
      }
    });
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const addWindowListener = vi.spyOn(window, 'addEventListener');
    const postMessage = vi.spyOn(iframe.contentWindow!, 'postMessage');

    state.contentMountElements.set('card-1', mount);
    state.contentElements.set('card-1', mount);
    state.autoHeightModes.set('card-1', 'message');

    autoHeight.syncAutoHeight('card-1', true);
    autoHeight.measureAutoHeight('card-1');

    expect(iframeDocument.documentElement.style.height).toBe('100%');
    expect(iframeDocument.documentElement.style.minHeight).toBe('100%');
    expect(iframeDocument.body.style.height).toBe('100%');
    expect(iframeDocument.body.style.minHeight).toBe('100%');
    expect(resizeDisconnect).not.toHaveBeenCalled();
    expect(requestAnimationFrame).not.toHaveBeenCalled();
    expect(setCardItemHeight).not.toHaveBeenCalled();
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      source: 'artis-card-html-auto-height-request',
      id: 'card-1',
    }), '*');
    expect(addWindowListener).not.toHaveBeenCalledWith('message', expect.any(Function));

    autoHeight.cleanupAutoHeight('card-1');
    expect(resizeDisconnect).not.toHaveBeenCalled();
    addWindowListener.mockRestore();
    mount.remove();
    vi.unstubAllGlobals();
  });

  test('enables auto height from card type config and ignores fixed children', () => {
    const { autoHeight, setCardItemHeight } = createManager(createCard(), {
      cardTypeConfig: { autoHeight: true },
    });
    const container = document.createElement('div');
    const content = document.createElement('main');
    const fixed = document.createElement('footer');

    Object.defineProperties(content, { offsetTop: { value: 0 }, offsetHeight: { value: 240 } });
    Object.defineProperties(fixed, { offsetTop: { value: 0 }, offsetHeight: { value: 5000 } });
    fixed.style.position = 'fixed';
    container.append(content, fixed);

    expect(autoHeight.getChildrenNaturalHeight(container)).toBe(240);
    autoHeight.applyAutoHeight('card-1', 240);
    expect(setCardItemHeight).toHaveBeenCalledWith('card-1', 240, 'top', 'transient');
  });

  test('rejects stale or wrong-width iframe height measurements', () => {
    const item = createCard();
    const { state, autoHeight, setCardItemHeight } = createManager(item);

    state.autoHeightSyncStates.set('card-1', {
      contentRevision: 0,
      requestId: 2,
      requestWidth: 200,
    });

    autoHeight.handleAutoHeightMeasurement('card-1', {
      contentRevision: 1,
      height: 300,
      measuredWidth: 200,
      requestId: 1,
    });
    autoHeight.handleAutoHeightMeasurement('card-1', {
      contentRevision: 1,
      height: 300,
      measuredWidth: 240,
      requestId: 2,
    });
    expect(setCardItemHeight).not.toHaveBeenCalled();

    autoHeight.handleAutoHeightMeasurement('card-1', {
      contentRevision: 1,
      height: 300,
      measuredWidth: 200,
      requestId: 2,
    });
    expect(setCardItemHeight).toHaveBeenCalledWith('card-1', 300, 'top', 'transient');
  });

  test('uses measured CSS height directly when autoScale is false', () => {
    const item = createCard();
    const { state, autoHeight, setCardItemHeight } = createManager(item);
    const scaleOverlay = document.createElement('div');

    scaleOverlay.style.height = '200px';
    state.contentScaleElements.set('card-1', scaleOverlay);

    autoHeight.applyAutoHeight('card-1', 120);

    expect(setCardItemHeight).toHaveBeenCalledWith('card-1', 120, 'top', 'transient');
  });

  test('uses asymmetric tolerance to prevent a one-pixel auto-height oscillation', () => {
    const item = createCard();

    item.property.width = 1440;
    item.property.height = 6328;
    const { autoHeight, setCardItemHeight } = createManager(item);
    const applyAutoHeight = autoHeight.applyAutoHeight.bind(autoHeight);

    applyAutoHeight('card-1', 6327, { contentRevision: 0, width: 1440 });
    expect(setCardItemHeight).not.toHaveBeenCalled();

    item.property.height = 6327;
    applyAutoHeight('card-1', 6328, { contentRevision: 1, width: 1440 });
    expect(setCardItemHeight).toHaveBeenCalledWith('card-1', 6328, 'top', 'transient');

    item.property.height = 6328;
    setCardItemHeight.mockClear();
    applyAutoHeight('card-1', 6300, { contentRevision: 1, width: 1440 });
    expect(setCardItemHeight).toHaveBeenCalledWith('card-1', 6300, 'top', 'transient');
  });

  test('groups resize auto height into one history batch and keeps drag updates transient', () => {
    const item = createCard();
    const {
      state, autoHeight,
      setCardItemHeight,
      beginCardResizeHistory,
      endCardResizeHistory,
    } = createManager(item, { selectedItemIds: ['card-1'] });
    const mount = document.createElement('div');
    const content = document.createElement('main');

    Object.defineProperties(content, { offsetTop: { value: 0 }, offsetHeight: { value: 260 } });
    mount.appendChild(content);
    const frames: FrameRequestCallback[] = [];

    vi.stubGlobal('requestAnimationFrame', vi.fn(callback => {
      frames.push(callback);

      return frames.length;
    }));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    state.autoHeightModes.set('card-1', 'measure');
    state.contentMountElements.set('card-1', mount);

    autoHeight.handleTransformDragStart('resize-selection');
    autoHeight.applyAutoHeight('card-1', 220);
    autoHeight.handleTransformDragEnd('resize-selection');
    frames.splice(0).forEach(callback => callback(0));

    expect(beginCardResizeHistory).toHaveBeenCalledOnce();
    expect(setCardItemHeight).toHaveBeenCalledWith('card-1', 220, 'top', 'transient');
    expect(setCardItemHeight).toHaveBeenCalledWith('card-1', 260, 'top', 'historical');
    expect(endCardResizeHistory).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
