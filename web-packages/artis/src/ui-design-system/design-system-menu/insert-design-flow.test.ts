import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ItemSchema } from '@galacean/artis';

import {
  startInsertDesignAgentHtmlStreamMockFlow,
  startInsertDesignGoogleStitchHtmlStreamMockFlow,
} from './insert-design-flow';

function createMockArtis () {
  const patch = vi.fn((_cardId: string, _patch: unknown) => true);

  return {
    command: {
      execute: vi.fn((commandId: string, payload: ItemSchema | string[]) =>
        commandId === 'item.create' ? { createdIds: [(payload as ItemSchema).id] } : undefined),
    },
    htmlCard: { patch },
    operations: { setItemExtension: vi.fn() },
  };
}

function isHtmlPatch (payload: unknown): payload is { artifactType: 'html'; done?: boolean; kind: string } {
  return Boolean(payload && typeof payload === 'object' && 'artifactType' in payload && payload.artifactType === 'html');
}

describe('HTML stream Agent mock flows', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each([
    ['natural', startInsertDesignAgentHtmlStreamMockFlow, /^REQ_insert_design_stream_/],
    ['Google Stitch', startInsertDesignGoogleStitchHtmlStreamMockFlow, /^REQ_google_stitch_html_stream_/],
  ] as const)('emits ordered raw HTML chunks and completion for %s flow', (_name, startFlow, requirementPattern) => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    const artis = createMockArtis();

    const flow = startFlow(artis as never);

    vi.runAllTimers();

    expect(flow.requirementId).toMatch(requirementPattern);
    const htmlUpdates = artis.htmlCard.patch.mock.calls
      .map(call => call[1])
      .filter(isHtmlPatch);

    expect(htmlUpdates.length).toBeGreaterThan(0);
    expect(htmlUpdates.some(payload => payload.kind === 'html-stream-chunk')).toBe(true);
    expect(htmlUpdates.some(payload => payload.kind === 'html-stream-complete')).toBe(true);
    expect(htmlUpdates.every(payload =>
      payload.kind === 'html-stream-chunk' || payload.kind === 'html-stream-complete',
    )).toBe(true);
  });
});
