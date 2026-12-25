// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import {
  HtmlElementTargeting,
  isTextEditableElement,
} from '../../../../src/features/html-card/element-targeting-runtime';

describe('HTML element targeting text capability', () => {
  it('accepts heading text separated by responsive br elements', () => {
    const heading = document.createElement('h1');

    heading.innerHTML = '把不确定的一句话，<br class="hidden sm:block">变成可核查的一条知识';

    expect(isTextEditableElement(heading)).toBe(true);
  });

  it('rejects headings with semantic child elements', () => {
    const heading = document.createElement('h1');

    heading.innerHTML = '<span>带局部样式的标题</span>';

    expect(isTextEditableElement(heading)).toBe(false);
  });

  it('clears both host and injected runtime selection state', () => {
    const iframe = document.createElement('iframe');

    document.body.append(iframe);
    const clearRuntimeSelection = vi.fn();

    Object.assign(iframe.contentWindow!, {
      __artisHtmlElementTargetingClearSelection: clearRuntimeSelection,
    });
    const targeting = new HtmlElementTargeting(iframe, {
      selectableRoot: 'body',
      sourceFile: 'test.html',
    });
    const listener = vi.fn();

    targeting.on('selectionchange', listener);

    targeting.clearSelection();

    expect(clearRuntimeSelection).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledWith(null);
    iframe.remove();
  });

  it('selects a validated element programmatically', () => {
    const iframe = document.createElement('iframe');

    document.body.append(iframe);
    iframe.contentDocument!.body.innerHTML = '<main><section><span>Text</span></section></main>';
    const targeting = new HtmlElementTargeting(iframe, {
      selectableRoot: 'main',
      sourceFile: 'test.html',
    });
    const listener = vi.fn();

    targeting.on('selectionchange', listener);
    const section = iframe.contentDocument!.querySelector('section')!;

    expect(targeting.selectElement(section)).toBe(true);
    expect(targeting.getSelection()?.element).toBe(section);
    expect(section.classList.contains('artis-html-element-target-selected')).toBe(true);
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ element: section }));
    expect(targeting.selectElement(document.body)).toBe(false);
    iframe.remove();
  });

  it('forwards runtime wheel payload through the host callback', () => {
    const iframe = document.createElement('iframe');

    document.body.append(iframe);
    const onWheel = vi.fn();
    const targeting = new HtmlElementTargeting(iframe, {
      onWheel,
      selectableRoot: 'body',
      sourceFile: 'test.html',
    });
    const payload = {
      altKey: false,
      clientX: 20,
      clientY: 30,
      ctrlKey: false,
      deltaMode: 0,
      deltaX: 12,
      deltaY: -24,
      deltaZ: 0,
      metaKey: false,
      shiftKey: false,
    }

    ;(targeting as unknown as {
      handleRuntimeWheel: (wheel: typeof payload) => void;
    }).handleRuntimeWheel(payload);

    expect(onWheel).toHaveBeenCalledWith(payload);
    iframe.remove();
  });

  it('injects pointerdown prevention so selecting does not focus-scroll the iframe', () => {
    const iframe = document.createElement('iframe');

    document.body.append(iframe);
    const targeting = new HtmlElementTargeting(iframe, {
      selectableRoot: 'body',
      sourceFile: 'test.html',
    });

    targeting.attach();

    const runtime = iframe.contentDocument?.getElementById(
      'artis-html-element-targeting-runtime-script',
    );

    expect(runtime?.textContent).toContain(
      'document.addEventListener(\'pointerdown\', onPointerDown, true)',
    );
    targeting.destroy();
    iframe.remove();
  });

  it('does not select iframe elements when a chat panel overlaps the iframe rectangle', () => {
    const canvas = document.createElement('div');
    const layer = document.createElement('div');

    layer.className = 'artis-card-html-overlay-layer';
    const iframe = document.createElement('iframe');

    layer.append(iframe);
    canvas.append(layer);
    const chat = document.createElement('div');

    document.body.append(canvas, chat);
    iframe.contentDocument!.body.innerHTML = '<h1 id="title">Title</h1>';
    vi.spyOn(iframe, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, right: 500, bottom: 400, width: 500, height: 400,
    } as DOMRect);
    Object.defineProperty(iframe.contentDocument!, 'elementFromPoint', {
      configurable: true,
      value: vi.fn(() => iframe.contentDocument!.getElementById('title')),
    });
    const targeting = new HtmlElementTargeting(iframe, {
      selectableRoot: 'body',
      sourceFile: 'test.html',
    });

    targeting.attach();
    const selectionchange = vi.fn();

    targeting.on('selectionchange', selectionchange);

    canvas.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 30 }));
    expect(targeting.getSelection()?.element.id).toBe('title');
    selectionchange.mockClear();
    const chatPress = new MouseEvent('pointerdown', {
      bubbles: true, cancelable: true, clientX: 20, clientY: 30,
    });

    chat.dispatchEvent(chatPress);
    chat.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 30 }));

    expect(chatPress.defaultPrevented).toBe(false);
    expect(targeting.getSelection()?.element.id).toBe('title');
    expect(selectionchange).not.toHaveBeenCalled();
    targeting.destroy();
    canvas.remove();
    chat.remove();
  });

  it('emits activate when the same host canvas gesture reaches the second click', () => {
    const canvas = document.createElement('div');
    const layer = document.createElement('div');

    layer.className = 'artis-card-html-overlay-layer';
    const iframe = document.createElement('iframe');

    layer.append(iframe);
    canvas.append(layer);
    document.body.append(canvas);
    iframe.contentDocument!.body.innerHTML = '<h1 id="title">Title</h1>';
    vi.spyOn(iframe, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, right: 500, bottom: 400, width: 500, height: 400,
    } as DOMRect);
    Object.defineProperty(iframe.contentDocument!, 'elementFromPoint', {
      configurable: true,
      value: vi.fn(() => iframe.contentDocument!.getElementById('title')),
    });
    const targeting = new HtmlElementTargeting(iframe, {
      selectableRoot: 'body',
      sourceFile: 'test.html',
    });
    const activate = vi.fn();

    targeting.on('activate', activate);
    targeting.attach();

    canvas.dispatchEvent(new MouseEvent('click', {
      bubbles: true,
      clientX: 20,
      clientY: 30,
      detail: 2,
    }));

    expect(activate).toHaveBeenCalledOnce();
    expect(activate.mock.calls[0][0].element.id).toBe('title');
    targeting.destroy();
    canvas.remove();
  });

  it('emits activate for the injected iframe runtime message', () => {
    const iframe = document.createElement('iframe');

    document.body.append(iframe);
    iframe.contentDocument!.body.innerHTML = '<h1 id="title">Title</h1>';
    const targeting = new HtmlElementTargeting(iframe, {
      selectableRoot: 'body',
      sourceFile: 'test.html',
    });
    const activate = vi.fn();

    targeting.on('activate', activate)

    ;(targeting as unknown as {
      handleRuntimeMessage: (event: MessageEvent<unknown>) => void;
    }).handleRuntimeMessage({
      data: {
        source: 'artis-html-element-targeting-runtime',
        target: { id: 'title' },
        type: 'html-element-targeting-activate',
      },
      source: iframe.contentWindow,
    } as MessageEvent<unknown>);

    expect(activate).toHaveBeenCalledOnce();
    expect(activate.mock.calls[0][0].element.id).toBe('title');
    iframe.remove();
  });
});
