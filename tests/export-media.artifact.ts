import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { build } from 'vite';
import { expect, it } from 'vitest';
import type { ExportItemParams } from '../packages/export-media/src';
import { launchBrowser } from './acceptance/browser.mjs';

// Import the release entry alone. Loading Artis here would register the same plugins and hide missing imports.
async function standaloneBundle (extension: string) {
  const file = path.resolve('packages/export-media/dist/index.' + extension);
  const entry = path.resolve('export-consumer.mjs');
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [{
      name: 'export-consumer',
      resolveId: id => id === entry ? id : null,
      load: id => id === entry ? 'export { Exporter } from ' + JSON.stringify(file) : null,
    }],
    build: { write: false, lib: { entry, name: 'Media', formats: ['iife'] } },
  });
  const bundle = Array.isArray(result) ? result[0] : result;

  if (!('output' in bundle)) { throw new Error('Expected a browser bundle.'); }
  const chunk = bundle.output.find(file => file.type === 'chunk' && file.isEntry);

  if (chunk?.type !== 'chunk') { throw new Error('Missing browser entry.'); }

  return chunk.code;
}

it.each(['mjs', 'cjs'])('exports a visible rich text frame with the standalone %s plugin registry', async extension => {
  const code = await standaloneBundle(extension);
  const browser = await launchBrowser();

  try {
    const page = await browser.newPage();
    const errors: string[] = [];

    page.on('console', (message: { text(): string }) => {
      if (/Duplicate registration|plugin .* not found/i.test(message.text())) { errors.push(message.text()); }
    });
    await page.addScriptTag({ content: code });
    const download = page.waitForEvent('download', { timeout: 10000 });

    await page.evaluate(async () => {
      // The serialized scene uses the engine's wire values. Importing its runtime enums here would change the test.
      const scene = {
        type: 'ge', version: '3.9', playerVersion: { web: '2.10.0', native: '0.0.0' }, compositionId: 'main',
        plugins: ['ffd', 'model', 'spine', 'rich-text', 'video', 'audio'],
        compositions: [{
          id: 'main', name: 'Demo', duration: 1, startTime: 0, endBehavior: 5, previewSize: [160, 160],
          camera: { fov: 60, near: 0.1, far: 40, clipMode: 1, position: [0, 0, 8], rotation: [0, 0, 0] },
          components: [{ id: 'comp' }], children: [{ id: 'item' }],
        }],
        items: [{
          id: 'item', name: 'title', dataType: 'VFXItemData', type: 'richtext', visible: true,
          duration: 1, endBehavior: 5, delay: 0, components: [{ id: 'view' }],
          transform: {
            position: { x: 0, y: 0, z: 0 }, eulerHint: { x: 0, y: 0, z: 0 },
            scale: { x: 1, y: 1, z: 1 }, size: { x: 2, y: 2 }, anchor: { x: 0, y: 0 },
          },
        }],
        components: [
          { id: 'comp', dataType: 'CompositionComponent', timelineAsset: { id: 'time' }, item: { id: 'main' }, sceneBindings: [] },
          {
            id: 'view', item: { id: 'item' }, renderer: { renderMode: 2 }, dataType: 'RichTextComponent',
            options: {
              text: '<b>ABC</b>', fontFamily: 'sans-serif', fontSize: 56, textColor: [254, 74, 24, 1],
              lineHeight: 70, textAlign: 1, textVerticalAlign: 1, autoResize: 1, wrapEnabled: true, maxTextWidth: 220, maxTextHeight: 85,
            },
          },
        ],
        miscs: [{ id: 'time', dataType: 'TimelineAsset', tracks: [] }],
        textures: [], images: [], videos: [], bins: [], materials: [], shaders: [], geometries: [], animations: [],
      } as unknown as ExportItemParams['scene'];
      const { Exporter } = (window as unknown as { Media: typeof import('../packages/export-media/src') }).Media;
      const exporter = new Exporter({ mediaType: 'Images' });

      try {
        await exporter.onExport(['first', 'second'].map((name): ExportItemParams => ({
          scene, size: [160, 160], name, folderName: 'frames', fps: 2, backgroundColor: '#223344',
        })));
      } finally { exporter.dispose(); }
    });
    expect(errors).toEqual([]);
    const zip = unzipSync(await readFile(await (await download).path()));

    expect(Object.keys(zip)).toEqual(['first.zip', 'second.zip']);
    for (const bytes of Object.values(zip)) {
      const frames = Object.entries(unzipSync(bytes)).filter(([name]) => name.endsWith('.png'));

      expect(frames).toHaveLength(2);
      const visible = await page.evaluate(async (png: number[]) => {
        const image = await createImageBitmap(new Blob([new Uint8Array(png)], { type: 'image/png' }));
        const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;

        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, image.width, image.height);

        return data.some((value, i) => i % 4 === 0 && value > 180 && data[i + 1] < 120);
      }, Array.from(frames[0][1]));

      expect(visible).toBe(true);
    }
  } finally { await browser.close(); }
});
