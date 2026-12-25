import { afterEach, describe, expect, test, vi } from 'vitest';

import {
  createHtmlDesignModeDocument,
  serializeCanonicalHtmlFromWindow,
  stripHtmlRuntimeArtifacts,
} from './html-design-mode';
import {
  freezeViewportHeightUnitsForHtml,
  restoreViewportFreezeRecords,
} from './html-viewport-freeze';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('html designMode document utilities', () => {
  test('freezes viewport-height units and records reversible canonical values', () => {
    vi.stubGlobal('window', {
      document: {
        documentElement: {
          clientHeight: 800,
          clientWidth: 1200,
        },
      },
      innerHeight: 800,
      innerWidth: 1200,
    });

    const html = freezeViewportHeightUnitsForHtml(
      '<main class="min-h-[85vh] md:max-h-screen h-dvh lg:min-h-[calc(100vh-4rem)]" style="min-height: 50vh; height: 10dvh; color: red">Edit me</main>',
      { height: 800, width: 1200 },
    );

    expect(html).toContain('class="min-h-[680px] md:max-h-[800px] h-[800px] lg:min-h-[calc(800px-4rem)]"');
    expect(html).toContain('style="min-height: 400px/*artis-vh:50vh*/; height: 80px/*artis-vh:10dvh*/; color: red"');
    expect(html).toContain('data-artis-html-vh-freeze=');
    expect(html).toContain('min-h-[680px]===min-h-[85vh]');
    expect(html).toContain('md:max-h-[800px]===md:max-h-screen');
    expect(html).toContain('h-[800px]===h-dvh');
    expect(html).toContain('lg:min-h-[calc(800px-4rem)]===lg:min-h-[calc(100vh-4rem)]');

    const restored = restoreViewportFreezeRecords(html);

    expect(restored).toContain('class="min-h-[85vh] md:max-h-screen h-dvh lg:min-h-[calc(100vh-4rem)]"');
    expect(restored).toContain('style="min-height: 50vh; height: 10dvh; color: red"');
    expect(restored).not.toContain('data-artis-html-vh-freeze');
  });

  test('does not freeze viewport-height tokens inside script text', () => {
    vi.stubGlobal('window', {
      document: {
        documentElement: {
          clientHeight: 800,
          clientWidth: 1200,
        },
      },
      innerHeight: 800,
      innerWidth: 1200,
    });

    const html = freezeViewportHeightUnitsForHtml(`
<script>
  const template = '<main class="min-h-[85vh]"></main>';
</script>
<main class="min-h-[85vh]">Preview</main>`, { height: 800, width: 1200 });

    expect(html).toContain('const template = \'<main class="min-h-[85vh]"></main>\';');
    expect(html).toContain('<main class="min-h-[680px]"');
    expect(html).toContain('data-artis-html-vh-freeze=');
  });

  test('creates an editable designMode document without runtime artifacts', () => {
    vi.stubGlobal('window', {
      document: {
        documentElement: {
          clientHeight: 800,
          clientWidth: 1200,
        },
      },
      innerHeight: 800,
      innerWidth: 1200,
    });

    const html = createHtmlDesignModeDocument(`<!doctype html><html data-design-system-runtime="ready">
<head>
  <style id="hm-base-style">.hm-brush{}</style>
</head>
<body>
  <main class="min-h-[85vh]"><h1>Editable</h1></main>
  <script id="hm-html-prototype-patch-runtime">patchRuntime()</script>
</body>
</html>`, { height: 800, width: 1200 });

    expect(html).toContain('document.designMode');
    expect(html).toContain('data-artis-html-design-mode');
    expect(html).toContain('class="min-h-[680px]"');
    expect(html).toContain('min-h-[680px]===min-h-[85vh]');
    expect(html).not.toContain('hm-html-prototype-patch-runtime');
    expect(html).not.toContain('data-design-system-runtime');
  });

  test('serializes edited iframe HTML back to clean canonical HTML', () => {
    const outerHTML = `<html data-design-system-runtime="ready" data-artis-html-design-mode="on">
<head>
  <style data-artis-html-viewport>html{width:100%}</style>
  <style id="hm-base-style">.hm-brush{}</style>
  <script id="huamei-design-system-runtime">runtime()</script>
  <script data-artis-card-html-auto-height>autoHeight()</script>
</head>
<body>
  <main class="min-h-[680px]" data-artis-html-vh-freeze="min-h-[680px]===min-h-[85vh]"><h1>Edited</h1></main>
  <script id="hm-html-prototype-patch-runtime">patchRuntime()</script>
  <script data-artis-html-design-mode>document.designMode='on'</script>
</body>
</html>`;
    const canonical = serializeCanonicalHtmlFromWindow({
      document: {
        documentElement: {
          outerHTML,
        },
      },
    } as unknown as Window);

    expect(canonical).toContain('<!doctype html>');
    expect(canonical).toContain('class="min-h-[85vh]"');
    expect(canonical).toContain('Edited');
    expect(canonical).not.toContain('min-h-[680px]');
    expect(canonical).not.toContain('data-artis-html-vh-freeze');
    expect(canonical).not.toContain('data-artis-card-html-auto-height');
    expect(canonical).not.toContain('data-artis-html-design-mode');
    expect(canonical).not.toContain('hm-html-prototype-patch-runtime');
  });

  test('strips host-owned runtime artifacts from canonical HTML by default', () => {
    const outerHTML = `<html>
<head>
  <script data-artis-card-html-auto-height>autoHeight()</script>
  <script data-artis-card-html-anchor-navigation-guard>guard()</script>
</head>
<body><main>Edited</main></body>
</html>`;

    const canonical = serializeCanonicalHtmlFromWindow({
      document: {
        documentElement: {
          outerHTML,
        },
      },
    } as unknown as Window);

    expect(canonical).not.toContain('data-artis-card-html-auto-height');
    expect(canonical).not.toContain('data-artis-card-html-anchor-navigation-guard');
  });

  test('strips runtime artifacts without requiring a browser window', () => {
    const html = stripHtmlRuntimeArtifacts(
      '<html data-design-system-runtime="ready"><head><style id="hm-base-style">x</style></head><body><main>Canonical</main></body></html>',
    );

    expect(html).toContain('<main>Canonical</main>');
    expect(html).not.toContain('hm-base-style');
    expect(html).not.toContain('data-design-system-runtime');
  });
});
