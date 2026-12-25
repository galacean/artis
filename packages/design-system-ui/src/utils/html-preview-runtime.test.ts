import { describe, expect, test } from 'vitest';

import {
  hasHtmlPrototypePatchRuntimeSource,
  isHtmlStreamChunkContent,
  isHtmlStreamCompleteContent,
  isHtmlStreamFinalizeContent,
  renderHtmlPreviewPatchEffectCss,
  shouldApplyHtmlStreamRevision,
} from './html-preview-runtime';

describe('html preview stream protocol', () => {
  test('does not render the legacy brush tail', () => {
    expect(renderHtmlPreviewPatchEffectCss()).not.toContain('.hm-patch-brush::after');
  });

  test('detects the shared patch runtime in canonical HTML', () => {
    expect(hasHtmlPrototypePatchRuntimeSource(
      '<script id="hm-html-prototype-patch-runtime"></script>',
    )).toBe(true);
    expect(hasHtmlPrototypePatchRuntimeSource('<main>plain</main>')).toBe(false);
  });

  test('accepts raw chunk, completion and image finalization events', () => {
    expect(isHtmlStreamChunkContent({
      artifactType: 'html',
      htmlChunk: '<!doctype html>',
      kind: 'html-stream-chunk',
      pageId: 'page',
      revision: 1,
    })).toBe(true);
    expect(isHtmlStreamCompleteContent({
      artifactType: 'html',
      done: true,
      kind: 'html-stream-complete',
      pageId: 'page',
      revision: 2,
    })).toBe(true);
    expect(isHtmlStreamFinalizeContent({
      artifactType: 'html',
      done: true,
      kind: 'html-stream-finalize',
      pageId: 'page',
      replacements: { hero: 'https://example.com/hero.png' },
    })).toBe(true);
  });

  test('only applies increasing revisions', () => {
    expect(shouldApplyHtmlStreamRevision(undefined, 1)).toBe(true);
    expect(shouldApplyHtmlStreamRevision(1, 1)).toBe(false);
    expect(shouldApplyHtmlStreamRevision(1, 2)).toBe(true);
  });
});
