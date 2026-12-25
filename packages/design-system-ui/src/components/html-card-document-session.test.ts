import { describe, expect, test, vi } from 'vitest';

import { createHtmlCardDocumentSession } from './html-card-document-session';

function createStreamWindow () {
  const write = vi.fn();
  const document = {
    addEventListener: vi.fn(),
    close: vi.fn(),
    defaultView: {},
    open: vi.fn(),
    querySelectorAll: vi.fn(() => []),
    readyState: 'interactive',
    write,
  };

  return {
    contentWindow: { document } as unknown as Window,
    write,
  };
}

type FakeElement = {
  attributes: Record<string, string>;
  classList: { add: (...names: string[]) => void; remove: (...names: string[]) => void };
  id: string;
  parentNode?: { insertBefore: (element: FakeElement) => FakeElement };
  remove: () => void;
  setAttribute: (name: string, value: string) => void;
  getAttribute: (name: string) => string | null;
  src?: string;
  tagName: string;
  textContent: string;
}

function createFakeElement (tagName: string): FakeElement {
  const element: FakeElement = {
    attributes: {},
    classList: { add: vi.fn(), remove: vi.fn() },
    getAttribute: name => element.attributes[name] ?? null,
    id: '',
    remove: vi.fn(),
    setAttribute: (name, value) => {
      element.attributes[name] = value;
      if (name === 'src') {
        element.src = value;
      }
    },
    tagName,
    textContent: '',
  };

  return element;
}

