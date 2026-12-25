// @vitest-environment jsdom
import { it, expect, vi } from 'vitest';
import { DocumentRendererRegistry, mountDocument } from '@galacean/artis-app-client/renderer';
import { createSlidesWork, orderedNames } from '../src/slides/adapter.js';
import { slidesReader } from '../src/slides/index.js';

it('uses a registered view, switches to download when disabled and restores the same work', async () => {
  const registry = new DocumentRendererRegistry();
  const container = document.createElement('div');
  const file = (path: string) => ({ path, mediaType: 'image/svg+xml', size: 1, sha256: 'test' });
  const archive = vi.fn(async () => new Blob(['deck'], { type: 'application/zip' }));
  const stop = mountDocument(container, registry, {
    archive,
    document: { documentId: 'id', title: 'Budget', revision: 2, contentHash: 'hash', entry: 'pages/deck.json', mediaType: 'application/json', viewType: 'slides.deck', files: [file('pages/01.svg'), file('pages/02.svg')] },
    resources: { readText: async name => name.endsWith('.svg') ? '<svg>' + name + '</svg>' : '{"slides":[{"src":"01.svg"},{"src":"02.svg"}]}', readBytes: async () => new Uint8Array(), url: name => 'https://example.test/' + name },
  });
  const remove = registry.register(slidesReader);

  await expect.poll(() => container.querySelector('output')?.textContent).toBe('1 / 2');
  container.querySelectorAll('button')[1].click();
  await expect.poll(() => container.querySelector('img')?.src).toContain('02.svg');
  container.querySelector('section')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }));
  await expect.poll(() => container.querySelector('img')?.src).toContain('01.svg');
  remove();
  await expect.poll(() => container.querySelector('a')?.download).toBe('deck.json');
  const download = container.querySelector('a')!;

  expect(download.textContent).toContain('ZIP');
  download.click();
  expect(archive).toHaveBeenCalledOnce();
  registry.register(slidesReader);
  await expect.poll(() => container.querySelector('output')?.textContent).toBe('1 / 2');
  stop();
  expect(container.children.length).toBe(0);
});

it('orders numbered SVG exports and never generates executable JSX from filenames', () => {
  const files = createSlidesWork('report', 'Report', orderedNames(['10.svg', '2.svg', '1.svg']).map(name => ({ name, svg: '<svg/>' })));

  expect(files['works/report.tsx']).toContain('type="slides.deck"');
  expect(JSON.parse(files['output/report/deck.json'])).toEqual({ slides: [
    { src: 'svg_final/1.svg' }, { src: 'svg_final/2.svg' }, { src: 'svg_final/10.svg' },
  ] });
  expect(() => orderedNames(['../private.svg'])).toThrow();
  expect(() => orderedNames([])).toThrow();
});
