import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { packViewer } from '../src/node/pack-viewer.js';

const renderer = {
  id: 'read', name: 'Local Reader', mediaTypes: ['text/plain'], extensions: ['.txt'],
  sample: { name: 'test.txt', mediaType: 'text/plain', text: 'test' },
};
const metadata = {
  apiVersion: 1, id: 'example', name: 'Local Reader', version: '1.0.0', description: 'Offline test',
  contributes: { renderers: [renderer] },
};
let dir: string;
let entry: string;
let manifest: string;
let out: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'artis-viewer-'));
  entry = join(dir, 'viewer.js');
  manifest = join(dir, 'manifest.json');
  out = join(dir, 'dist', 'reader.artis-plugin.json');
  await writeFile(manifest, JSON.stringify(metadata));
});

afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

it('packages local modules into a runnable classic script without evaluating project configuration', async () => {
  await writeFile(join(dir, 'vite.config.js'), 'throw new Error("unexpected config load")');
  await writeFile(join(dir, 'format.js'), 'export const format = value => `Local: ${value}`;');
  await writeFile(entry, "import {format} from './format.js'; window.renderViewer = (root, file) => { root.textContent = format(file.name); };");
  const result = await packViewer(entry, manifest, out);
  const bytes = await readFile(out);
  const pkg = JSON.parse(bytes.toString()) as { contributes: { renderers: { script: string }[] } };
  const window = {} as { renderViewer(root: object, file: { name: string }): void };
  const root = { textContent: '' };

  expect(result).toEqual({ path: out, bytes: bytes.length });
  runInNewContext(pkg.contributes.renderers[0].script, { window });
  window.renderViewer(root, { name: 'demo.txt' });
  expect(root.textContent).toBe('Local: demo.txt');
});

it.each([
  'import { x } from "https://cdn.test/module.js"; window.renderViewer = () => x;',
  'import { x } from "node:fs"; window.renderViewer = () => x;',
  'import { x } from "fs"; window.renderViewer = () => x;',
  'import { x } from "missing-viewer-library"; window.renderViewer = () => x;',
  'window.renderViewer = () => import(moduleName);',
  'window.renderViewer = () => fetch("https://cdn.test/data");',
  'window.renderViewer = () => new Worker("./worker.js");',
  'window.other = () => {};',
])('rejects non-portable or incomplete code: %s', async source => {
  await writeFile(entry, source);
  await expect(packViewer(entry, manifest, out)).rejects.toThrow();
  await expect(readFile(out)).rejects.toMatchObject({ code: 'ENOENT' });
});

it('requires one script slot and checks the renderer sample against its declared formats', async () => {
  await writeFile(entry, 'window.renderViewer = () => {};');
  await writeFile(manifest, JSON.stringify({ ...metadata, contributes: { renderers: [renderer, renderer] } }));
  await expect(packViewer(entry, manifest, out)).rejects.toThrow('exactly one');
  await writeFile(manifest, JSON.stringify({ ...metadata, contributes: { renderers: [{ ...renderer, mediaTypes: ['application/json'] }] } }));
  await expect(packViewer(entry, manifest, out)).rejects.toThrow('matching renderer sample');
});
