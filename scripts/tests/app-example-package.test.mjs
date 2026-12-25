import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { zipSync } from 'fflate';
import { loadProject, pinProject, prepareProject } from '../app-example-package.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const ref = bytes => ({ url: 'https://example.org/poster.zip', sha256: hash(bytes), size: bytes.length });

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-catalog-'));

  t.after(() => rm(root, { recursive: true, force: true }));
  const edit = path.join(root, 'edit');
  const cache = path.join(root, 'cache');
  await mkdir(path.join(edit, 'assets'), { recursive: true });
  await writeFile(path.join(edit, 'assets/map.txt'), 'map');
  await writeFile(path.join(edit, 'cover.webp'), 'cover');
  await writeFile(path.join(edit, 'copy.json'), JSON.stringify({ project: { en: 'Demo' }, description: { en: 'Map' } }));
  const project = asset => writeFile(path.join(edit, 'project.json'), JSON.stringify({ items: [{ id: 'map', asset, property: {} }] }));
  await project('map.txt');
  const { bytes } = await prepareProject(edit);
  return { cache, edit, bytes, project };
}

test('pin extracts localized metadata and verifies both URLs against the edited project', async t => {
  const { bytes, edit } = await fixture(t);
  const archive = ref(bytes).url;
  const cover = 'https://example.org/cover.webp';
  const fetch = t.mock.method(globalThis, 'fetch', async url => new Response(url === archive ? bytes : 'cover'));
  const item = await pinProject(edit, archive, cover);

  assert.deepEqual(item, { title: { en: 'Demo' }, description: { en: 'Map' }, cover, archive, size: bytes.length, sha256: hash(bytes) });
  assert.equal(fetch.mock.callCount(), 2);
  fetch.mock.mockImplementation(async url => new Response(url === archive ? bytes : 'other'));
  await assert.rejects(pinProject(edit, archive, cover), /SHA-256/);
  await assert.rejects(pinProject(edit, archive, 'http://example.org/image'), /HTTPS/);
});

test('validates referenced files and requires the layout, copy and cover before publishing', async t => {
  const { project, edit, cache } = await fixture(t);
  await project('missing.txt');
  await assert.rejects(prepareProject(edit), /Missing asset/);
  const incomplete = zipSync({ 'cover.webp': new Uint8Array(1) });
  t.mock.method(globalThis, 'fetch', async () => new Response(incomplete));
  await assert.rejects(loadProject(ref(incomplete), cache), /Incomplete example package/);
});

test('damaged caches are repaired, unverified downloads and unsafe archives cannot be restored', async t => {
  const { cache, bytes } = await fixture(t);
  const bundle = ref(bytes);
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(bytes));
  await loadProject(bundle, cache);
  await writeFile(path.join(cache, bundle.sha256 + '.zip'), Buffer.alloc(bytes.length));
  await loadProject(bundle, cache);
  assert.equal(fetch.mock.callCount(), 2);
  await assert.rejects(loadProject({ ...bundle, sha256: '0'.repeat(64) }, cache), /SHA-256/);
  await assert.rejects(loadProject({ ...bundle, url: 'http://example.org/test.zip' }, cache), /HTTPS/);
  for (const name of ['../saved', 'other.json', 'assets/sub/file']) {
    const unsafe = zipSync({ 'cover.webp': new Uint8Array(1), [name]: new Uint8Array(1) });
    fetch.mock.mockImplementation(async () => new Response(unsafe));
    await assert.rejects(loadProject(ref(unsafe), cache), /Invalid example package/);
  }
});
