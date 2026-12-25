import { describe, expect, test, vi } from 'vitest';

import * as designSystemUi from '../index';
import type { HtmlCardDocumentSnapshot } from '../index';

function createStreamWindow (): Window {
  const document = {
    addEventListener: vi.fn(),
    close: vi.fn(),
    defaultView: {},
    open: vi.fn(),
    querySelectorAll: vi.fn(() => []),
    readyState: 'interactive',
    write: vi.fn(),
  };

  return { document } as unknown as Window;
}

describe('HTML card document controller', () => {
  test('persists one atomic snapshot for each stream transition', () => {
    const createController = designSystemUi.createHtmlCardDocumentController;

    expect(createController).toBeTypeOf('function');

    const snapshots: HtmlCardDocumentSnapshot[] = [];
    const contentWindow = createStreamWindow();
    const controller = createController({
      initialSnapshot: { mode: 'view', phase: 'prefill' },
      logicalViewport: { height: 667, width: 375 },
      onSnapshotChange: snapshot => snapshots.push(snapshot),
      previewHtml: '<html><body>loading</body></html>',
    });

    expect(controller.content.patch({
      htmlChunk: '<html><body>done</body></html>',
      kind: 'html-stream-chunk',
      revision: 1,
    }, { contentWindow })).toBe(true);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({
      mode: 'view',
      phase: 'patching',
      source: { revision: 1 },
    });

    expect(controller.content.patch({
      done: true,
      kind: 'html-stream-finalize',
    }, { contentWindow })).toBe(true);
    expect(snapshots).toHaveLength(2);
    expect(snapshots[1]).toMatchObject({
      mode: 'view',
      phase: 'final',
      source: { revision: 1 },
    });
  });

  test('owns the canonical design mode patch protocol', () => {
    const createController = designSystemUi.createHtmlCardDocumentController;
    const patchKind = designSystemUi.HTML_CARD_DESIGN_MODE_PATCH_KIND;

    expect(patchKind).toBe('html-design-mode');
    const snapshots: HtmlCardDocumentSnapshot[] = [];
    const controller = createController({
      initialSnapshot: {
        mode: 'view',
        phase: 'final',
        source: {
          agentHtml: '<html><body>done</body></html>',
          logicalViewport: { height: 667, width: 375 },
          resolvedHtml: '<html><body>done</body></html>',
          revision: 1,
        },
      },
      logicalViewport: { height: 667, width: 375 },
      onSnapshotChange: snapshot => snapshots.push(snapshot),
      previewHtml: '<html><body>loading</body></html>',
    });

    expect(controller.content.patch({ action: 'enter', kind: patchKind })).toBe(true);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({ mode: 'edit', phase: 'final' });
  });

  test('recovers runtime-polluted final HTML inside a canonical snapshot', () => {
    const createController = designSystemUi.createHtmlCardDocumentController;
    const agentHtml = '<html><body><main>done</main></body></html>';
    const controller = createController({
      initialSnapshot: {
        mode: 'view',
        phase: 'final',
        source: {
          agentHtml,
          logicalViewport: { height: 667, width: 375 },
          resolvedHtml: '<html><script id="hm-html-prototype-patch-runtime"></script><body>loading</body></html>',
          revision: 2,
        },
      },
      logicalViewport: { height: 667, width: 375 },
      onSnapshotChange: vi.fn(),
      previewHtml: '<html><body>loading</body></html>',
    });

    expect(controller.getSnapshot().source?.resolvedHtml).toBe(agentHtml);
    expect(controller.content.html).toContain('<main>done</main>');
  });

  test('rejects snapshots whose lifecycle and mode contradict each other', () => {
    const createController = designSystemUi.createHtmlCardDocumentController;
    const options = {
      logicalViewport: { height: 667, width: 375 },
      onSnapshotChange: vi.fn(),
      previewHtml: '<html><body>loading</body></html>',
    };

    expect(() => createController({
      ...options,
      initialSnapshot: { mode: 'edit', phase: 'prefill' },
    })).toThrow('edit mode requires final phase');
    expect(() => createController({
      ...options,
      initialSnapshot: {
        mode: 'view',
        phase: 'final',
        source: {
          agentHtml: '',
          logicalViewport: { height: 667, width: 375 },
          resolvedHtml: '',
          revision: 0,
        },
      },
    })).toThrow('final snapshot requires HTML content');
  });
});
