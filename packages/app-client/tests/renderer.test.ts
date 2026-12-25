// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DocumentDependencyError,
  DocumentRendererRegistry,
  mountDocument,
  createDocumentResources,
} from '../src/renderer/index.js';
import type { DocumentContext, DocumentRendererPlugin } from '../src/renderer/index.js';
const document = { documentId: 'report', revision: 3, contentHash: 'a'.repeat(64), title: 'Report', mediaType: 'application/pdf', entry: 'report.pdf', files: [{ path: 'report.pdf', size: 3, sha256: 'b'.repeat(64) }] };
const context = (): DocumentContext => ({ document, signal: new AbortController().signal, resources: createDocumentResources(document, file => `https://files.invalid/${file}`) });
const plugin = (id: string, priority = 10, label = id): DocumentRendererPlugin => ({
  id, version: 'test', priority, label, target: 'document', source: 'third-party', mediaTypes: ['application/pdf'], capabilities: { read: true, edit: false }, load: vi.fn(async () => ({
    render: () => ({
      kind: 'dom' as const, mount: (container: HTMLElement) => {
        const element = container.ownerDocument.createElement('p');

        element.textContent = label;
        container.append(element);

        return () => element.remove();
      },
    }),
  })),
});
const cleanups: (() => void)[] = [];

afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); window.document.body.replaceChildren(); });
describe('portable document renderers', () => {
  it('uses the card override before its declared view, then file defaults only for ordinary files', () => {
    const registry = new DocumentRendererRegistry();
    const json = { mediaType: 'application/json', entry: 'output/deck.json' };
    const deck = { ...json, viewType: 'slides.deck' };
    const text = { ...plugin('text'), source: 'builtin' as const, mediaTypes: [json.mediaType] };
    const slides = { ...plugin('slides'), source: 'official' as const, mediaTypes: [], viewTypes: [deck.viewType] };
    const other = { ...plugin('custom'), mediaTypes: [json.mediaType], manualOnly: true, viewTypes: ['user-tasks.list'] };

    registry.register(text);
    registry.register(other);
    const release = registry.register(slides);

    registry.setDefaults(new Map([[json.mediaType, { rendererId: other.id }]]));
    expect(registry.select(json)).toBe(other);
    expect(registry.select(deck)).toBe(slides);
    expect(registry.select(deck, { rendererId: text.id })).toBe(text);
    expect(registry.select(deck, { mode: 'attachment' })).toBeUndefined();
    registry.setDefaults(new Map([[json.mediaType, { mode: 'attachment' }]]));
    expect(registry.select(json)).toBeUndefined();
    expect(registry.select(deck)).toBe(slides);
    expect(registry.select({ ...json, viewType: 'user-tasks.list' })).toBe(other);
    release();
    expect(registry.select(deck)).toBeUndefined();
  });

  it('keeps the trusted editor when a card uses an attachment or a different reader', () => {
    const registry = new DocumentRendererRegistry();
    const editor = { ...plugin('html'), source: 'builtin' as const, mediaTypes: ['text/html'], capabilities: { read: true, edit: true } };
    const file = { mediaType: 'text/html', entry: 'index.html' };

    registry.register(editor);
    registry.register({ ...plugin('other', 200), mediaTypes: ['text/html'], capabilities: { read: true, edit: true } });
    expect(registry.select(file)?.id).toBe('other');
    expect(registry.editor(file)).toBe(editor);
    registry.setDefaults(new Map([['text/html', { mode: 'attachment' }]]));
    expect(registry.select(file)).toBeUndefined();
    expect(registry.editor(file)).toBe(editor);
  });

  it('auto-selects an installed reader only for its declared type and falls back on removal', () => {
    const registry = new DocumentRendererRegistry();
    const custom = { ...plugin('reader'), viewTypes: ['user-test.read'], manualOnly: true };
    const typed = { ...document, viewType: 'user-test.read' };

    registry.register({ ...plugin('standard'), source: 'builtin' });
    const remove = registry.register(custom);

    expect(registry.select(document)?.id).toBe('standard');
    expect(registry.select(document, { rendererId: custom.id })).toBe(custom);
    expect(registry.select(typed)).toBe(custom);
    remove();
    expect(registry.select(typed)).toBeUndefined();
    registry.register(custom);
    expect(registry.select(typed)).toBe(custom);
  });

  it('replaces late dependency failures with a clear message and download, ignoring obsolete callbacks', async () => {
    const registry = new DocumentRendererRegistry();
    const callbacks: ((error: Error) => void)[] = [];
    const cleanup = vi.fn();
    const custom = plugin('custom');

    custom.load = async () => ({ render: context => {
      callbacks.push(context.reportError!);

      return { kind: 'dom', mount: container => {
 container.textContent = 'ready';

 return cleanup;
} };
    } });
    registry.register(custom);
    const container = window.document.createElement('div');
    const input = { ...context(), attachmentLabels: { downloadOriginal: 'Download', previewUnavailable: 'Unavailable', dependencyUnavailable: 'Include all resources in the package.' } };
    const stop = mountDocument(container, registry, input);

    cleanups.push(stop);
    await vi.waitFor(() => expect(container.textContent).toBe('ready'));
    callbacks[0](new DocumentDependencyError());
    await vi.waitFor(() => expect(container.querySelector('[role=alert]')?.textContent).toBe('Include all resources in the package.'));
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(container.querySelector('a')?.textContent).toBe('Download');
    stop();
    callbacks[0](new DocumentDependencyError());
    await Promise.resolve();
    expect(container.childElementCount).toBe(0);
  });
  it('keeps attachment file facts readable and the localized original download intact', async () => {
    const registry = new DocumentRendererRegistry();
    const container = window.document.createElement('div');
    const file = { ...document, title: '<img src=x onerror=alert(1)>', entry: 'output/models/pelican.gltf', mediaType: 'model/gltf+json', files: [{ path: 'output/models/pelican.gltf', size: 1536, sha256: 'b'.repeat(64) }] };
    const input = { ...context(), document: file, locale: 'en', attachmentLabels: { downloadOriginal: 'Download file', previewUnavailable: 'Preview unavailable.' }, resources: createDocumentResources(file, name => `https://files.invalid/${name}`) };
    const result = await registry.render(input);

    expect(result.view.kind).toBe('dom');
    if (result.view.kind !== 'dom') { return; }
    const remove = await result.view.mount(container);

    expect(container.querySelector('h3')?.textContent).toBe(file.title);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.document-attachment-name')?.textContent).toBe('pelican.gltf');
    expect(container.textContent).toContain('GLTF · 1.5 KiB');
    const download = container.querySelector('a')!;

    expect(download.textContent).toBe('Download file');
    expect(download.download).toBe('pelican.gltf');
    expect(new URL(download.href).searchParams.get('download')).toBe('1');
    expect(new URL(download.href).pathname).toBe('/output/models/pelican.gltf');
    remove?.();
    expect(container.childElementCount).toBe(0);
  });

  it('keeps a manually installed viewer opt-in even when it has the highest priority or is the only candidate', () => {
    const registry = new DocumentRendererRegistry();
    const extra = { ...plugin('outline', 900), manualOnly: true };

    registry.register(extra);
    expect(registry.candidates(document)).toEqual([extra]);
    expect(registry.select(document)).toBeUndefined();
    expect(registry.select(document, { rendererId: extra.id })).toBe(extra);
    const reader = { ...plugin('reader'), source: 'official' as const };

    registry.register(reader);
    expect(registry.select(document)).toBe(reader);
    registry.setDefaults(new Map([['application/pdf', { rendererId: extra.id }]]));
    expect(registry.select(document)).toBe(extra);
    expect(registry.select(document, { mode: 'auto' })).toBe(reader);
    expect(registry.select(document, { rendererId: 'not-installed' })).toBe(extra);
    registry.setDefaults(new Map([['application/pdf', { mode: 'attachment' }]]));
    expect(registry.select(document, { rendererId: extra.id })).toBe(extra);
    registry.unregister(extra.id);
    expect(registry.select(document, { rendererId: extra.id })).toBeUndefined();
  });
  it('recovers from a failed viewer startup without leaving a stale frame or changing the file', async () => {
    const registry = new DocumentRendererRegistry();
    const container = window.document.createElement('div');

    registry.register({ ...plugin('official'), source: 'official' });
    registry.register({
      ...plugin('external'), manualOnly: true,
      load: async () => ({
        render: () => ({ kind: 'dom', mount: async element => {
          element.append(window.document.createElement('iframe'));
          throw new Error('Viewer failed to start');
        } }),
      }),
    });
    cleanups.push(mountDocument(container, registry, context(), { rendererId: 'external' }));
    await vi.waitFor(() => expect(container.textContent).toBe('official'));
    expect(container.querySelector('iframe')).toBeNull();
    expect(document.revision).toBe(3);
  });
  it('selects installed plugins at viewing time, keeping content unchanged and lazy-loading only the selected implementation', async () => {
    const registry = new DocumentRendererRegistry();
    const low = plugin('low');
    const high = plugin('high', 100);
    const original = structuredClone(document);

    registry.register(low);
    const remove = registry.register(high);

    expect(registry.select(document)?.id).toBe('high');
    expect(high.load).not.toHaveBeenCalled();
    await registry.render(context());
    await registry.render(context());
    expect(high.load).toHaveBeenCalledTimes(1);
    expect(low.load).not.toHaveBeenCalled();
    expect(registry.select(document, { rendererId: 'low' })?.id).toBe('low');
    expect(registry.select({ ...document, presentation: { mode: 'attachment' } })).toBeUndefined();
    remove();
    expect(registry.select(document)?.id).toBe('low');
    expect(document).toEqual(original);
  });
  it('uses suffixes for generic files without overriding a known conflicting MIME', () => {
    const registry = new DocumentRendererRegistry();
    const pluginWithExtension = { ...plugin('docx', 20), mediaTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'], extensions: ['.docx'] };

    registry.register(plugin('pdf'));
    registry.register(pluginWithExtension);

    expect(registry.select({ ...document, mediaType: 'application/octet-stream', entry: 'report.DOCX' })?.id).toBe('docx');
    expect(registry.select({ ...document, mediaType: 'application/octet-stream', entry: 'unknown.bin' })).toBeUndefined();
    expect(registry.select({ ...document, entry: 'report.docx' })?.id).toBe('pdf');
  });
  it('updates only affected mounted views and respects an explicit local override', async () => {
    const registry = new DocumentRendererRegistry();
    const container = window.document.createElement('div');

    registry.register(plugin('primary', 100));
    registry.register(plugin('other'));
    cleanups.push(mountDocument(container, registry, context()));
    await vi.waitFor(() => expect(container.textContent).toBe('primary'));
    const mounted = container.firstChild;

    registry.setDefaults(new Map([['text/html', { mode: 'attachment' }]]));
    expect(container.firstChild).toBe(mounted);
    registry.setDefaults(new Map([['application/pdf', { rendererId: 'other' }]]));
    await vi.waitFor(() => expect(container.textContent).toBe('other'));
    registry.setDefaults(new Map([['application/pdf', { mode: 'attachment' }]]));
    await vi.waitFor(() => expect(container.querySelector('a')?.download).toBe('report.pdf'));
    expect(registry.select(document, { rendererId: 'primary' })?.id).toBe('primary');
    registry.setDefaults(new Map());
    await vi.waitFor(() => expect(container.textContent).toBe('primary'));
  });
  it('keeps an official reader available when a preferred plugin fails or is removed', async () => {
    const registry = new DocumentRendererRegistry();
    const broken = plugin('broken');

    broken.load = async () => { throw new Error('unavailable'); };
    registry.register({ ...plugin('pdf', 100), source: 'official' });
    const remove = registry.register(broken);

    registry.setDefaults(new Map([['application/pdf', { rendererId: 'broken' }]]));
    expect(registry.select(document)?.id).toBe('broken');
    expect((await registry.render(context())).rendererId).toBe('pdf');
    remove();
    expect(registry.select(document)?.id).toBe('pdf');
  });
  it('upgrades an already mounted attachment after registration, and falls back after unloading the plugin', async () => {
    const registry = new DocumentRendererRegistry();
    const container = window.document.createElement('div');

    window.document.body.append(container);
    const stop = mountDocument(container, registry, context());

    cleanups.push(stop);
    await vi.waitFor(() => expect(container.textContent).toContain('下载原文件'));
    const remove = registry.register(plugin('pdf', 10, 'PDF contents'));

    await vi.waitFor(() => expect(container.textContent).toBe('PDF contents'));
    remove();
    await vi.waitFor(() => expect(container.textContent).toContain('下载原文件'));
    expect(document.revision).toBe(3);
  });
  it('isolates hosts and falls back on a plugin load failure without rejecting the artifact', async () => {
    const first = new DocumentRendererRegistry();
    const second = new DocumentRendererRegistry();
    const broken = plugin('broken');

    broken.load = vi.fn(async () => { throw new Error('unavailable'); });
    first.register(broken);
    expect(second.select(document)).toBeUndefined();
    const result = await first.render(context());

    expect(result.error).toBeInstanceOf(Error);
    expect(result.view.kind).toBe('dom');
    const container = window.document.createElement('div');

    if (result.view.kind === 'dom') {
      await result.view.mount(container);
    }
    expect(container.textContent).toContain('原文件仍可下载');
    expect(container.querySelector('a')?.href).toContain('download=1');
  });
  it('does not mount a late result after disposal and cleans up active views on registry changes', async () => {
    const registry = new DocumentRendererRegistry();
    const container = window.document.createElement('div');
    let release: (() => void) | undefined;
    const mounted = vi.fn();

    registry.register({
      ...plugin('slow'), load: async () => {
        await new Promise<void>(resolve => { release = resolve; });

        return { render: () => ({ kind: 'dom', mount: mounted }) };
      },
    });
    const stop = mountDocument(container, registry, context());

    stop();
    release!();
    await Promise.resolve();
    await Promise.resolve();
    expect(mounted).not.toHaveBeenCalled();
  });
  it('blocks undeclared resources before invoking transport', async () => {
    const fetcher = vi.fn(async () => new Response('pdf'));
    const resources = createDocumentResources(document, file => `https://files.invalid/${file}`, fetcher);

    await expect(resources.readText('../secrets')).rejects.toThrow('not declared');
    expect(fetcher).not.toHaveBeenCalled();
    expect(await resources.readText('report.pdf')).toBe('pdf');
  });
});

it('never selects even an explicit script reader for a plugin package or an uploaded package alias', () => {
  const registry = new DocumentRendererRegistry();

  registry.register({ ...plugin('json'), mediaTypes: ['application/json'] });
  for (const file of [
    { entry: 'output/demo.artis-plugin.json' },
    { entry: 'references/hash.json', fileName: 'demo.ARTIS-PLUGIN.JSON' },
  ]) {
    expect(registry.select({ ...file, mediaType: 'application/json' }, { rendererId: 'json' })).toBeUndefined();
  }
});
