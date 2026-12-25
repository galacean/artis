import { describe, expect, test, vi } from 'vitest';

import {
  GOOGLE_STITCH_HTML_STREAM_DEBUG_PATCHES,
  HTML_STREAM_DEBUG_PATCHES,
  ORDINARY_HTML_STREAM_DEBUG_PATCHES,
  REAL_HTML_STREAM_DEBUG_EVENTS,
  createGoogleStitchHtmlStreamCanonicalFinalDocument,
  createRealMeituanFinalHtmlDocument,
  startHtmlStreamDebugMockFlow,
  startRealHtmlStreamDebugMockFlow,
} from './patch-flow';
import { REAL_MEITUAN_HTML_STREAM_CHUNKS } from './real-html-stream-fixture';

const chunksOf = (patches: readonly { kind: string; htmlChunk?: string }[]) =>
  patches.filter(patch => patch.kind === 'html-stream-chunk').map(patch => patch.htmlChunk ?? '');

describe('HTML stream patch fixtures', () => {
  test.each([
    ['focused', HTML_STREAM_DEBUG_PATCHES],
    ['ordinary', ORDINARY_HTML_STREAM_DEBUG_PATCHES],
    ['Google Stitch', GOOGLE_STITCH_HTML_STREAM_DEBUG_PATCHES],
  ])('%s emits raw chunks followed by exactly one complete event', (_name, patches) => {
    expect(patches.at(-1)?.kind).toBe('html-stream-complete');
    expect(patches.filter(patch => patch.kind === 'html-stream-complete')).toHaveLength(1);
    expect(patches.slice(0, -1).every(patch => patch.kind === 'html-stream-chunk')).toBe(true);
    expect(patches.map(patch => patch.revision)).toEqual(
      patches.map((_, index) => index + 1),
    );
  });

  test('replays the real production source without cumulative snapshots', () => {
    const streamPatches = REAL_HTML_STREAM_DEBUG_EVENTS.filter(
      patch => patch.kind !== 'html-stream-finalize',
    );

    expect(chunksOf(streamPatches).join('')).toBe(REAL_MEITUAN_HTML_STREAM_CHUNKS.join(''));
    expect(streamPatches.at(-1)?.kind).toBe('html-stream-complete');
    expect(REAL_HTML_STREAM_DEBUG_EVENTS.at(-1)?.kind).toBe('html-stream-finalize');
  });

  test('keeps the complete canonical Google Stitch source byte-for-byte', () => {
    const html = createGoogleStitchHtmlStreamCanonicalFinalDocument();

    expect(html).toContain('<title>');
    expect(chunksOf(GOOGLE_STITCH_HTML_STREAM_DEBUG_PATCHES).join('')).toBe(html);
  });

  test('materializes real image replacements only in the final helper', () => {
    const streamed = REAL_MEITUAN_HTML_STREAM_CHUNKS.join('');
    const finalHtml = createRealMeituanFinalHtmlDocument();

    expect(streamed).toContain('data-hm-html-picture-key');
    expect(finalHtml).not.toBe(streamed);
    expect(finalHtml).toContain('https://');
  });

  test('exposes typography roles and editable radius levels in the Meituan DOM', () => {
    const html = createRealMeituanFinalHtmlDocument();

    expect(html).toContain('font-heading');
    expect(html).toContain('font-body');
    expect(html).toContain('font-label');
    expect(html).toContain('rounded-sm');
    expect(html).toContain('rounded-md');
    expect(html).toContain('rounded-lg');
    expect(html).toContain('rounded-xl');
    expect(html).not.toMatch(/rounded-(?:2xl|3xl)/);
    expect(html).not.toMatch(/body\s*\{[^}]*font-family:/);
  });

  test('mock flow forwards patches in protocol order', () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    const patchCardHTML = vi.fn<(cardId: string, patch: unknown) => boolean>(() => true);

    startHtmlStreamDebugMockFlow({
      htmlCard: { patch: patchCardHTML },
      operations: { setItemExtension: vi.fn() },
    } as never, 'card');
    vi.runAllTimers();

    expect(patchCardHTML.mock.calls.map(call => call[1])).toEqual(HTML_STREAM_DEBUG_PATCHES);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test('paces the Meituan replay to expose prefill and between-chunk idle brush states', () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    const patchCardHTML = vi.fn<(cardId: string, patch: unknown) => boolean>(() => true);

    startRealHtmlStreamDebugMockFlow({
      htmlCard: { patch: patchCardHTML },
      operations: { setItemExtension: vi.fn() },
    } as never, 'meituan-card');

    vi.advanceTimersByTime(3999);
    expect(patchCardHTML).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(patchCardHTML).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(11999);
    expect(patchCardHTML).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(patchCardHTML).toHaveBeenCalledTimes(2);

    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
});
