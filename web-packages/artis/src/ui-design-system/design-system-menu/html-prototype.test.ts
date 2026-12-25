import { describe, expect, test } from 'vitest';
import {
  HTML_PROTOTYPE_PATCH_RUNTIME_EVENT,
  stripHtmlRuntimeArtifacts,
} from '@galacean/design-system-ui';
import {
  checkHtmlPrototypeQuality,
  createHtmlIntentPlan,
  createHtmlStreamLoadingPreviewDocument,
  createHtmlStreamPreviewDocument,
  renderHtmlPrototypeFinalDocument,
  renderHtmlPrototypeInitialDocument,
} from './demo-html-prototype';
import { AGENT_DESIGN_REPORT } from './agent-mock-data';

const report = AGENT_DESIGN_REPORT;
const TEST_LOGICAL_VIEWPORT = { height: 520, width: 760 };

describe('html prototype', () => {
  test('creates a valid final document from the page plan', () => {
    const page = createHtmlIntentPlan(report).pages[0];
    const html = renderHtmlPrototypeFinalDocument({ logicalViewport: TEST_LOGICAL_VIEWPORT, page, report });

    expect(html).toContain('<!doctype html>');
    expect(html).toContain('<main');
    expect(checkHtmlPrototypeQuality(html).passed).toBe(true);
  });

  test('creates an initial document with the shared brush runtime', () => {
    const page = createHtmlIntentPlan(report).pages[0];
    const html = renderHtmlPrototypeInitialDocument({
      agentEmpty: true,
      logicalViewport: TEST_LOGICAL_VIEWPORT,
      pageId: page.pageId,
      pageTitle: page.pageTitle,
      report,
    });

    expect(html).toContain('id="hm-html-prototype-patch-runtime"');
    expect(html).toContain('new MutationObserver');
    expect(html).toContain('mutation.addedNodes');
    expect(html).toContain('getBoundingClientRect');
    expect(html).toContain('.hm-page[data-agent-empty-html="true"] { background: transparent; border: 0; border-radius: 0; box-shadow: none; }');
    expect(html).not.toContain('DOMParser');
  });

  test('preserves canonical Tailwind source ordering in direct previews', () => {
    const canonical = `<!doctype html><html><head>
<title>Canonical title</title>
<script src="https://cdn.tailwindcss.com"></script>
<script>tailwind.config={theme:{extend:{colors:{brand:'#ffc300'}}}}</script>
<style>.business{color:red}</style>
</head><body><main class="bg-brand business">Content</main></body></html>`;
    const preview = createHtmlStreamPreviewDocument(canonical, {
      logicalViewport: { height: 900, width: 1440 },
      pageId: 'page',
      pageTitle: 'Ignored loading title',
      patchEventName: HTML_PROTOTYPE_PATCH_RUNTIME_EVENT,
    });

    expect(preview).toContain('<title>Canonical title</title>');
    expect(preview.indexOf('cdn.tailwindcss.com')).toBeLessThan(preview.indexOf('tailwind.config'));
    expect(preview.indexOf('tailwind.config')).toBeLessThan(preview.indexOf('.business'));
    expect(preview).toContain('data-hm-stream-runtime');
    expect(preview).toContain('new MutationObserver');
    expect(stripHtmlRuntimeArtifacts(preview)).toContain('bg-brand business');
  });

  test('creates a full-card loading preview', () => {
    const html = createHtmlStreamLoadingPreviewDocument({
      logicalViewport: TEST_LOGICAL_VIEWPORT,
      pageId: 'page',
      pageTitle: 'Loading',
      report,
    });

    expect(html).toContain('hm-html-prototype-patch-runtime');
    expect(html).toContain('data-loading-layout="full-card"');
  });
});
