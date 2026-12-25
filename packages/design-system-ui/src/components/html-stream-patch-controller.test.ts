import { describe, expect, it, vi } from 'vitest';

import { createHtmlStreamPatchController, createHtmlStreamPatchesFromChunks } from './html-stream-patch-controller';
import type { HtmlStreamPatchContent } from './html-stream-patch-controller';

describe('HTML stream patch controller', () => {
  it('preserves raw chunk boundaries and emits one terminal complete event', () => {
    expect(createHtmlStreamPatchesFromChunks(['<body>', '<main>Demo</main>', '</body>'], {
      pageId: 'page-1',
    })).toEqual([
      { artifactType: 'html', htmlChunk: '<body>', kind: 'html-stream-chunk', pageId: 'page-1', revision: 1 },
      { artifactType: 'html', htmlChunk: '<main>Demo</main>', kind: 'html-stream-chunk', pageId: 'page-1', revision: 2 },
      { artifactType: 'html', htmlChunk: '</body>', kind: 'html-stream-chunk', pageId: 'page-1', revision: 3 },
      { artifactType: 'html', done: true, kind: 'html-stream-complete', pageId: 'page-1', revision: 4 },
    ]);
  });

  it('batches pending text without converting it to cumulative snapshots', () => {
    vi.useFakeTimers();
    const patches: HtmlStreamPatchContent[] = [];
    const controller = createHtmlStreamPatchController({
      flushMs: 20,
      pageId: 'page-1',
      patch: payload => {
        patches.push(payload);

        return true;
      },
    });

    controller.push('<main>');
    controller.push('Demo');
    vi.advanceTimersByTime(20);
    controller.push('</main>');
    controller.complete();

    expect(patches).toEqual([
      { artifactType: 'html', htmlChunk: '<main>Demo', kind: 'html-stream-chunk', pageId: 'page-1', revision: 1 },
      { artifactType: 'html', htmlChunk: '</main>', kind: 'html-stream-chunk', pageId: 'page-1', revision: 2 },
      { artifactType: 'html', done: true, kind: 'html-stream-complete', pageId: 'page-1', revision: 3 },
    ]);
    vi.useRealTimers();
  });
});
