import { vi, test, expect, describe } from 'vitest';

import {
  requestCardHTMLAutoHeight,
  isCardHTMLAutoHeightMessage,
  withCardHTMLAutoHeightBridge,
  getCardHTMLStreamRuntimePhase,
} from '../../../../src/features/html-card/auto-height-runtime';

describe('withCardHTMLAutoHeightBridge', () => {
  test('keeps html unchanged when auto height id is missing', () => {
    const html = '<div>content</div>';

    expect(withCardHTMLAutoHeightBridge(html)).toBe(html);
  });

  test('measures content before scroll height so cards can shrink and ignores fixed children', () => {
    const html = withCardHTMLAutoHeightBridge('<body><div>content</div></body>', 'card-1');

    expect(html).toContain('Array.from(element.childNodes)');
    expect(html).toContain('window.getComputedStyle(node).position === \'fixed\'');
    expect(html).toContain('contentHeight > 0 ? contentHeight : scrollHeight');
    expect(html).toContain('artis-card-html-auto-height-request');
    expect(html).toContain('measuredWidth');
    expect(html).toContain('contentRevision');
    expect(html).toContain('requestId');
    expect(html).toContain('cancelAnimationFrame(frame);');
    expect(html).toContain('postHeight();');
    expect(html).toContain('data-artis-card-html-auto-height-style');
    expect(html).toContain('overflow:hidden!important');
    expect(html.indexOf('<script data-artis-card-html-auto-height>')).toBeLessThan(html.indexOf('</body>'));
  });

  test('requires layout identity on height messages', () => {
    expect(isCardHTMLAutoHeightMessage({
      source: 'artis-card-html-auto-height',
      id: 'card-1',
      height: 240,
      measuredWidth: 320,
      contentRevision: 3,
      requestId: 7,
    }, 'card-1')).toBe(true);
    expect(isCardHTMLAutoHeightMessage({
      source: 'artis-card-html-auto-height',
      id: 'card-1',
      height: 240,
    }, 'card-1')).toBe(false);
    expect(isCardHTMLAutoHeightMessage({
      source: 'artis-card-html-auto-height',
      id: 'card-1',
      height: 240,
      measuredWidth: Number.NaN,
      contentRevision: 3,
    }, 'card-1')).toBe(false);
  });

  test('sends request identity and expected logical width to the iframe', () => {
    const postMessage = vi.fn();
    const iframe = { contentWindow: { postMessage } } as unknown as HTMLIFrameElement;

    requestCardHTMLAutoHeight(iframe, 'card-1', { requestId: 4, expectedWidth: 375 });

    expect(postMessage).toHaveBeenCalledWith({
      source: 'artis-card-html-auto-height-request',
      id: 'card-1',
      requestId: 4,
      expectedWidth: 375,
    }, '*');
  });

  test('serializes arbitrary card ids without terminating the injected script', () => {
    const html = withCardHTMLAutoHeightBridge(
      '<body><main>content</main></body>',
      'card-</script><script>breakout()</script>\u2028\u2029',
    );
    const script = /<script data-artis-card-html-auto-height>([\s\S]*?)<\/script>/.exec(html)?.[1];

    expect(html).not.toContain('</script><script>breakout()');
    expect(html).toContain('\\u003c/script\\u003e');
    expect(html).toContain('\\u2028');
    expect(html).toContain('\\u2029');
    expect(script).toBeDefined();
    if (script === undefined) {
      throw new Error('Auto-height runtime script was not injected');
    }
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    expect(() => new Function(script)).not.toThrow();
  });
});

describe('getCardHTMLStreamRuntimePhase', () => {
  test('reads valid stream lifecycle messages', () => {
    expect(getCardHTMLStreamRuntimePhase({
      source: 'artis-card-html-stream-runtime',
      type: 'huamei:html-stream-runtime-status',
      payload: { phase: 'parsing', runtimeId: 'runtime-1' },
    }, 'runtime-1')).toBe('parsing');
  });

  test('rejects status messages from another source or render instance', () => {
    expect(getCardHTMLStreamRuntimePhase({
      source: 'other-runtime',
      type: 'huamei:html-stream-runtime-status',
      payload: { phase: 'parsing', runtimeId: 'runtime-1' },
    }, 'runtime-1')).toBeUndefined();
    expect(getCardHTMLStreamRuntimePhase({
      source: 'artis-card-html-stream-runtime',
      type: 'huamei:html-stream-runtime-status',
      payload: { phase: 'parsing', runtimeId: 'stale-runtime' },
    }, 'runtime-1')).toBeUndefined();
  });
});
