// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHostMessageListener, isCardHTMLDocumentMessage } from '../../../../src/features/html-card/host-message-runtime';

describe('HTML card host message runtime', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('只接受目标 iframe 的协议消息，并在清理后停止转发', () => {
    const iframe = document.createElement('iframe');
    const onMessage = vi.fn();
    const cleanup = createHostMessageListener(iframe, {
      kind: 'document',
      entry: 'index.html',
      files: { 'index.html': '' },
      allowHostMessaging: true,
      onMessage,
    });
    const message = { source: 'artis-card-html', type: 'custom', payload: { value: 1 } };

    window.dispatchEvent(new MessageEvent('message', { source: iframe.contentWindow, data: message }));
    window.dispatchEvent(new MessageEvent('message', { source: window, data: message }));
    window.dispatchEvent(new MessageEvent('message', { source: iframe.contentWindow, data: { source: 'other', type: 'custom' } }));

    expect(onMessage).toHaveBeenCalledWith(message);
    expect(onMessage).toHaveBeenCalledTimes(1);
    cleanup();
    window.dispatchEvent(new MessageEvent('message', { source: iframe.contentWindow, data: message }));
    expect(onMessage).toHaveBeenCalledTimes(1);
  });

  it('对空值、数组和缺失协议字段返回 false', () => {
    expect(isCardHTMLDocumentMessage(null)).toBe(false);
    expect(isCardHTMLDocumentMessage([])).toBe(false);
    expect(isCardHTMLDocumentMessage({ source: 'artis-card-html' })).toBe(false);
    expect(isCardHTMLDocumentMessage({ source: 'artis-card-html', type: 'ready' })).toBe(true);
  });

  it('未启用 host messaging 时返回可重复调用的空清理函数', () => {
    const iframe = document.createElement('iframe');
    const onMessage = vi.fn();
    const cleanup = createHostMessageListener(iframe, {
      kind: 'document',
      entry: 'index.html',
      files: {},
      onMessage,
    });

    cleanup();
    window.dispatchEvent(new MessageEvent('message', {
      source: iframe.contentWindow,
      data: { source: 'artis-card-html', type: 'custom' },
    }));
    expect(onMessage).not.toHaveBeenCalled();
  });
});
