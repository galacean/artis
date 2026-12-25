import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { zipSync } from 'fflate';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseResourceReference } from '@galacean/artis-app-protocol';
import type { SharedCanvasItem } from '@galacean/artis-app-protocol';
import { createOfficialServerPlugins } from '@galacean/artis-plugins/server';
import { loadProject } from '../../../scripts/app-example-package.mjs';
import builtin from '../src/examples/catalog.json' with { type: 'json' };
import { parseCatalog } from '../src/examples/format.js';
import { startAppServer } from '../src/server.js';
import { createTokenAccessPolicy } from '../src/http/token-access-policy.js';
import { validatePackage } from '../src/extension-packages.js';
import { AgentDatabase } from '../src/storage/database.js';
import { ProjectStore } from '../src/storage/project-store.js';
import { WorkspaceCanvasStore } from '../src/storage/workspace-canvas-store.js';
import { WorkspaceProjectHost } from '../src/workspaces/project-host.js';
import { ExampleLibrary } from '../src/examples/library.js';
import { ExampleImporter } from '../src/examples/importer.js';
import { ExampleSource, unpack } from '../src/examples/source.js';

// Exercise the released project files, serving test overrides from an isolated loopback origin.
const archives = Promise.all(builtin.examples.map(async entry => {
  const { bytes } = await loadProject({ url: entry.archive, size: entry.size, sha256: entry.sha256 });

  return [entry.id, Buffer.from(bytes)] as const;
})).then(entries => new Map(entries));
const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) { await cleanup(); }
});

async function distribution() {
  const files = new Map<string, Uint8Array>();
  const requests: string[] = [];
  const server = createServer((request, response) => {
    const key = 'http://' + request.headers.host + request.url;
    const bytes = files.get(key);

    requests.push(key);
    if (bytes) { response.end(bytes); } else { response.writeHead(404).end(); }
  });

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
  const port = (server.address() as { port: number }).port;
  const base = 'http://127.0.0.1:' + port;
  const url = base + '/custom/list.json';
  const catalog = structuredClone(builtin);
  const projects = await archives;

  for (const entry of catalog.examples) {
    entry.archive = base + '/bundles/' + entry.id + '.zip';
    entry.cover = base + '/covers/' + entry.id + '.webp';
    files.set(entry.archive, projects.get(entry.id)!);
  }
  files.set(url, Buffer.from(JSON.stringify(catalog)));

  return { files, requests, url, base };
}

async function fixture() {
  const cdn = await distribution();
  const directory = await mkdtemp(path.join(tmpdir(), 'artis-welcome-project-'));
  const database = new AgentDatabase(directory);

  await database.initialize();
  const projects = new ProjectStore(database);
  const canvases = new WorkspaceCanvasStore(database);
  const workspaces = new WorkspaceProjectHost(database, canvases, directory);
  const library = () => new ExampleLibrary(database, new ExampleImporter(projects, canvases, workspaces, new ExampleSource(directory, cdn.url)));

  cleanups.push(async () => { await workspaces.close(); database.close(); await rm(directory, { recursive: true, force: true }); });

  return { projects, canvases, workspaces, database, library, cdn };
}

async function initialize(library: ExampleLibrary, locale: string) {
  library.start(locale);
  await vi.waitFor(() => expect(library.start(locale)).toBe(false), { timeout: 5000, interval: 10 });
}

