// @vitest-environment jsdom
import { it, vi, expect, describe } from 'vitest';
import { renderCardContent } from '../../../../src/features/html-card/card-content-runtime';

describe('renderCardContent', () => {
  it('将 inline 内容转成 iframe 文档并在清理时移除内容与监听', () => {
    const overlay = document.createElement('div');
    const cleanup = vi.fn();
    const onAutoHeightMode = vi.fn();
    const dispose = renderCardContent(overlay, {
      kind: 'inline',
      html: '<main>inline</main>',
      cleanup,
    }, {
      id: 'card-1',
      autoHeight: true,
      onAutoHeightMode,
      onAutoHeight: vi.fn(),
      onStreamRuntimePhase: vi.fn(),
    });

    expect(onAutoHeightMode).toHaveBeenCalledWith('message');
    expect(overlay.querySelector('iframe')?.srcdoc).toContain('<main>inline</main>');
    dispose?.();
    expect(cleanup).toHaveBeenCalledWith(overlay);
    expect(overlay.querySelector('iframe')).toBeNull();
  });

  it('在 iframe DOM 模式 load 后挂载到 iframe 自己的 document，并清理迟到内容', () => {
    const overlay = document.createElement('div');
    const render = vi.fn();
    const cleanup = vi.fn();
    const dispose = renderCardContent(overlay, {
      kind: 'dom',
      target: 'iframe',
      render,
      cleanup,
    });
    const iframe = overlay.querySelector('iframe')!;
    const iframeDocument = document.implementation.createHTMLDocument('iframe');

    Object.defineProperty(iframe, 'contentDocument', { configurable: true, value: iframeDocument });
    iframe.dispatchEvent(new Event('load'));

    expect(render).toHaveBeenCalledWith(expect.objectContaining({ ownerDocument: iframeDocument }));
    dispose?.();
    expect(cleanup).toHaveBeenCalledOnce();
    expect(overlay.querySelector('iframe')).toBeNull();
  });

  it('owns DOM rendering, auto-height mode and cleanup', () => {
    const overlay = document.createElement('div');
    const render = vi.fn((container: HTMLElement) => {
      container.textContent = 'card';
    });
    const cleanup = vi.fn();
    const onAutoHeightMode = vi.fn();

    const dispose = renderCardContent(overlay, {
      kind: 'dom',
      render,
      cleanup,
    }, {
      id: 'card-1',
      autoHeight: true,
      onAutoHeightMode,
      onAutoHeight: vi.fn(),
      onStreamRuntimePhase: vi.fn(),
    });

    expect(render).toHaveBeenCalledWith(overlay);
    expect(onAutoHeightMode).toHaveBeenCalledWith('measure');
    dispose?.();
    expect(cleanup).toHaveBeenCalledWith(overlay);
  });
});
