import { expect, it } from 'vitest';
import { mkdtemp, readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LocalWorkspaceProvider } from '@galacean/artis-workspace/node';
import { WorkspaceClient } from '@galacean/artis-workspace/client';
import { buildWork } from '../../workspace/src/node/build-work.js';
import { AgentDatabase } from '../src/storage/database.js';
import { ProjectStore } from '../src/storage/project-store.js';
import { ConversationStore } from '../src/storage/conversation-store.js';
import { WorkspaceCanvasStore } from '../src/storage/workspace-canvas-store.js';
import { WorkspaceProjectHost } from '../src/workspaces/project-host.js';
import { DocumentPreviews } from '../src/workspaces/document-preview.js';

it('restores, isolates, copies and checkpoints built projects while retaining conflicting drafts', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'artis-project-'));
  const db = new AgentDatabase(directory);

  await db.initialize();
  const canvas = new WorkspaceCanvasStore(db);
  const host = new WorkspaceProjectHost(db, canvas, directory);
  const project = new ProjectStore(db).create({ title: 'Demo', titleSource: 'user' }).id;
  const open = async () => {
    const id = new ConversationStore(db).create(project, { title: 'Page', titleSource: 'user' })!.id;
    const workspace = await host.open(project, id);
    const root = workspace.rootPath!;
    const client = new WorkspaceClient(host.connection(project, id).connection);
    const title = path.join(root, 'output/site/title.txt');
    const publish = async (workId: string, submission: string) => {
      await buildWork(root, workId, [process.execPath, 'build.cjs']);
      await host.accept(project, id, submission);
    };

    return { id, root, title, publish, client };
  };

  host.registerProvider('local', new LocalWorkspaceProvider(({ workspaceId }) => path.join(directory, 'ws', workspaceId)));
  try {
    const first = await open();
    const source = path.dirname(first.title);

    await mkdir(source, { recursive: true });
    await writeFile(first.title, 'First');
    await writeFile(path.join(source, 'package-lock.json'), '{}');
    await writeFile(path.join(source, 'build.cjs'), `const fs = require('fs'); fs.mkdirSync('dist'); fs.writeFileSync('dist/index.html','<h1>'+fs.readFileSync('title.txt')+'</h1>');`);
    await writeFile(path.join(first.root, 'works/site.tsx'), 'export default <Document id="site" sourceRoot="output/site" root="output/site/dist" src="output/site/dist/index.html" />;');
    await first.publish('site', 'first');
    const initial = await host.document(project, 'node-site');
    const request = { protocolVersion: 1 as const, baseURL: 'http://localhost:3001', entry: initial.entry, files: initial.files.map(file => ({ path: file.path, hash: file.sha256 })) };
    const snapshot = await host.documentSnapshot(project, 'node-site', request);
    const previews = new DocumentPreviews();
    const grant = previews.issue(snapshot, request);

    expect(initial.files.map(file => file.path)).toEqual(['output/site/dist/index.html']);
    expect(() => previews.resolve(grant.entryURL.split('/document-previews/')[1].split('/')[0], grant.snapshotId, 'output/site/title.txt')).toThrow();
    await expect(host.documentSources(project, 'node-site')).rejects.toMatchObject({ code: 'EDIT_UNSUPPORTED' });
    const checkpoint = await host.checkpoint(project, 'First');
    const second = await open();

    expect(await readFile(second.title, 'utf8')).toBe('First');
    expect(await readFile(path.join(path.dirname(second.title), 'package-lock.json'), 'utf8')).toBe('{}');
    await host.prepareRun(project, first.id, 'local-edit');
    await writeFile(first.title, 'Draft');
    await writeFile(second.title, 'Second');
    await second.publish('site', 'second');
    await buildWork(first.root, 'site', [process.execPath, 'build.cjs']);
    const draftPage = path.join(source, 'dist/index.html');
    const stamp = path.join(source, 'artis-build.json');
    const draftRecord = await readFile(stamp, 'utf8');

    await host.synchronize(project, first.id);
    expect(await readFile(first.title, 'utf8')).toBe('Draft');
    expect(await first.client.conflicts()).toEqual([{ path: 'output/site/title.txt' }]);
    expect(await readFile(draftPage, 'utf8')).toBe('<h1>Draft</h1>');
    expect(await readFile(stamp, 'utf8')).toBe(draftRecord);
    const review = await first.client.reviewConflict('output/site/title.txt');

    expect(review.upstream).toBe('Second');
    await first.client.mergeConflict(review.reviewId, 'Merged');
    await first.publish('site', 'after-merge');
    host.releaseRun(project, first.id, 'local-edit');
    expect(await first.client.conflicts()).toEqual([]);
    const merged = await host.document(project, 'node-site');

    expect((await host.objects.read(merged.files[0].sha256)).toString()).toBe('<h1>Merged</h1>');
    expect((await host.document(project, 'node-site')).contentHash).not.toBe(initial.contentHash);
    await host.closeWorkspaces(project);
    await host.restore(project, checkpoint.id);
    const recovered = await open();

    expect(await readFile(recovered.title, 'utf8')).toBe('First');
    expect((await host.document(project, 'node-site')).contentHash).toBe(initial.contentHash);
    await canvas.updateWorkspace(project, items => ({ items: [...items, { ...structuredClone(items[0]), id: 'copy' }], persist() {} }));
    const copyRoot = async () => ((await canvas.get(project))!.items.find(item => item.id === 'copy')?.extension?.artisWorkspace as { sourceRoot: string }).sourceRoot;

    await expect.poll(copyRoot).toMatch(/^output\/copy-/);
    await host.synchronize(project, recovered.id);
    const folder = await copyRoot();
    const title = path.join(recovered.root, folder, 'title.txt');

    expect(await readFile(title, 'utf8')).toBe('First');
    await writeFile(title, 'Copy');
    await recovered.publish(folder.split('/')[1], 'copy');
    expect((await host.document(project, 'copy')).files.map(item => item.path)).toEqual([folder + '/dist/index.html']);
    expect(await readFile(recovered.title, 'utf8')).toBe('First');
    expect((await host.document(project, 'node-site')).contentHash).toBe(initial.contentHash);
  } finally {
    await host.close();
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 30000);
