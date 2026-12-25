import { describe, expect, test } from 'vitest';
import type { DesignSystemRuntimePayload } from '@galacean/design-system';

import {
  prepareHtmlForCanvas,
  prepareHtmlForExport,
} from './html-runtime-documents';

const tailwindPayload: DesignSystemRuntimePayload = {
  fontStylesheets: [
    'https://fonts.example.test/css2?family=Playfair+Display:wght@700&display=swap',
    'https://fonts.example.test/css2?family=Playfair+Display:wght@700&display=swap',
  ],
  themeMode: 'dark',
  tailwindConfig: {
    // @ts-expect-error:: miss type
    darkMode: 'class',
    theme: {
      extend: {
        colors: {
          primary: '#1457ff',
        },
      },
    },
  },
};

const canonicalTailwindHtml = `<!doctype html>
<html>
  <head>
    <script src="https://cdn.tailwindcss.com?plugins=forms,container-queries"></script>
    <title>Preview</title>
  </head>
  <body>
    <main id="hm-page" class="min-h-screen bg-primary text-white">Hello</main>
  </body>
</html>`;

describe('html runtime document preparation', () => {
  test('prepares canvas html with preview, patch, and design-system runtimes', () => {
    const html = prepareHtmlForCanvas(canonicalTailwindHtml, {
      logicalViewport: { height: 800, width: 1200 },
      designRuntimePayload: tailwindPayload,
      previewHeadHtml: [
        '<style id="hm-base-style">html,body{margin:0}</style>',
        '<script id="hm-html-prototype-patch-runtime">window.__patchRuntime = true</script>',
      ],
    });

    expect(html).toContain('id="hm-base-style"');
    expect(html).toContain('id="hm-html-prototype-patch-runtime"');
    expect(html).toContain('id="tailwind-config"');
    expect(html.match(/data-hm-font-stylesheet/g)).toHaveLength(1);
    expect(html).toContain('family=Playfair+Display');
    expect(html).toContain('darkMode');
    expect(html).toContain('<html class="dark"');
    expect(html).toContain('min-h-[800px]');
    expect(html).toContain('data-artis-html-vh-freeze');
  });

  test('prepares export html with static tailwind surface and without preview runtimes', () => {
    const canvasHtml = prepareHtmlForCanvas(canonicalTailwindHtml, {
      logicalViewport: { height: 800, width: 1200 },
      designRuntimePayload: tailwindPayload,
      previewHeadHtml: [
        '<style id="hm-base-style">html,body{margin:0}</style>',
        '<script id="hm-html-prototype-patch-runtime">window.__patchRuntime = true</script>',
      ],
    });

    const html = prepareHtmlForExport(canvasHtml, {
      designRuntimePayload: tailwindPayload,
    });

    expect(html).toContain('<!doctype html>');
    expect(html).toContain('Hello');
    expect(html).toContain('cdn.tailwindcss.com');
    expect(html).toContain('id="tailwind-config"');
    expect(html).toContain('<html class="dark"');
    expect(html).not.toContain('hm-html-prototype-patch-runtime');
    expect(html).not.toContain('hm-base-style');
    expect(html).not.toContain('data-artis-html-vh-freeze');
    expect(html).not.toContain('min-h-[800px]');
    expect(html).toContain('min-h-screen');
  });

  test('freezes viewport units in arbitrary stylesheet selectors using the logical viewport', () => {
    const canonicalHtml = `<!doctype html><html><head><style>
.layout { min-height: 100vh; height: clamp(320px, 50vh, 900px); }
.sidebar { width: 25vmin; max-height: 10dvh; }
.label::after { content: "100vh"; }
/* preserve 75vh in comments */
</style></head><body><main style="height: calc(25svh + 10px)">Canvas</main></body></html>`;

    const canvasHtml = prepareHtmlForCanvas(canonicalHtml, {
      logicalViewport: { height: 800, width: 1200 },
    });

    expect(canvasHtml).toContain('min-height: 800px');
    expect(canvasHtml).toContain('clamp(320px, 400px/*artis-vh:50vh*/, 900px)');
    expect(canvasHtml).toContain('width: 200px');
    expect(canvasHtml).toContain('max-height: 80px');
    expect(canvasHtml).toContain('style="height: calc(200px/*artis-vh:25svh*/ + 10px)"');
    expect(canvasHtml).toContain('content: "100vh"');
    expect(canvasHtml).toContain('/* preserve 75vh in comments */');

    const exportedHtml = prepareHtmlForExport(canvasHtml);

    expect(exportedHtml).toContain('min-height: 100vh');
    expect(exportedHtml).toContain('clamp(320px, 50vh, 900px)');
    expect(exportedHtml).toContain('width: 25vmin');
    expect(exportedHtml).toContain('max-height: 10dvh');
  });

  test('freezes complex viewport classes on the html root and body content', () => {
    const canonicalHtml = `<!doctype html>
<html class="min-h-[calc(100vh-2rem)]" style="min-height: 100vh">
  <head><script src="https://cdn.tailwindcss.com"></script></head>
  <body><main class="min-h-[calc(100vh-4rem)]">Canvas</main></body>
</html>`;

    const canvasHtml = prepareHtmlForCanvas(canonicalHtml, {
      logicalViewport: { height: 800, width: 1200 },
    });

    expect(canvasHtml).toContain('<html class="min-h-[calc(800px-2rem)]" style="min-height: 800px/*artis-vh:100vh*/"');
    expect(canvasHtml).toContain('class="min-h-[calc(800px-4rem)]"');

    const exportedHtml = prepareHtmlForExport(canvasHtml);

    expect(exportedHtml).toContain('<html class="min-h-[calc(100vh-2rem)]" style="min-height: 100vh"');
    expect(exportedHtml).toContain('class="min-h-[calc(100vh-4rem)]"');
  });

  test('does not nest a streamed document whose body is not closed yet', () => {
    const partialHtml = `<!doctype html>
<html>
  <head>
    <title>Partial preview</title>
    <script>window.example = "<body>not the document body"</script>
  </head>
  <body class="preview-body">
    <main>Streamed content</main>`;

    const canvasHtml = prepareHtmlForCanvas(partialHtml, {
      logicalViewport: { height: 800, width: 1200 },
    });
    const structuralHtml = canvasHtml.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');

    expect(structuralHtml.match(/<!doctype\b/gi)).toHaveLength(1);
    expect(structuralHtml.match(/<html\b/gi)).toHaveLength(1);
    expect(structuralHtml.match(/<body\b/gi)).toHaveLength(1);
    expect(canvasHtml).toContain('<body class="preview-body">');
    expect(canvasHtml).toContain('<main>Streamed content</main>');
  });

  test('keeps an html fragment as canvas body content', () => {
    const canvasHtml = prepareHtmlForCanvas('<main>Fragment content</main>', {
      logicalViewport: { height: 800, width: 1200 },
    });

    expect(canvasHtml.match(/<!doctype\b/gi)).toHaveLength(1);
    expect(canvasHtml.match(/<html\b/gi)).toHaveLength(1);
    expect(canvasHtml.match(/<body\b/gi)).toHaveLength(1);
    expect(canvasHtml).toContain('<main>Fragment content</main>');
  });
});
