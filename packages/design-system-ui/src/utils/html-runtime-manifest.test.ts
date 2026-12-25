import { describe, expect, it } from 'vitest';

import {
  HTML_RUNTIME_ARTIFACTS,
  collectPreservedHtmlRuntimeArtifacts,
} from './html-runtime-manifest';

describe('html runtime manifest', () => {
  it('classifies preservation and canonical stripping independently', () => {
    expect(HTML_RUNTIME_ARTIFACTS.map(artifact => [
      artifact.name,
      artifact.preserveAcrossDocumentOpen,
      artifact.stripFromCanonical,
    ])).toEqual([
      ['preview-base', true, true],
      ['preview-viewport', true, true],
      ['card-viewport', true, true],
      ['auto-height', true, true],
      ['anchor-navigation', true, true],
      ['card-runtime-context', true, true],
      ['patch-base-style', false, true],
      ['stream-runtime-script', false, true],
      ['stream-runtime-style', false, true],
      ['stream-runtime-visual', false, true],
    ]);
  });

  it('preserves initial head and body artifacts without duplicating source declarations', () => {
    const elements = [
      { matches: (selector: string) => selector === 'base[data-artis-html-preview-base]', outerHTML: '<base data-artis-html-preview-base href="https://example.com/">' },
      { matches: (selector: string) => selector.includes('auto-height'), outerHTML: '<script data-artis-card-html-auto-height>measure()</script>' },
    ] as unknown as Element[];

    const artifacts = collectPreservedHtmlRuntimeArtifacts(elements, {
      sourceHtml: '<html><head><base href="/source/"></head><body></body></html>',
    });

    expect(artifacts.head).toBe('');
    expect(artifacts.body).toBe('<script data-artis-card-html-auto-height>measure()</script>');
  });
});