describe('welcome projects', () => {
  it('lists the bundled catalog without downloading it or any example ZIP', async () => {
    const source = new ExampleSource(tmpdir());
    const spy = vi.spyOn(globalThis, 'fetch');

    try {
      expect(await source.catalog()).toEqual(builtin.examples);
      expect(spy).not.toHaveBeenCalled();
    } finally { spy.mockRestore(); source.close(); }
  });

  it('uses the exact configured catalog URL and never implicitly falls back to official projects', async () => {
    const { cdn, library } = await fixture();
    const examples = library();

    cdn.files.set(cdn.url, Buffer.from(JSON.stringify({ schemaVersion: 1, examples: [] })));
    expect(await examples.list('en')).toEqual([]);
    expect(cdn.requests).toEqual([cdn.url]);
    cdn.files.clear();
    expect(await examples.list('en')).toEqual([]);
  });

  it('keeps unmarked examples manual and defaults missing labels to empty lists', () => {
    const entry = { ...builtin.examples[0], initial: undefined, tags: undefined, plugins: undefined };
    const bytes = Buffer.from(JSON.stringify({ schemaVersion: 1, examples: [entry] }));

    expect(parseCatalog(bytes)[0]).toMatchObject({ initial: false, tags: [], plugins: [] });
  });

  it('rejects unsafe paths and unrestricted distribution URLs', () => {
    for (const field of ['archive', 'cover']) {
      const entry = { ...builtin.examples[0], [field]: 'http://127.0.0.1/private' };

      expect(() => parseCatalog(Buffer.from(JSON.stringify({ schemaVersion: 1, examples: [entry] })))).toThrow();
    }
    expect(() => unpack(zipSync({ '../test.txt': new Uint8Array(1) }))).toThrow();
    expect(() => new ExampleSource('/tmp', 'http://untrusted.example/')).toThrow();
    expect(() => new ExampleSource('/tmp', 'https://example.com/?url=x')).toThrow();
  });

  it('freezes initial IDs, validates downloads, retries only missing examples and reuses verified archives offline', async () => {
    const { library, cdn, projects } = await fixture();
    const catalog = JSON.parse(Buffer.from(cdn.files.get(cdn.url)!).toString());
    const [first, second, third] = catalog.examples;
    const good = cdn.files.get(first.archive)!;

    third.initial = false;
    cdn.files.set(cdn.url, Buffer.from(JSON.stringify(catalog)));
    cdn.files.set(first.archive, new Uint8Array(good.length));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      await initialize(library(), 'zh-CN');
      expect(warn).toHaveBeenCalled();
    } finally { warn.mockRestore(); }
    expect(projects.list().map(item => item.title.slice(0, 2))).toEqual(['02']);
    expect(cdn.requests).not.toContain(third.archive);
    projects.delete(projects.list()[0].id);
    third.initial = true;
    cdn.files.set(cdn.url, Buffer.from(JSON.stringify(catalog)));
    cdn.files.set(first.archive, good);
    await initialize(library(), 'en');
    expect(projects.list().map(item => item.title)).toEqual(['01　欢迎使用 Artis · 周末骑行日']);
    expect(cdn.requests.filter(name => name === second.archive)).toHaveLength(1);
    expect(cdn.requests.filter(name => name === first.archive)).toHaveLength(2);
    cdn.files.clear();
    const offline = library();
    const copy = await offline.import(first.id, 'en');

    expect(copy.title).toContain('Weekend Ride');
    expect(projects.list()).toHaveLength(2);
    expect(cdn.requests.filter(name => name === first.archive)).toHaveLength(2);
  });

  it('survives an unavailable first catalog and recovers after a user creates a project', async () => {
    const { library, cdn, projects } = await fixture();
    const catalog = cdn.files.get(cdn.url)!;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    cdn.files.delete(cdn.url);
    try {
      const first = library();

      expect(first.start('zh-CN')).toBe(true);
      const mine = projects.create({ titleSource: 'user', title: 'My project' });

      await initialize(first, 'en');
      expect(projects.list().map(item => item.id)).toEqual([mine.id]);
      expect(warn).toHaveBeenCalled();
      cdn.files.set(cdn.url, catalog);
      await initialize(library(), 'en');
      expect(projects.list()).toHaveLength(4);
      expect(projects.list().map(project => project.title)).toContain('01　欢迎使用 Artis · 周末骑行日');
      expect(projects.get(mine.id)?.title).toBe('My project');
    } finally { warn.mockRestore(); }
  });

  it('does not start a download for an existing installation', async () => {
    const { library, projects, cdn } = await fixture();
    const user = projects.create({ titleSource: 'user', title: 'Mine' });

    expect(library().start('en')).toBe(false);
    projects.delete(user.id);
    expect(library().start('en')).toBe(false);
    expect(cdn.requests).toEqual([]);
  });

  it('shares the first import, checkpoints every canvas and respects deletion across library instances', async () => {
    const { projects, canvases, workspaces, library, database } = await fixture();
    const first = library();

    expect(first.start('zh-CN')).toBe(true);
    await initialize(first, 'en-US');
    const records = projects.list();

    expect(records.map(project => project.title).sort()).toEqual(['01　欢迎使用 Artis · 周末骑行日', '02　Artis 上手指南 · 海上放映会', '03　声音工作室 · 黑胶试听会']);
    for (const project of records) {
      const canvas = await canvases.get(project.id);

      expect(canvas?.exists).toBe(true);
      expect(JSON.stringify(canvas?.items)).not.toContain('{{');
      expect(canvas?.items.some(item => 'asset' in item)).toBe(false);
      expect(await workspaces.checkpoints(project.id)).toEqual([expect.objectContaining({ isCurrent: true })]);
    }
    expect(database.db.prepare('SELECT 1 FROM code_workspaces').get()).toBeUndefined();
    for (const project of records) { projects.delete(project.id); }
    await initialize(library(), 'zh-TW');
    expect(projects.list()).toHaveLength(0);
  });

  it('keeps independent boards and media, with editable artwork and valid child links', async () => {
    const { projects, canvases, library, workspaces } = await fixture();

    await initialize(library(), 'zh-CN');
    const [ride, guide, studio] = projects.list().sort((a, b) => a.title.localeCompare(b.title));

    for (const [project, boards, groups] of [
      [ride, ['ride-poster', 'race-bib', 'route-map', 'postcard'], ['kit', 'signup-group', 'briefing', 'media']],
      [guide, ['film-poster'], ['lesson']],
      [studio, ['cover', 'concert-ticket'], ['packaging', 'listening', 'tools']],
    ] as const) {
      const { items } = (await canvases.get(project.id))!;
      const nodes = new Map(items.map(item => [item.id, item as SharedCanvasItem]));

      for (const id of boards) {
        expect(nodes.get(id)).toMatchObject({ type: 'frame', property: { layoutMode: 'free' } });
        expect(items.some(item => item.type === 'richtext' && nodes.get(item.id)?.parentId === id)).toBe(true);
      }
      for (const node of nodes.values()) {
        if (typeof node.parentId === 'string') {
          expect(nodes.get(node.parentId)?.property.children).toContain(node.id);
        }
        if (node.type === 'frame' || node.type === 'group') {
          expect(node.property.children).toEqual([...nodes.values()].filter(child => child.parentId === node.id).map(child => child.id));
        }
      }
      const roots = [...nodes.values()].filter(node => !node.parentId);

      expect(roots.map(item => item.id)).toEqual(groups);
      expect(roots.every(item => item.type === 'group')).toBe(true);
      expect(nodes.size).toBe(items.length);
      expect(items.some(item => 'view' in item)).toBe(false);
    }
    expect(await workspaces.document(ride.id, 'night-film')).toMatchObject({ fileName: 'blue-hour.mp4', mediaType: 'video/mp4' });
    expect(await workspaces.document(studio.id, 'salt-air')).toMatchObject({ fileName: 'salt-air.mp3', mediaType: 'audio/mpeg' });
  });

  it('keeps a usable local file on hosts without the official views and pairs each extension with a sample', async () => {
    const { projects, library, workspaces } = await fixture();

    await initialize(library(), 'zh-CN');
    const [ride, , studio] = projects.list().sort((a, b) => a.title.localeCompare(b.title));

    expect(await workspaces.document(ride.id, 'node-signup')).toMatchObject({ mediaType: 'text/html' });
    expect(await workspaces.document(ride.id, 'node-tour')).toMatchObject({ mediaType: 'image/svg+xml' });
    for (const [id, sample, kind] of [['meeting-actions', 'meeting', 'skills'], ['line-counter', 'tracklist', 'renderers']] as const) {
      const document = await workspaces.document(studio.id, id);
      const input = await workspaces.document(studio.id, sample);
      const pkg = validatePackage(JSON.parse((await workspaces.objects.read(document.files[0].sha256)).toString()));

      expect(document.fileName).toBe(id + '.artis-plugin.json');
      expect(pkg.contributes[kind]).toHaveLength(1);
      expect(input.mediaType).toBe('text/plain');
      const text = (await workspaces.objects.read(input.files[0].sha256)).toString();

      expect(text).not.toContain('{{');
      expect(text.split('\n').filter(Boolean)).toHaveLength(3);
    }
  });

  it.each([
    ['zh-CN', '周末骑行日', '报名参加', '城市骑行'],
    ['zh-TW', '週末騎行日', '報名參加', '城市騎行'],
    ['en-US', 'Weekend Ride', 'Join the ride', 'City rides'],
    ['ja-JP', 'Weekend Ride', 'Join the ride', 'City rides'],
  ])('keeps the initial %s locale for the project, prototype and slides', async (locale, title, action, slideTitle) => {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-welcome-views-'));
    const secret = 'welcome-project-integration-secret';
    const headers = { authorization: 'Bearer ' + secret, 'accept-language': locale };
    const cdn = await distribution();
    const server = await startAppServer({
      examplesCatalogUrl: cdn.url,
      dataDirectory: directory, accessPolicy: createTokenAccessPolicy(secret, []), plugins: createOfficialServerPlugins(),
    });

    cleanups.push(async () => { await server.close(); await rm(directory, { recursive: true, force: true }); });
    const get = async (route: string) => {
      const response = await fetch(server.url + route, { headers });

      expect(response.status, route).toBe(200);

      return response.json();
    };

    expect(await get('/v1/projects')).toMatchObject({ examplesPending: true, projects: [] });
    await vi.waitFor(async () => expect((await get('/v1/projects')).examplesPending).toBeUndefined(), { timeout: 5000 });
    const { projects } = await get('/v1/projects');
    const ride = projects.find((item: { title: string }) => item.title.startsWith('01'));
    const base = '/v1/projects/' + ride.id;
    const { items } = await get(base + '/canvas') as { items: SharedCanvasItem[] };

    expect(ride.title).toContain(title);
    expect(ride.conversationCount).toBe(0);
    const otherLanguage = locale.startsWith('zh') ? 'en-US' : 'zh-CN';
    const refreshed = await fetch(server.url + '/v1/projects', { headers: { ...headers, 'accept-language': otherLanguage } });

    expect((await refreshed.json()).projects).toEqual(projects);
    const catalog = await get('/v1/examples');

    expect(catalog.examples[0]).toMatchObject({ title: ride.title, id: 'weekend-ride', initial: true });
    expect(catalog.examples[0].cover).toContain(cdn.base + '/covers/');
    const manual = await fetch(server.url + '/v1/examples/weekend-ride/import', { headers, method: 'POST' });

    expect(manual.status).toBe(201);
    expect((await manual.json()).project.id).not.toBe(ride.id);
    expect((await get('/v1/projects')).projects).toHaveLength(4);
    expect((await fetch(server.url + '/v1/examples/not-an-example/import', { headers, method: 'POST' })).status).toBe(404);
    expect(items.find(item => item.id === 'node-tour')).toMatchObject({
      parentId: 'briefing', extension: { artisWorkspace: { workId: 'tour', viewType: 'slides.deck' } },
    });
    const deck = await get(base + '/items/node-tour/document');

    expect(deck.entry).toBe('output/tour/deck.json');
    expect(deck.files.map((file: { path: string }) => file.path).sort()).toEqual([
      'output/tour/deck.json', 'output/tour/svg_final/001.svg', 'output/tour/svg_final/002.svg', 'output/tour/svg_final/003.svg',
    ]);
    const cover = deck.files.find((file: { path: string }) => file.path.endsWith('/001.svg'));
    const svg = await (await fetch(server.url + base + '/resources/' + cover.sha256, { headers })).text();

    expect(svg).toContain(slideTitle);
    expect(svg).not.toContain('{{');
    const view = await get(base + '/views/signup/revisions/1');
    const revisions = await get(base + '/ui/artifacts/signup/revisions');

    expect(view.type).toBe('ui-design.prototype');
    expect(revisions.revisions[0]).toMatchObject({ contentHash: view.contentHash, revision: 1 });
    expect(items.find(item => item.id === 'node-signup')).toMatchObject({
      parentId: 'signup-group', extension: { artisPublished: { id: 'signup', contentHash: view.contentHash } },
    });
    const html = await (await fetch(server.url + base + '/views/signup/revisions/1?file=index.html', { headers })).text();

    expect(html).toContain(action);
    expect(html).not.toContain('{{');
    expect(await get(base + '/code-checkpoints')).toEqual([expect.objectContaining({ isCurrent: true })]);
    expect((await get('/v1/plugins')).installed.map((plugin: { id: string }) => plugin.id)).not.toContain('user-line-counter');
  });

  it.each([
    ['zh-CN', 'zh', '海上放映会', '项目存档'],
    ['zh-HK', 'hant', '海上放映會', '專案存檔'],
    ['ja-JP', 'en', 'Sea Cinema', 'Project snapshots'],
  ])('pairs editable poster exercises with the matching screenshots for %s', async (locale, suffix, film, menu) => {
    const { projects, canvases, library, workspaces } = await fixture();

    await initialize(library(), locale);
    const project = projects.list().find(record => record.title.startsWith('02'))!;
    const { items } = (await canvases.get(project.id))!;
    const nodes = new Map(items.map(item => [item.id, item as SharedCanvasItem]));

    expect(nodes.get('sun')).toMatchObject({ type: 'shape', property: { shape: { type: 'ellipse' } } });
    expect(nodes.get('sun')?.isLocked).not.toBe(true);
    expect(nodes.get('film')?.property.text).toContain(film);
    expect(nodes.get('restore-body')?.property.text).toContain(menu);
    for (const id of ['backdrop', 'cinema']) {
      expect(nodes.get(id)).toMatchObject({ type: 'sprite', isLocked: true });
    }
    for (const id of ['welcome', 'intro', 'film', 'move-body', 'edit-body', 'chat-body', 'restore-body']) {
      const item = nodes.get(id)!;

      expect(item.type).toBe('richtext');
      expect(item.isLocked).not.toBe(true);
    }
    const read = unpack((await archives).get('sea-cinema')!);

    for (const step of ['move', 'edit', 'chat', 'restore']) {
      const shot = nodes.get(`shot-${step}`)!;
      const file = step === 'move' ? 'move.png' : `${step}-${suffix}.png`;
      const reference = parseResourceReference(shot.property.image)!;

      expect(shot).toMatchObject({ type: 'sprite', isLocked: true });
      expect(await workspaces.objects.read(reference.hash)).toEqual(read('assets/' + file));
    }
  });

  it('ignores unit-scale noise on open and restores a moved sticker with the rest of the board', async () => {
    const { projects, canvases, library, workspaces } = await fixture();

    await initialize(library(), 'zh-CN');
    const { id } = projects.list().find(project => project.title.startsWith('01'))!;
    const [initial] = await workspaces.checkpoints(id);
    const original = (await canvases.get(id))!.items.find(item => item.id === 'happy')!.property;
    const change = (target: string, patch: Record<string, unknown>) => canvases.updateWorkspace(id, items => ({
      items: items.map(item => item.id === target ? { ...item, property: { ...item.property, ...patch } } : item),
      persist() {},
    }));

    await change('poster', { scale: [1 - Number.EPSILON, 1 + Number.EPSILON] });
    expect(await workspaces.restore(id, initial.id)).toBe('unchanged');
    await change('poster', { scale: [1.00001, 1] });
    expect((await workspaces.checkpoints(id))[0].isCurrent).toBe(false);
    await change('poster', { scale: [1, 1] });
    await change('happy', { position: [125, 280] });
    expect(await workspaces.restore(id, initial.id)).toBe('restored');
    expect((await canvases.get(id))!.items.find(item => item.id === 'happy')?.property).toEqual(original);
  });

  it.each([
    ['ja-JP', 'Weekend Ride', 'Salt Air Sessions'],
    ['zh-HK', '週末騎行日', '海風採樣集'],
  ])('localizes editable text for %s while keeping self-contained media in the project', async (locale, title, heading) => {
    const { projects, canvases, library, workspaces } = await fixture();

    await initialize(library(), locale);
    const [ride, , studio] = projects.list().sort((a, b) => a.title.localeCompare(b.title));

    for (const [project, id, text] of [[ride, 'headline', title], [studio, 'album-name', heading]] as const) {
      const canvas = await canvases.get(project.id);

      expect(canvas?.items.find(node => node.id === id)).toMatchObject({ type: 'richtext', property: { text: `<b>${text}</b>` } });
    }
    for (const [project, itemId, fileName] of [[ride, 'pelican', 'coast-ride.html'], [studio, 'groove', 'groove.html']] as const) {
      const doc = await workspaces.document(project.id, itemId);
      const files = doc.files.map(({ path, sha256 }) => ({ path, hash: sha256 }));

      expect(doc).toMatchObject({ fileName, mediaType: 'text/html' });
      expect(files).toHaveLength(1);
      const snapshot = await workspaces.documentSnapshot(project.id, itemId, { entry: doc.entry, files, baseURL: 'https://example.test' });
      const html = (await workspaces.objects.read(snapshot.files[0].hash)).toString();

      expect(html).toContain('<script>');
      expect(html).not.toMatch(/(?:src|href)=["']https?:/i);
    }
    const model = await workspaces.document(studio.id, 'turntable');

    expect(model).toMatchObject({ fileName: 'turntable.glb', mediaType: 'model/gltf-binary' });
    const bytes = await workspaces.objects.read(model.files[0].sha256);
    const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());

    expect(gltf.animations).toHaveLength(2);
    expect(gltf.images).toEqual(expect.arrayContaining([expect.objectContaining({ bufferView: expect.any(Number) })]));
    expect(await workspaces.document(studio.id, 'sound-notes')).toMatchObject({ fileName: 'sound-notes.pdf', mediaType: 'application/pdf' });
  });
});
