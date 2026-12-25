// @vitest-environment jsdom
import { runInNewContext } from 'node:vm';
import { vi, test, expect, describe, afterEach } from 'vitest';

import { renderDocumentContent, renderDOMContentInIframe } from '../../../../src/features/html-card/document-runtime';

describe('renderDocumentContent', () => {
  afterEach(() => vi.restoreAllMocks());

  test.each(['document', 'dom'] as const)('bridges Escape from %s iframe content without forwarding other keys', kind => {
    const overlay = document.createElement('div');

    document.body.append(overlay);
    const cleanup = kind === 'document'
      ? renderDocumentContent(overlay, { kind: 'document', entry: 'index.html', files: { 'index.html': '<input>' } })
      : renderDOMContentInIframe(overlay, () => undefined);
    const iframe = overlay.querySelector('iframe')!;
    const script = new DOMParser().parseFromString(iframe.srcdoc, 'text/html')
      .querySelector('script[data-artis-card-html-runtime-context]')!;
    const postMessage = vi.fn();
    const runtimeWindow = Object.assign(new EventTarget(), { parent: { postMessage } });

    try {
      runInNewContext(script.textContent ?? '', { window: runtimeWindow });
      runtimeWindow.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      expect(postMessage).not.toHaveBeenCalled();
      runtimeWindow.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(postMessage).toHaveBeenCalledExactlyOnceWith({ source: 'artis-card-html-interaction', type: 'escape' }, '*');
    } finally {
      cleanup();
      overlay.remove();
    }
  });

  test('renders documents in a sandbox without same-origin privileges by default', () => {
    const overlay = document.createElement('div');

    renderDocumentContent(overlay, {
      entry: 'index.html',
      files: { 'index.html': '<main>Prototype</main>' },
      kind: 'document',
    });

    const iframe = overlay.querySelector('iframe');

    expect(iframe?.getAttribute('sandbox')).toBe('allow-scripts');
    expect(iframe?.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(iframe?.srcdoc).toContain('data-vvfx-card-capture');
    expect(iframe?.srcdoc.length).toBeLessThan(20000);
  });

  test('blocks anchor navigation by default and allows explicit opt-in', () => {
    const overlay = document.createElement('div');

    renderDocumentContent(overlay, {
      entry: 'index.html',
      files: { 'index.html': '<a href="https://example.com">Open</a>' },
      kind: 'document',
    });
    const guarded = overlay.querySelector('iframe')?.srcdoc ?? '';

    expect(guarded).toContain('data-artis-card-html-anchor-navigation-guard');
    expect(guarded).toContain('event.preventDefault()');

    overlay.innerHTML = '';
    renderDocumentContent(overlay, {
      allowAnchorNavigation: true,
      entry: 'index.html',
      files: { 'index.html': '<a href="https://example.com">Open</a>' },
      kind: 'document',
    });

    expect(overlay.querySelector('iframe')?.srcdoc).not.toContain('data-artis-card-html-anchor-navigation-guard');
  });
});
