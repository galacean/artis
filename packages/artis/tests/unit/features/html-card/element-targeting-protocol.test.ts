// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HtmlElementTargeting } from '../../../../src/features/html-card/element-targeting-runtime';

/** This is a test of the private member `HtmlElementTargeting` from the real signature found in `src/features/html-card/element-targeting-runtime.ts`. */
type TargetingInternals = {
  iframe: HTMLIFrameElement;
  handleRuntimeMessage (event: { source: MessageEventSource | null; data: unknown }): void;
};

function createTargeting () {
  const iframe = document.createElement('iframe');

  document.body.append(iframe);
  const iframeDocument = iframe.contentDocument!;
  const root = iframeDocument.createElement('main');
  const target = iframeDocument.createElement('button');

  target.id = 'save-button';
  target.setAttribute('data-label', 'Save');
  target.setAttribute('data-edit-id', 'save');
  target.setAttribute('data-state', 'ready');
  target.style.color = 'red';
  target.textContent = 'Save';
  root.id = 'root';
  root.append(target);
  iframeDocument.body.append(root);
  Object.defineProperty(iframe, 'clientWidth', { configurable: true, value: 200 });
  Object.defineProperty(iframe, 'clientHeight', { configurable: true, value: 100 });
  iframe.getBoundingClientRect = () => ({
    left: 10,
    top: 20,
    right: 210,
    bottom: 120,
    width: 200,
    height: 100,
    x: 10,
    y: 20,
    toJSON: () => ({}),
  });
  const wheelTarget = document.createElement('div');

  document.body.append(wheelTarget);
  const targeting = new HtmlElementTargeting(iframe, {
    selectableRoot: '#root',
    sourceFile: 'index.html',
    getWheelEventTarget: () => wheelTarget,
  });

  return { iframe, iframeDocument, root, target, wheelTarget, targeting };
}

function runtimeEvent (targeting: HtmlElementTargeting, data: unknown) {
  const iframe = (targeting as unknown as TargetingInternals).iframe;

  return {
    source: iframe.contentWindow,
    data,
  } as MessageEvent<unknown>;
}

describe('HtmlElementTargeting', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('注入并清理 iframe 运行时脚本，同时支持就绪事件', () => {
    const { targeting, iframeDocument } = createTargeting();
    const ready = vi.fn();

    targeting.on('ready', ready);

    targeting.attach();
    expect(iframeDocument.getElementById('artis-html-element-targeting-runtime-script')).toBeTruthy();
    expect(iframeDocument.body.dataset.artisHtmlElementTargetingRuntime).toBe('injected')

    ; (targeting as unknown as TargetingInternals).handleRuntimeMessage(runtimeEvent(targeting, {
      source: 'artis-html-element-targeting-runtime',
      type: 'html-element-targeting-ready',
    }));
    expect(ready).toHaveBeenCalledWith(iframeDocument);

    targeting.destroy();
    expect(iframeDocument.getElementById('artis-html-element-targeting-runtime-script')).toBeNull();
    expect(iframeDocument.body.dataset.artisHtmlElementTargetingRuntime).toBeUndefined();
    expect(targeting.getSelection()).toBeNull();
  });

  it('处理选择和悬停消息并生成可编辑元素快照', () => {
    const { targeting, target } = createTargeting();
    const selection = vi.fn();
    const hover = vi.fn();
    const unsubscribe = targeting.on('selectionchange', selection);

    targeting.on('hoverchange', hover);
    const message = {
      source: 'artis-html-element-targeting-runtime',
      type: 'html-element-targeting-select',
      target: { id: 'save-button', sourceFile: 'index.html' },
    }

    ; (targeting as unknown as TargetingInternals).handleRuntimeMessage(runtimeEvent(targeting, message));

    expect(selection).toHaveBeenCalledWith(expect.objectContaining({
      element: target,
      id: 'save-button',
      label: 'Save',
      tagName: 'button',
      sourceFile: 'index.html',
      textContent: 'Save',
      capabilities: expect.objectContaining({ canEditText: true }),
      attributes: expect.objectContaining({ 'data-state': 'ready' }),
      styles: expect.objectContaining({ inline: expect.objectContaining({ color: 'red' }) }),
    }));
    expect(target.classList.contains('artis-html-element-target-selected')).toBe(false);
    expect(targeting.getSelection()?.element).toBe(target)

    ; (targeting as unknown as TargetingInternals).handleRuntimeMessage(runtimeEvent(targeting, {
      source: 'artis-html-element-targeting-runtime',
      type: 'html-element-targeting-hover',
      target: { id: 'save-button', sourceFile: 'index.html' },
    }));
    expect(hover).toHaveBeenCalledWith(expect.objectContaining({ element: target }));

    targeting.clearSelection();
    expect(targeting.getSelection()).toBeNull();
    expect(selection).toHaveBeenCalledWith(null);
    unsubscribe();
  });

  it('拒绝不可信消息，并将滚轮事件转发到宿主目标', () => {
    const { targeting, wheelTarget } = createTargeting();

    class TestWheelEvent extends Event {
      altKey = false;
      clientX = 0;
      clientY = 0;
      ctrlKey = false;
      deltaMode = 0;
      deltaX = 0;
      deltaY = 0;
      deltaZ = 0;
      metaKey = false;
      shiftKey = false;

      constructor (type: string, init: Record<string, unknown> = {}) {
        super(type, { bubbles: Boolean(init.bubbles), cancelable: Boolean(init.cancelable) });
        for (const key of ['altKey', 'clientX', 'clientY', 'ctrlKey', 'deltaMode', 'deltaX', 'deltaY', 'deltaZ', 'metaKey', 'shiftKey']) {
          if (key in init) {
            ; (this as unknown as Record<string, unknown>)[key] = init[key];
          }
        }
      }
    }
    vi.stubGlobal('WheelEvent', TestWheelEvent);
    const wheel = vi.fn();

    wheelTarget.addEventListener('wheel', wheel);
    const ignored = vi.fn();

    targeting.on('selectionchange', ignored)

    ; (targeting as unknown as TargetingInternals).handleRuntimeMessage({
      source: window,
      data: {
        source: 'artis-html-element-targeting-runtime',
        type: 'html-element-targeting-select',
        target: { id: 'save-button' },
      },
    });
    expect(ignored).not.toHaveBeenCalled()

    ; (targeting as unknown as TargetingInternals).handleRuntimeMessage(runtimeEvent(targeting, {
      source: 'artis-html-element-targeting-runtime',
      type: 'html-element-targeting-wheel',
      wheel: {
        altKey: false,
        clientX: 20,
        clientY: 30,
        ctrlKey: true,
        deltaMode: 0,
        deltaX: 1,
        deltaY: 2,
        deltaZ: 0,
        metaKey: false,
        shiftKey: false,
      },
    }));

    expect(wheel).toHaveBeenCalledWith(expect.objectContaining({
      clientX: 30,
      clientY: 50,
      ctrlKey: true,
      deltaY: 2,
    }));
  });
});
