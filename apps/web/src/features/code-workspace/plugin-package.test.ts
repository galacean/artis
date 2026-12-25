import { expect, it, vi, afterEach } from 'vitest';
import { parsePluginPackage, pluginPackageLimit } from '@galacean/artis-app-protocol';
import { assertBundledViewer } from '@galacean/artis-workspace';
import { readPluginPackage, UnbundledViewerError } from './plugin-package';

const metadata = { apiVersion: 1, id: 'example', name: 'Local reader', description: 'Test', version: '1.0.0' };
const pkg = (script: string) => ({ ...metadata, contributes: { renderers: [{ id: 'local', name: 'Test', mediaTypes: ['text/plain'], sample: { name: 'test.txt', mediaType: 'text/plain', text: 'test' }, script }] } });

afterEach(() => vi.unstubAllGlobals());

it('accepts a complete bundled script within the package limit', () => {
  const script = 'window.renderViewer = () => {};\n/*' + 'x'.repeat(600 * 1024) + '*/';

  expect(parsePluginPackage(pkg(script), assertBundledViewer).contributes.renderers[0].script).toBe(script);
});

it.each(['import("https://cdn.test/lib.js");', 'import("./missing.js");', 'fetch("https://cdn.test/data");'])('rejects unbundled dependencies during installation: %s', script => {
  expect(() => parsePluginPackage(pkg('window.renderViewer = () => {}; ' + script), assertBundledViewer)).toThrow(UnbundledViewerError);
});

it.each(['window.renderViewer = 12;', '/* window.renderViewer = () => {} */', 'window.renderViewer = {};'])('rejects a missing or non-callable entry %s', script => {
  expect(() => parsePluginPackage(pkg(script), assertBundledViewer)).toThrow('Assign a function');
});

it('rejects a renderer without a sample or with the wrong file format', () => {
  const input = pkg('window.renderViewer = () => {};');

  input.contributes.renderers[0].sample.mediaType = 'image/png';
  expect(() => parsePluginPackage(input, assertBundledViewer)).toThrow('matching renderer sample');
  expect(() => parsePluginPackage(JSON.parse(JSON.stringify(input, (key, value: unknown) => key === 'sample' ? undefined : value)), assertBundledViewer)).toThrow();
});

it('downloads a complete package once and validates its script without executing it', async () => {
  const fetch = vi.fn(async () => new Response(JSON.stringify(pkg('window.renderViewer = () => {};'))));

  vi.stubGlobal('fetch', fetch);
  expect((await readPluginPackage('https://distribution.test/reader.json')).id).toBe(metadata.id);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('enforces the whole UTF-8 package size, including multibyte source and metadata', () => {
  expect(() => parsePluginPackage(pkg('window.renderViewer = () => {}; //' + '字'.repeat(Math.ceil(pluginPackageLimit / 3))), assertBundledViewer)).toThrow();
  expect(() => parsePluginPackage({ ...metadata, contributes: {} }, assertBundledViewer)).toThrow();
});

it('stops streaming an oversized remote package without credentials', async () => {
  const cancel = vi.fn();
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => ({ ok: true, body: new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(pluginPackageLimit + 1)); }, cancel,
  }) }));

  vi.stubGlobal('fetch', fetch);
  await expect(readPluginPackage('https://viewer.test/reader.json')).rejects.toThrow('Plugin too large');
  expect(cancel).toHaveBeenCalled();
  expect(fetch.mock.calls[0][1]).toMatchObject({ credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
});
