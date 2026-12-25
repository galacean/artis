import { it, expect, describe } from 'vitest';

import { createCardHTMLRuntimeId, withCardHTMLRuntimeContext } from '../../../../src/features/html-card/runtime-context';

describe('card html runtime context', () => {
  it('creates a distinct id for each render and injects it safely', () => {
    const first = createCardHTMLRuntimeId('card-1');
    const second = createCardHTMLRuntimeId('card-1');
    const html = withCardHTMLRuntimeContext('<html><head></head><body></body></html>', first);

    expect(first).not.toBe(second);
    expect(html).toContain('data-artis-card-html-runtime-context');
    expect(html).toContain('__ARTIS_CARD_HTML_RUNTIME_ID__');
    expect(html).toContain(JSON.stringify(first));
  });
});