describe('HTML card document session', () => {
  test('keeps Agent source separate from resolved preview source', () => {
    const session = createHtmlCardDocumentSession({
      mode: 'view',
      logicalViewport: { height: 667, width: 375 },
      previewHtml: '<!doctype html><html><body>loading</body></html>',
    });
    const { contentWindow } = createStreamWindow();

    session.content.patch({
      htmlChunk: '<!doctype html><html><head></head><body><img data-hm-html-picture-key="hero" src="loading://hero">',
      kind: 'html-stream-chunk',
      replacements: { hero: 'https://cdn.example.com/hero.png' },
      revision: 1,
    }, { contentWindow });
    session.content.patch({ htmlChunk: '</body></html>', kind: 'html-stream-chunk', revision: 2 }, { contentWindow });
    session.content.patch({ done: true, kind: 'html-stream-complete', revision: 3 }, { contentWindow });

    const persistedSource = session.getSource();

    expect(persistedSource).toMatchObject({
      agentHtml: expect.stringContaining('loading://hero'),
      logicalViewport: { height: 667, width: 375 },
      resolvedHtml: expect.stringContaining('https://cdn.example.com/hero.png'),
      revision: 3,
    });
    expect(session.exportHtml({ mode: 'agent-source' })).toContain('loading://hero');
    expect(session.exportHtml({ mode: 'resolved' })).toContain('https://cdn.example.com/hero.png');
    expect(session.exportHtml({ mode: 'resolved' })).not.toContain('data-hm-stream-runtime');
  });

  test('does not close an incomplete document while resolving chunk images', () => {
    const session = createHtmlCardDocumentSession({
      mode: 'view',
      logicalViewport: { height: 667, width: 375 },
      previewHtml: '<!doctype html><html><body>loading</body></html>',
    });
    const { contentWindow } = createStreamWindow();
    const parseFromString = vi.fn(() => {
      throw new Error('incomplete stream must not be parsed');
    });

    vi.stubGlobal('DOMParser', class {
      parseFromString = parseFromString;
    });

    session.content.patch({
      htmlChunk: '<!doctype html><html><body><main><section id="first"><img data-hm-html-picture-key="hero" src="loading://hero"></section>',
      kind: 'html-stream-chunk',
      replacements: { hero: 'https://cdn.example.com/hero.png' },
      revision: 1,
    }, { contentWindow });

    const firstChunkSource = session.getSource().resolvedHtml;

    expect(firstChunkSource).toContain('https://cdn.example.com/hero.png');
    expect(firstChunkSource).not.toContain('</main>');
    expect(firstChunkSource).not.toContain('</body>');
    expect(firstChunkSource).not.toContain('</html>');
    expect(parseFromString).not.toHaveBeenCalled();
    vi.unstubAllGlobals();

    session.content.patch({
      htmlChunk: '<section id="second">Second</section></main></body></html>',
      kind: 'html-stream-chunk',
      revision: 2,
    }, { contentWindow });
    session.content.patch({
      done: true,
      kind: 'html-stream-finalize',
    }, { contentWindow });

    const finalSource = session.getSource().resolvedHtml;

    expect(finalSource.indexOf('id="first"')).toBeLessThan(
      finalSource.indexOf('id="second"'),
    );
    expect(finalSource.match(/<\/main>/g)).toHaveLength(1);
  });

  test('applies chunk image replacements while the stream document is still loading', () => {
    const image = {
      closest: vi.fn(() => null),
      getAttribute: vi.fn((name: string) =>
        name === 'data-hm-html-picture-key' ? 'hero' : null,
      ),
      setAttribute: vi.fn(),
      tagName: 'IMG',
    };
    const document = {
      addEventListener: vi.fn(),
      close: vi.fn(),
      defaultView: {},
      open: vi.fn(),
      querySelectorAll: vi.fn((selector: string) =>
        selector === '[data-hm-html-picture-key]' ? [image] : [],
      ),
      readyState: 'loading',
      write: vi.fn(),
    };
    const contentWindow = { document } as unknown as Window;
    const session = createHtmlCardDocumentSession({
      mode: 'view',
      logicalViewport: { height: 667, width: 375 },
      previewHtml: '<!doctype html><html><body>loading</body></html>',
    });

    expect(session.content.patch({
      htmlChunk: '<!doctype html><html><head></head><body><img data-hm-html-picture-key="hero" src="loading://hero">',
      kind: 'html-stream-chunk',
      replacements: { hero: 'https://cdn.example.com/hero.png' },
      revision: 1,
    }, { contentWindow })).toBe(true);

    expect(image.setAttribute).toHaveBeenCalledWith(
      'src',
      'https://cdn.example.com/hero.png',
    );
    expect(image.setAttribute).toHaveBeenCalledWith(
      'data-hm-image-resolved',
      'true',
    );
    expect(document.addEventListener).not.toHaveBeenCalledWith(
      'DOMContentLoaded',
      expect.any(Function),
      { once: true },
    );
  });

  test('rejects duplicate and out-of-order revisions', () => {
    const session = createHtmlCardDocumentSession({
      mode: 'view',
      logicalViewport: { height: 667, width: 375 },
      previewHtml: '<html><body></body></html>',
    });
    const { contentWindow } = createStreamWindow();

    expect(session.content.patch({ htmlChunk: '<html><body>', kind: 'html-stream-chunk', revision: 1 }, { contentWindow })).toBe(true);
    expect(session.content.patch({ htmlChunk: '<main>', kind: 'html-stream-chunk', revision: 3 }, { contentWindow })).toBe(false);
    expect(session.getSource().revision).toBe(1);
  });

  test('passes the fixed logical viewport to the generation runtime', () => {
    const session = createHtmlCardDocumentSession({
      mode: 'view',
      logicalViewport: { height: 667, width: 375 },
      previewHtml: '<html><body></body></html>',
    });
    const { contentWindow, write } = createStreamWindow();

    session.content.patch({ htmlChunk: '<!doctype html><html><head></head><body>', kind: 'html-stream-chunk', revision: 1 }, { contentWindow });

    expect(write).toHaveBeenCalledWith(
      expect.stringContaining('"logicalViewport":{"height":667,"width":375}'),
    );
  });

  test('restores persisted source without replaying the stream', () => {
    const session = createHtmlCardDocumentSession({
      mode: 'view',
      logicalViewport: { height: 667, width: 375 },
      previewHtml: '<html><body>loading</body></html>',
      source: {
        agentHtml: '<html><body><img src="loading://hero"></body></html>',
        logicalViewport: { height: 667, width: 375 },
        resolvedHtml: '<html><body><img src="https://cdn.example.com/hero.png"></body></html>',
        revision: 4,
      },
    });

    expect(session.content.html).toContain('https://cdn.example.com/hero.png');
    expect(session.content.html).not.toContain('data-hm-stream-runtime');
    expect(session.exportHtml({ mode: 'agent-source' })).toContain('loading://hero');
  });

  test('switches to edit mode only through an explicit mode transition', () => {
    const refresh = vi.fn();
    const session = createHtmlCardDocumentSession({
      mode: 'view',
      logicalViewport: { height: 667, width: 375 },
      previewHtml: '<html><body>loading</body></html>',
      source: {
        agentHtml: '<html><body><main>Agent</main></body></html>',
        logicalViewport: { height: 667, width: 375 },
        resolvedHtml: '<html><body><main>Resolved</main></body></html>',
        revision: 2,
      },
    });

    session.setMode('edit', { refresh });

    expect(session.getMode()).toBe('edit');
    expect(session.content.html).toContain('data-artis-html-design-mode');
    expect(refresh).toHaveBeenCalledOnce();
  });

  test('resumes a generation session by replaying persisted chunks before the next revision', () => {
    const session = createHtmlCardDocumentSession({
      mode: 'view',
      logicalViewport: { height: 667, width: 375 },
      previewHtml: '<html><body>loading</body></html>',
      source: {
        agentHtml: '<!doctype html><html><head></head><body><main>first</main>',
        logicalViewport: { height: 667, width: 375 },
        resolvedHtml: '<!doctype html><html><head></head><body><main>first</main>',
        revision: 1,
      },
    });
    const { contentWindow, write } = createStreamWindow();

    expect(session.content.patch({
      htmlChunk: '<section>second</section>',
      kind: 'html-stream-chunk',
      revision: 2,
    }, { contentWindow })).toBe(true);

    expect(write).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('<main>first</main>'),
    );

    expect(write).toHaveBeenNthCalledWith(
      2,
      '<section>second</section>',
    );
  });

  test('completes the stream on finalize when no complete patch was sent', () => {
    const session = createHtmlCardDocumentSession({
      mode: 'view',
      logicalViewport: { height: 667, width: 375 },
      previewHtml: '<html><body>loading</body></html>',
    });
    const { contentWindow } = createStreamWindow();

    session.content.patch({
      htmlChunk: '<!doctype html><html><head></head><body><main>done</main></body></html>',
      kind: 'html-stream-chunk',
      revision: 1,
    }, { contentWindow });
    expect(session.content.patch({
      done: true,
      kind: 'html-stream-finalize',
    }, { contentWindow })).toBe(true);

    expect(contentWindow.document.close).toHaveBeenCalledOnce();
    expect(session.getMode()).toBe('view');
  });

  test('removes picture templates from persisted resolved HTML on finalize without replacements', () => {
    const session = createHtmlCardDocumentSession({
      mode: 'view',
      logicalViewport: { height: 667, width: 375 },
      previewHtml: '<html><body>loading</body></html>',
    });
    const { contentWindow } = createStreamWindow();

    session.content.patch({
      htmlChunk: '<!doctype html><html><head></head><body><template data-hm-html-pictures><img data-hm-html-picture-key="hero" src="loading://hero"></template><main>done</main></body></html>',
      kind: 'html-stream-chunk',
      revision: 1,
    }, { contentWindow });
    expect(session.content.patch({
      done: true,
      kind: 'html-stream-finalize',
    }, { contentWindow })).toBe(true);

    expect(session.getSource().resolvedHtml).not.toContain('data-hm-html-pictures');
    expect(session.getSource().resolvedHtml).toContain('<main>done</main>');
  });

  test('rejects finalize before any HTML source exists', () => {
    const session = createHtmlCardDocumentSession({
      mode: 'view',
      logicalViewport: { height: 667, width: 375 },
      previewHtml: '<html><body>loading</body></html>',
    });

    expect(session.content.patch({
      done: true,
      kind: 'html-stream-finalize',
    })).toBe(false);
  });

  test('applies Tailwind theme updates directly to a same-origin document', () => {
    const nodes = new Map<string, FakeElement>();
    const scripts: FakeElement[] = [];
    const configScript = createFakeElement('script');

    configScript.id = 'tailwind-config';
    configScript.textContent = 'window.tailwind = { config: { theme: { extend: { colors: { primary: "#ffd100" } } } } }';
    const cdnScript = createFakeElement('script');

    cdnScript.setAttribute('src', 'https://cdn.tailwindcss.com?plugins=forms,container-queries');
    cdnScript.parentNode = {
      insertBefore: element => {
        scripts.push(element);

        return element;
      },
    };
    nodes.set(configScript.id, configScript);
    scripts.push(configScript, cdnScript);
    const documentElement = createFakeElement('html');
    const frameDocument = {
      createElement: (tagName: string) => createFakeElement(tagName),
      defaultView: {},
      documentElement,
      getElementById: (id: string) => nodes.get(id) ?? null,
      getElementsByTagName: (tagName: string) => tagName === 'script' ? scripts : [],
      querySelectorAll: () => [],
      head: {
        appendChild: (element: FakeElement) => {
          nodes.set(element.id, element);

          return element;
        },
      },
    } as unknown as Document;
    const postMessage = vi.fn();
    const contentWindow = {
      document: frameDocument,
      postMessage,
    } as unknown as Window;
    const session = createHtmlCardDocumentSession({
      mode: 'view',
      logicalViewport: { height: 667, width: 375 },
      previewHtml: '<html><body>loading</body></html>',
    });

    expect(session.content.patch({
      tailwindConfig: {
        theme: { extend: { colors: { primary: '#08a750' } } },
      },
      themeMode: 'light',
    }, { contentWindow })).toBe(true);

    expect(configScript.textContent).toContain('#08a750');
    expect(configScript.textContent).not.toContain('#ffd100');
    expect(postMessage).not.toHaveBeenCalled();
  });

  test('persists the applied design runtime payload with the resolved source', () => {
    const postMessage = vi.fn();
    const contentWindow = {
      document: undefined,
      postMessage,
    } as unknown as Window;
    const session = createHtmlCardDocumentSession({
      mode: 'view',
      logicalViewport: { height: 667, width: 375 },
      previewHtml: '<html><body>loading</body></html>',
      source: {
        agentHtml: '<!doctype html><html><head><script id="tailwind-config">primary: "#ffd100"</script></head><body></body></html>',
        logicalViewport: { height: 667, width: 375 },
        resolvedHtml: '<!doctype html><html><head><script id="tailwind-config">primary: "#ffd100"</script></head><body></body></html>',
        revision: 1,
      },
    });

    session.content.patch({
      tailwindConfig: {
        theme: { extend: { colors: { primary: '#08a750' } } },
      },
      themeMode: 'light',
    }, { contentWindow });

    const persistedSource = session.getSource();

    expect(persistedSource).toMatchObject({
      designRuntimePayload: {
        tailwindConfig: {
          theme: { extend: { colors: { primary: '#08a750' } } },
        },
      },
    });

    const restored = createHtmlCardDocumentSession({
      mode: 'view',
      logicalViewport: { height: 667, width: 375 },
      previewHtml: '<html><body>loading</body></html>',
      source: persistedSource,
    });

    expect(restored.content.html).toContain('#08a750');
    expect(restored.exportHtml({ mode: 'agent-source' })).not.toContain('#08a750');
  });

  test('falls back to postMessage when the frame document is cross-origin', () => {
    const postMessage = vi.fn();
    const contentWindow = {
      get document () {
        throw new DOMException('Blocked', 'SecurityError');
      },
      postMessage,
    } as unknown as Window;
    const session = createHtmlCardDocumentSession({
      mode: 'view',
      logicalViewport: { height: 667, width: 375 },
      previewHtml: '<html><body>loading</body></html>',
    });
    const payload = {
      tailwindConfig: { theme: { extend: { colors: { primary: '#08a750' } } } },
      themeMode: 'light',
    };

    expect(() => session.content.patch(payload, { contentWindow })).not.toThrow();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        payload,
        source: 'huamei-design-system',
      }),
      '*',
    );
  });

});
