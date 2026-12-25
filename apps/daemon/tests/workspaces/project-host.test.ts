import { LocalWorkspaceProvider } from '@galacean/artis-workspace/node';
import type { WorkspaceProvider } from '@galacean/artis-workspace/node';
import { resolveWorkspaceDirectory } from '@galacean/artis-app-server/storage/project-directory';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { AgentDatabase } from '@galacean/artis-app-server/storage/database';
import { ProjectStore } from '@galacean/artis-app-server/storage/project-store';
import { ConversationStore } from '@galacean/artis-app-server/storage/conversation-store';
import { WorkspaceCanvasStore } from '@galacean/artis-app-server/storage/workspace-canvas-store';
import { WorkspaceProjectHost } from '@galacean/artis-app-server/workspaces/project-host';
import { queryCatalog } from '@galacean/artis-app-server/workspaces/project-catalog';
import { WorkspaceClient } from '@galacean/artis-workspace/client';
import { RunService } from '@galacean/artis-app-server/runs/run-service';
import { InMemoryRunStore } from '@galacean/artis-app-server/runs/run-store';
import { RuntimeRegistry } from '@galacean/artis-app-server/runtimes/registry';
import { loadBuiltInSkills } from '@galacean/artis-app-server/skills/built-in-skills';
const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) {
    await cleanup();
  }
});
async function fixture(idleMs?: number) {
  const directory = await mkdtemp(path.join(tmpdir(), 'artis-project-host-'));
  const database = new AgentDatabase(directory);

  await database.initialize();
  const project = new ProjectStore(database).create({ titleSource: 'user', title: '工作区测试' });
  const conversations = new ConversationStore(database);
  const a = conversations.create(project.id, { titleSource: 'default', title: '' })!;
  const b = conversations.create(project.id, { titleSource: 'default', title: '' })!;
  const canvas = new WorkspaceCanvasStore(database);
  const host = new WorkspaceProjectHost(database, canvas, directory, 'local', idleMs);

  const provider = new LocalWorkspaceProvider(identity => resolveWorkspaceDirectory(identity, directory));

  host.registerProvider('local', provider);

  cleanups.push(async () => { await host.close(); database.close(); await rm(directory, { recursive: true, force: true }); });

  return { directory, database, project, a, b, canvas, host, provider };
}
async function declare(root: string, id: string, text: string) {
  await writeFile(path.join(root, `output/${id}.txt`), text);
  await writeFile(path.join(root, `works/${id}.tsx`), `export default <Document id="${id}" src="output/${id}.txt"/>;`);
}
const linked = (item: { extension?: unknown }) => (item.extension as { artisWorkspace?: { workId: string } })?.artisWorkspace?.workId;

describe('per-work project host', () => {
  it('prepares an unfamiliar runtime using its declared instruction file format', async () => {
    const { host, project, a, canvas } = await fixture();
    const saved = await canvas.commit(project.id, { mutationId: 'instruction-format-seed', expectedVersion: 0, expectedHash: null, items: [] });
    const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([{
      descriptor: { id: 'custom-agent', displayName: 'Custom Agent', protocolVersion: 1, capabilities: [] },
      preparation: { workspace: { provider: 'local', instructionFormat: 'CLAUDE.md' } },
      detect: async () => ({ runtimeId: 'custom-agent', available: true }),
      start: async (_input, sink, context) => {
        expect(await readFile(path.join(context.projectCwd, 'CLAUDE.md'), 'utf8')).toBe('@AGENTS.md\n');
        expect(await readFile(path.join(context.projectCwd, 'AGENTS.md'), 'utf8')).toContain('# Artis workspace');
        expect(context.workspaceInstructionsHash).toMatch(/^[a-f0-9]{64}$/);
        await sink.end('completed');

        return {};
      },
      cancel: async () => {},
    }]), { codeWorkspaces: host, canvasStore: canvas, builtInSkills: await loadBuiltInSkills() });

    try {
      await service.initialize();
      const { run } = await service.createRun({
        protocolVersion: 1, projectId: project.id, conversationId: a.id, clientRequestId: 'instruction-format',
        runtimeId: 'custom-agent', agentId: 'agent', task: { kind: 'agent' }, message: 'Hello',
        canvasVersion: saved.version, canvasContentHash: saved.contentHash, canvasRevision: 0,
        canvasSnapshot: {
          protocolVersion: 1, canvasRevision: 0, snapshotId: 'initial', capturedAt: new Date().toISOString(),
          document: { elements: [] }, selection: { selectedIds: [] }, viewport: { x: 0, y: 0, zoom: 1 },
          capabilities: { commands: [], maxCommands: 0, readOnly: false },
        },
      });

      expect(run.status).toBe('completed');
    } finally { await service.close(); }
  });

  it('stops idle listeners, protects active requests and wakes once without losing drafts', async () => {
    const { host, project, a, provider } = await fixture(100);
    const open = vi.spyOn(provider, 'open');
    const workspace = await host.prepareRun(project.id, a.id, 'writing');
    const before = host.connection(project.id, a.id);
    const draft = path.join(workspace.rootPath!, 'scratch/draft.txt');

    await writeFile(draft, 'unfinished');
    await new Promise(resolve => setTimeout(resolve, 220));
    expect(host.connection(project.id, a.id).instanceId).toBe(before.instanceId);
    host.releaseRun(project.id, a.id, 'writing');
    await expect.poll(() => new WorkspaceClient(before.connection).state().then(() => true, () => false)).toBe(false);
    expect(await host.state(project.id, a.id)).toMatchObject({ runtime: undefined });
    open.mockClear();
    const releases = await Promise.all([host.acquireRuntime(project.id, a.id), host.acquireRuntime(project.id, a.id)]);

    expect(open).toHaveBeenCalledTimes(1);
    expect(await readFile(draft, 'utf8')).toBe('unfinished');
    releases[0]();
    await new Promise(resolve => setTimeout(resolve, 220));
    const after = host.connection(project.id, a.id);

    expect(after.instanceId).not.toBe(before.instanceId);
    releases[1]();
    await expect.poll(() => host.state(project.id, a.id)).toMatchObject({ runtime: undefined });
  });

  it('finds a saved file work even after its card was removed', async () => {
    const { host, project, a, canvas } = await fixture();
    const workspace = await host.open(project.id, a.id);

    await declare(workspace.rootPath!, 'website', 'Coffee');
    await host.accept(project.id, a.id, 'published');
    await writeFile(path.join(workspace.rootPath!, 'scratch/unpublished.txt'), 'private');
    await canvas.updateWorkspace(project.id, () => ({ items: [], persist() {} }));
    const catalog = await host.projectCatalog(project.id);

    expect(queryCatalog(catalog, 'work_list', { query: 'website' })).toMatchObject({ items: [{ workId: 'website', visibleOnCanvas: false }] });
    expect(queryCatalog(catalog, 'work_inspect', { workId: 'website' })).toMatchObject({
      entry: 'output/website.txt', files: { total: 2 }, itemIds: { total: 0 },
    });
    expect(JSON.stringify(catalog)).not.toContain('unpublished');
  });

  it('summarizes only changed works with saved receipts when another work fails validation', async () => {
    const { host, project, a } = await fixture();
    const workspace = await host.open(project.id, a.id);

    await declare(workspace.rootPath!, 'existing', 'Unchanged');
    await host.accept(project.id, a.id, 'seed-result-summary');
    await host.prepareRun(project.id, a.id, 'run-results');
    await declare(workspace.rootPath!, 'budget', 'Saved budget');
    await writeFile(path.join(workspace.rootPath!, 'works/page.tsx'), 'export default <Document id="page" title="Activity page" src="output/missing.html"/>;');
    await expect(host.accept(project.id, a.id, 'run-results-save')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    const results = await host.finishRunResults(project.id, a.id, 'run-results');

    expect(results?.confirmed).toBe(true);
    expect(results?.items.map(item => item.workId)).toEqual(['budget', 'page']);
    expect(results?.items.find(item => item.workId === 'budget')).toMatchObject({ status: 'saved', itemIds: ['node-budget'] });
    expect(results?.items.find(item => item.workId === 'page')).toMatchObject({ status: 'invalid', hasSavedVersion: false });
    host.releaseRun(project.id, a.id, 'run-results');
    await host.prepareRun(project.id, a.id, 'run-no-change');
    expect(await host.finishRunResults(project.id, a.id, 'run-no-change')).toEqual({ items: [], confirmed: true });
    host.releaseRun(project.id, a.id, 'run-no-change');
  });

  it('retains an earlier saved version when the current task changes its declaration to invalid content', async () => {
    const { host, project, a, canvas } = await fixture();
    const workspace = await host.open(project.id, a.id);

    await declare(workspace.rootPath!, 'page', 'Original');
    await host.accept(project.id, a.id, 'seed-previous-version');
    await host.prepareRun(project.id, a.id, 'run-invalid-edit');
    await writeFile(path.join(workspace.rootPath!, 'works/page.tsx'), 'export default <Document id="page" src="output/not-found.html"/>;');
    await expect(host.accept(project.id, a.id, 'invalid-result-save')).rejects.toBeDefined();
    const results = await host.finishRunResults(project.id, a.id, 'run-invalid-edit');

    expect(results?.items).toMatchObject([{ workId: 'page', status: 'invalid', hasSavedVersion: true, itemIds: [] }]);
    expect((await canvas.get(project.id))?.items).toHaveLength(1);
    host.releaseRun(project.id, a.id, 'run-invalid-edit');
  });

  it('collects stop results without triggering another check or save and rejects saves after closing', async () => {
    const { host, project, a } = await fixture();

    await host.prepareRun(project.id, a.id, 'run-stop-results');
    const check = vi.spyOn(WorkspaceClient.prototype, 'check');
    const results = await host.finishRunResults(project.id, a.id, 'run-stop-results');

    expect(results).toEqual({ items: [], confirmed: true });
    expect(check).not.toHaveBeenCalled();
    check.mockRestore();
    await expect(host.accept(project.id, a.id, 'after-stop')).rejects.toMatchObject({ code: 'RUN_CLOSED' });
    host.releaseRun(project.id, a.id, 'run-stop-results');
  });

  it('waits for a running watcher before reporting the final receipt without triggering a new check', async () => {
    const { host, project, a } = await fixture();
    const workspace = await host.prepareRun(project.id, a.id, 'run-watch');

    await declare(workspace.rootPath!, 'note', 'Saved before rescan');
    await host.accept(project.id, a.id, 'watch-save');
    const snapshot = await new WorkspaceClient(host.connection(project.id, a.id).connection).state();
    const read = vi.spyOn(WorkspaceClient.prototype, 'state')
      .mockResolvedValueOnce({ ...snapshot, status: 'checking' })
      .mockResolvedValueOnce({ ...snapshot, status: 'ready' });
    const check = vi.spyOn(WorkspaceClient.prototype, 'check');

    try {
      expect(await host.finishRunResults(project.id, a.id, 'run-watch')).toMatchObject({
        confirmed: true, items: [{ workId: 'note', status: 'saved' }],
      });
      expect(read).toHaveBeenCalledTimes(2);
      expect(check).not.toHaveBeenCalled();
    } finally {
      read.mockRestore();
      check.mockRestore();
      host.releaseRun(project.id, a.id, 'run-watch');
    }
  });

  it('keeps confirmed auto-save receipts when the workspace becomes unavailable during stop', async () => {
    const { host, project, a, canvas } = await fixture();
    const workspace = await host.prepareRun(project.id, a.id, 'run-unavailable');

    await declare(workspace.rootPath!, 'budget', 'Auto-saved');
    await expect.poll(async () => (await canvas.get(project.id))?.items.map(linked), { timeout: 10000 }).toEqual(['budget']);
    const state = vi.spyOn(WorkspaceClient.prototype, 'state').mockRejectedValueOnce(new Error('Disconnected'));

    try {
      expect(await host.finishRunResults(project.id, a.id, 'run-unavailable')).toMatchObject({ confirmed: false, items: [{ workId: 'budget', status: 'saved' }] });
    } finally { state.mockRestore(); host.releaseRun(project.id, a.id, 'run-unavailable'); }
  });
  it('indexes unused inputs across pulls and restarts, fetching only explicit inputs and required dependencies', async () => {
    const { host, project, a, b } = await fixture();
    const unused = await host.importResource(project.id, Buffer.alloc(1024 * 256, 1), 'video/mp4', 'campaign.mp4', 'uploads');
    const note = await host.importResource(project.id, Buffer.from('brief'), 'text/plain', 'brief.txt', 'uploads');
    const stream = vi.spyOn(host.objects, 'stream');
    const first = await host.prepareRun(project.id, a.id, 'first');
    const client = new WorkspaceClient(host.connection(project.id, a.id).connection);
    const name = host.inputPath(project.id, note.path);

    expect(stream).not.toHaveBeenCalled();
    expect(await client.authoringContext('inputs')).toMatchObject({ inputs: expect.arrayContaining([
      expect.objectContaining({ names: ['campaign.mp4'], availableLocally: false }),
    ]) });
    expect(await client.authoringContext('works')).toEqual({ works: [] });
    await host.deliverInput(project.id, a.id, 'first', note.path);
    await host.deliverInput(project.id, a.id, 'first', note.path);
    expect(stream).toHaveBeenCalledTimes(1);
    expect(await readFile(path.join(first.rootPath!, name), 'utf8')).toBe('brief');
    await writeFile(path.join(first.rootPath!, 'works/note.tsx'), `export default <Document id="note" src="${name}"/>;`);
    await host.accept(project.id, a.id, 'note');
    host.releaseRun(project.id, a.id, 'first');
    const extra = await host.importResource(project.id, Buffer.from('other'), 'text/plain', 'another.txt', 'uploads');

    await host.synchronize(project.id, a.id);
    await host.closeWorkspaces(project.id, a.id);
    const next = await host.prepareRun(project.id, b.id, 'second');

    expect(await readFile(path.join(next.rootPath!, name), 'utf8')).toBe('brief');
    for (const resource of [unused, extra]) {
      const file = host.inputPath(project.id, resource.path);

      for (const workspace of [first, next]) {
        await expect(readFile(path.join(workspace.rootPath!, file))).rejects.toMatchObject({ code: 'ENOENT' });
      }
      expect(stream.mock.calls.some(([hash]) => resource.path.includes(hash))).toBe(false);
    }
    await expect(host.deliverInput(project.id, b.id, 'second', extra.path, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
    host.releaseRun(project.id, b.id, 'second');
  });

  it('only resolves registered project resource identities for workspace inputs', async () => {
    const { host, project } = await fixture();

    for (const path of ['assets/uploads/a.png', 'references/a.png', '../out.png', '/tmp/a.png']) {
      expect(() => host.inputPath(project.id, path)).toThrow(expect.objectContaining({ code: 'RESOURCE_INVALID' }));
    }
    expect(() => host.inputPath(project.id, 'artis-resource:' + '0'.repeat(64))).toThrow(expect.objectContaining({ code: 'INPUT_MISSING' }));
  });

  it('restores accepted sources and inputs in a replacement sandbox and clears only the old execution block', async () => {
    const { host, database, directory, project, a, canvas } = await fixture();
    let sandboxId = 'sandbox-old';
    const locals = new Map<string, LocalWorkspaceProvider>();
    const local = () => {
      let provider = locals.get(sandboxId);

      if (!provider) {
        const selected = sandboxId;

        provider = new LocalWorkspaceProvider(identity => path.join(directory, selected, identity.workspaceId));
        locals.set(selected, provider);
      }

      return provider;
    };
    const provider: WorkspaceProvider = {
      open: async identity => ({ ...await local().open(identity), externalId: sandboxId }),
      ensureRuntime: workspace => local().ensureRuntime(workspace),
      inspect: runtime => locals.get(runtime.workspace.externalId!)!.inspect(runtime),
      stopRuntime: runtime => locals.get(runtime.workspace.externalId!)!.stopRuntime(runtime),
      close: async () => { await Promise.all([...locals.values()].map(provider => provider.close())); },
    };

    host.registerProvider('local', provider);
    const workspace = await host.open(project.id, a.id);
    const input = await host.importResource(project.id, Buffer.from('logo input'), 'text/plain', 'logo.txt', 'uploads');

    await declare(workspace.rootPath!, 'page', 'accepted content');
    await host.accept(project.id, a.id, 'before-replacement');
    await writeFile(path.join(workspace.rootPath!, 'output/unaccepted.txt'), 'draft-only');
    host.blockRun(project.id, a.id, 'old cancellation unconfirmed');
    await local().close();
    await rm(workspace.rootPath!, { recursive: true, force: true });
    sandboxId = 'sandbox-new';
    const next = await host.prepareRun(project.id, a.id, 'run-new');

    expect(await readFile(path.join(next.rootPath!, 'output/page.txt'), 'utf8')).toBe('accepted content');
    const logo = host.inputPath(project.id, input.path);

    await expect(readFile(path.join(next.rootPath!, logo))).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await host.deliverInput(project.id, a.id, 'run-new', input.path)).toBe(logo);
    expect(await readFile(path.join(next.rootPath!, logo), 'utf8')).toBe('logo input');
    await expect(readFile(path.join(next.rootPath!, 'output/unaccepted.txt'))).rejects.toMatchObject({ code: 'ENOENT' });
    expect(database.db.prepare('SELECT 1 FROM code_workspace_blocks WHERE workspace_id=?').get(next.id)).toBeUndefined();
    expect((await canvas.get(project.id))?.items).toHaveLength(1);
    host.releaseRun(project.id, a.id, 'run-new');
    await host.prepareRun(project.id, a.id, 'run-lost');
    await host.close();
    await rm(next.rootPath!, { recursive: true, force: true });
    sandboxId = 'sandbox-third';
    const recovered = new WorkspaceProjectHost(database, canvas, directory);

    recovered.registerProvider('local', provider);
    try {
      await expect(recovered.resumeRun(project.id, a.id, 'run-lost')).rejects.toMatchObject({ code: 'SANDBOX_REPLACED' });
      recovered.releaseRun(project.id, a.id, 'run-lost');
      const fresh = await recovered.prepareRun(project.id, a.id, 'run-after-loss');

      expect(fresh.recreated).toBe(true);
      expect(await readFile(path.join(fresh.rootPath!, 'output/page.txt'), 'utf8')).toBe('accepted content');
      recovered.releaseRun(project.id, a.id, 'run-after-loss');
    } finally { await recovered.close(); }
  });

  it('rehydrates accepted sources after the same workspace directory is recreated', async () => {
    const { host, database, canvas, directory, project, a } = await fixture();
    const original = await host.open(project.id, a.id);
    const input = await host.importResource(project.id, Buffer.from('retained input'), 'text/plain', 'input.txt', 'uploads');

    await declare(original.rootPath!, 'note', 'retained after sandbox expiry');
    await host.accept(project.id, a.id, 'seed-before-recreation');
    await host.close();
    await rm(original.rootPath!, { recursive: true, force: true });
    const resumed = new WorkspaceProjectHost(database, canvas, directory);

    resumed.registerProvider('local', new LocalWorkspaceProvider(identity => resolveWorkspaceDirectory(identity, directory)));
    try {
      const workspace = await resumed.open(project.id, a.id);

      expect(await readFile(path.join(workspace.rootPath!, 'output/note.txt'), 'utf8')).toBe('retained after sandbox expiry');
      expect(await readFile(path.join(workspace.rootPath!, 'works/note.tsx'), 'utf8')).toContain('id="note"');
      await expect(readFile(path.join(workspace.rootPath!, resumed.inputPath(project.id, input.path)))).rejects.toMatchObject({ code: 'ENOENT' });
      const client = new WorkspaceClient(resumed.connection(project.id, a.id).connection);

      expect(await client.authoringContext('inputs')).toMatchObject({
        inputs: [{ reference: input.path, availableLocally: false }],
      });
      const checked = await client.check();

      expect(checked.works[0].generation?.operation).toBe('upsert');
      expect(await resumed.state(project.id, a.id)).toMatchObject({ conflicts: [] });
      expect((await canvas.get(project.id))?.items).toHaveLength(1);
    } finally { await resumed.close(); }
  });
  it('uses project-owned workspace paths and releases only cancelled generated inputs', async () => {
    const { host, project, a, directory } = await fixture();
    const workspace = await host.open(project.id, a.id);

    expect(workspace.rootPath).toBe(path.join(directory, 'projects', project.id, 'workspaces', workspace.id));
    const generated = await host.importResource(project.id, Buffer.from('generated'), 'text/plain', 'result.txt', 'generated', 'task-only');
    const generatedPath = host.inputPath(project.id, generated.path);

    await host.prepareRun(project.id, a.id, 'generate');
    await host.deliverInput(project.id, a.id, 'generate', generated.path);
    host.releaseRun(project.id, a.id, 'generate');
    await expect(readFile(path.join(workspace.rootPath!, generatedPath), 'utf8')).resolves.toBe('generated');
    await host.releaseResource(project.id, generated.path, 'task-only');
    await expect(readFile(path.join(workspace.rootPath!, generatedPath))).rejects.toMatchObject({ code: 'ENOENT' });
    const uploaded = await host.importResource(project.id, Buffer.from('shared'), 'text/plain', 'shared.txt', 'uploads');

    await host.importResource(project.id, Buffer.from('shared'), 'text/plain', 'shared.txt', 'generated', 'task-shared');
    await host.prepareRun(project.id, a.id, 'reuse');
    await host.deliverInput(project.id, a.id, 'reuse', uploaded.path);
    host.releaseRun(project.id, a.id, 'reuse');
    await host.releaseResource(project.id, uploaded.path, 'task-shared');
    await expect(readFile(path.join(workspace.rootPath!, host.inputPath(project.id, uploaded.path)), 'utf8')).resolves.toBe('shared');
  });
  it('delivers only the requested input during a run, verifies bytes and preserves edits', async () => {
    const { host, project, a } = await fixture();
    const active = await host.prepareRun(project.id, a.id, 'run-active');
    const exported = await host.importResource(project.id, Buffer.from('print'), 'image/png', 'print.png', 'exports');
    const second = await host.importResource(project.id, Buffer.from('other'), 'image/png', 'other.png', 'generated');
    const name = host.inputPath(project.id, exported.path);
    const file = path.join(active.rootPath!, name);

    await expect(host.deliverInput(project.id, a.id, 'run-other', exported.path)).resolves.toBeUndefined();
    await expect(host.deliverInput(project.id, a.id, 'run-active', exported.path)).resolves.toBe(name);
    expect(await readFile(file, 'utf8')).toBe('print');
    await expect(readFile(path.join(active.rootPath!, host.inputPath(project.id, second.path)))).rejects.toMatchObject({ code: 'ENOENT' });
    await writeFile(file, 'my draft');
    await expect(host.deliverInput(project.id, a.id, 'run-active', exported.path)).rejects.toMatchObject({ code: 'FILE_CONFLICT' });
    expect(await readFile(file, 'utf8')).toBe('my draft');
    host.releaseRun(project.id, a.id, 'run-active');
  });

  it('expands a single UI revision and its resources into the requesting workspace only', async () => {
    const { host, project, a, b } = await fixture();
    const asset = await host.importResource(project.id, Buffer.from('logo'), 'image/png', 'logo.png', 'uploads');
    const first = await host.prepareRun(project.id, a.id, 'run-ui');
    const other = await host.open(project.id, b.id);
    const files = new Map([
      ['index.html', Buffer.from('<img src="' + asset.path + '">')],
      ['styles/tokens.css', Buffer.from('body { background: url(' + asset.path + ') }')],
      ['design-system/DESIGN.md', Buffer.from('# Nordic')],
    ]);
    const stage = () => host.stagePluginVersion(project.id, a.id, 'run-ui', 'page', 2, 'index.html', files);
    const root = path.join(first.rootPath!, 'references/ui/page/r2');

    expect(await stage()).toBe('references/ui/page/r2/index.html');
    expect(await stage()).toBe('references/ui/page/r2/index.html');
    const resource = 'resources/' + asset.path.split(':')[1];

    expect(await readFile(path.join(root, 'index.html'), 'utf8')).toContain(resource);
    expect(await readFile(path.join(root, 'styles/tokens.css'), 'utf8')).toContain('../' + resource);
    expect(await readFile(path.join(root, resource), 'utf8')).toEqual('logo');
    expect(files.get('index.html')!.toString()).toContain(asset.path);
    await expect(readFile(path.join(other.rootPath!, 'references/ui/page/r2/index.html'))).rejects.toMatchObject({ code: 'ENOENT' });
    await writeFile(path.join(root, 'index.html'), 'draft');
    await expect(stage()).rejects.toMatchObject({ code: 'FILE_CONFLICT' });
    await expect(host.stagePluginVersion(project.id, a.id, 'run-ui', 'page', 2, '../x', new Map([['../x', Buffer.from('bad')]]))).rejects.toThrow();
    const preview = await host.stagePreview(project.id, a.id, 'run-ui', Buffer.from('preview'));

    expect(await readFile(path.join(first.rootPath!, preview!), 'utf8')).toBe('preview');
    await host.clearTempInputs(project.id, a.id, 'run-ui');
    await expect(readFile(path.join(first.rootPath!, preview!))).rejects.toMatchObject({ code: 'ENOENT' });
    host.releaseRun(project.id, a.id, 'run-ui');
  });

  it('automatically validates and accepts a coding run without a publish command', async () => {
    const { host, project, a, canvas } = await fixture();
    const workspace = await host.open(project.id, a.id);

    await mkdir(path.join(workspace.rootPath!, '.agents/skills/user-sample'), { recursive: true });
    await writeFile(path.join(workspace.rootPath!, '.agents/skills/user-sample/SKILL.md'), '# User Sample Skill');
    const saved = await canvas.commit(project.id, { mutationId: 'initial', expectedVersion: 0, expectedHash: null, items: [] });
    const runStore = new InMemoryRunStore();
    const service = new RunService(runStore, new RuntimeRegistry([{
      descriptor: { id: 'codex', displayName: 'Coding fixture', protocolVersion: 1, capabilities: [] },
      preparation: { workspace: { provider: 'local', instructionFormat: 'AGENTS.md' }, builtInSkills: true },
      detect: async () => ({ runtimeId: 'codex', available: true }),
      start: async (_input, sink, context) => {
        expect(await readFile(path.join(context.projectCwd, '.agents/skills/user-sample/SKILL.md'), 'utf8')).toContain('User Sample');
        await expect(readFile(path.join(context.projectCwd, '.agents/skills/artis-workspace/SKILL.md'))).rejects.toMatchObject({ code: 'ENOENT' });
        expect(await readFile(path.join(context.projectCwd, 'AGENTS.md'), 'utf8')).toContain('artis-workspace help components');
        expect(context.workspaceInstructionsHash).toMatch(/^[a-f0-9]{64}$/);
        expect(await readFile(path.join(context.projectCwd, '.agents/skills/artis-canvas/SKILL.md'), 'utf8')).toContain('artis-canvas');
        await writeFile(path.join(context.projectCwd, 'output/page.html'), '<h1>Automatic delivery</h1>');
        await writeFile(path.join(context.projectCwd, 'works/page.tsx'), "export default <Document id='page' src='output/page.html'/>;");
        // A runtime cannot forge a host-confirmed save by emitting the same payload.
        await sink.emit({ type: 'work_results', results: { confirmed: true, items: [{ workId: 'forged', title: 'Forged', status: 'saved', itemIds: ['forged'], hasSavedVersion: true, diagnostics: [] }] } });
        await context.finalizeWorkspace!(); await sink.end('completed');

 return {};
      }, cancel: async () => { },
    }]), { codeWorkspaces: host, canvasStore: canvas, builtInSkills: await loadBuiltInSkills() });

    await service.initialize();
    const result = await service.createRun({
      protocolVersion: 1, projectId: project.id, conversationId: a.id, clientRequestId: 'automatic', message: '生成网页', runtimeId: 'codex', agentId: 'agent', task: { kind: 'agent' }, canvasVersion: saved.version, canvasContentHash: saved.contentHash, canvasRevision: 0,
      canvasSnapshot: { protocolVersion: 1, canvasRevision: 0, snapshotId: 'initial', capturedAt: new Date().toISOString(), document: { elements: [] }, selection: { selectedIds: [] }, viewport: { x: 0, y: 0, zoom: 1 }, capabilities: { commands: [], readOnly: false, maxCommands: 0 } },
    });

    expect(result.run.status).toBe('completed');
    const events = await runStore.replayEvents(result.run.runId);
    const outcomes = events.filter(event => event.type === 'agent' && event.payload.type === 'work_results');

    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]).toMatchObject({ payload: { results: { confirmed: true, items: [{ workId: 'page', status: 'saved', itemIds: ['node-page'] }] } } });
    expect(events.findIndex(event => event === outcomes[0])).toBeLessThan(events.findIndex(event => event.type === 'end'));
    expect((await canvas.get(project.id))?.items).toEqual([expect.objectContaining({ id: 'node-page', type: 'card' })]);
    await service.close();
  }, 30000);
  it('accepts independent works during concurrent runs, isolates old invalid drafts and preserves both projects', async () => {
    const {host,project,a,b,canvas}=await fixture();
    const first=await host.prepareRun(project.id,a.id,'run-a');
    const second=await host.prepareRun(project.id,b.id,'run-b');

    await declare(first.rootPath!,'page','page one');
    await writeFile(path.join(first.rootPath!,'works/broken.tsx'),'export default <Text id="broken" text={fetch("never")}/>;');
    await declare(second.rootPath!,'budget','budget one');
    await expect.poll(async()=> (await canvas.get(project.id))?.items.map(linked).sort(),{timeout:10000}).toEqual(['budget','page']);
    await expect(host.accept(project.id,a.id,'run-run-a')).rejects.toMatchObject({code:'VALIDATION_FAILED'});
    host.releaseRun(project.id,a.id,'run-a');host.releaseRun(project.id,b.id,'run-b');
    await host.prepareRun(project.id,a.id,'chat');
    await expect(host.accept(project.id,a.id,'run-chat')).resolves.toBeDefined();
    host.releaseRun(project.id,a.id,'chat');
    expect((await canvas.get(project.id))?.items).toHaveLength(2);
  });
  it('preserves geometry, removes only the display, and does not resurrect on content updates', async()=>{
    const {host,project,a,canvas}=await fixture();const first=await host.open(project.id,a.id);

    await declare(first.rootPath!,'note','one');await host.accept(project.id,a.id,'one');
    await canvas.updateWorkspace(project.id,current=>({items:current.map(item=>({...item,name:'my alias',parentId:undefined,property:{...item.property,position:[900,400],width:200,height:180}})),persist(){}}));
    await writeFile(path.join(first.rootPath!,'output/note.txt'),'two');await host.accept(project.id,a.id,'two');
    const item=(await canvas.get(project.id))!.items[0];

expect(item.name).toBe('my alias');expect(item.property).toMatchObject({position:[900,400],width:200,height:180});
    await canvas.updateWorkspace(project.id,()=>({items:[],persist(){}}));
    await writeFile(path.join(first.rootPath!,'output/note.txt'),'three');await host.accept(project.id,a.id,'three');
    expect((await canvas.get(project.id))?.items).toEqual([]);
    expect(await readFile(path.join(first.rootPath!,'works/note.tsx'),'utf8')).toContain('Document');
    await host.presentWork(project.id,'note');expect((await canvas.get(project.id))?.items).toHaveLength(1);
  });
  it('keeps stale drafts and advances only the resolved work baseline',async()=>{
    const {host,project,a,b}=await fixture();const first=await host.open(project.id,a.id);

    await declare(first.rootPath!,'note','first');await host.accept(project.id,a.id,'first');
    const second=await host.prepareRun(project.id,b.id,'editing');

    await writeFile(path.join(second.rootPath!,'output/note.txt'),'B draft');
    await writeFile(path.join(first.rootPath!,'output/note.txt'),'A accepted');await host.accept(project.id,a.id,'update');
    host.releaseRun(project.id,b.id,'editing');
    await expect(host.accept(project.id,b.id,'stale')).rejects.toBeDefined();
    expect(await readFile(path.join(second.rootPath!,'output/note.txt'),'utf8')).toBe('B draft');
    const conflicts=JSON.parse(await readFile(path.join(second.rootPath!,'.artis/context/conflicts.json'),'utf8'));

    expect(await readFile(path.join(second.rootPath!,conflicts[0].upstreamPath),'utf8')).toBe('A accepted');
    await writeFile(path.join(second.rootPath!,'output/note.txt'),'merged');
    await new WorkspaceClient(host.connection(project.id,b.id).connection).resolveFile('output/note.txt');
    await host.accept(project.id,b.id,'merged');
  });
  it('removes obsolete clean copies and lets a conversation reuse a work ID after restoring an earlier snapshot', async () => {
    const { host, project, a, b, canvas } = await fixture();
    const first = await host.open(project.id, a.id);

    await declare(first.rootPath!, 'page', 'original');
    await host.accept(project.id, a.id, 'page');
    const checkpoint = await host.checkpoint(project.id, 'page only');

    await declare(first.rootPath!, 'note', 'after snapshot');
    await host.accept(project.id, a.id, 'note');
    const second = await host.open(project.id, b.id);

    await host.restore(project.id, checkpoint.id);
    for (const workspace of [first, second]) {
      await Promise.all([host.synchronize(project.id, workspace.conversationId), host.synchronize(project.id, workspace.conversationId)]);
      await expect(readFile(path.join(workspace.rootPath!, 'works/note.tsx'))).rejects.toMatchObject({ code: 'ENOENT' });
      await expect(readFile(path.join(workspace.rootPath!, 'output/note.txt'))).rejects.toMatchObject({ code: 'ENOENT' });
      expect(await readFile(path.join(workspace.rootPath!, 'output/page.txt'), 'utf8')).toBe('original');
      const works = JSON.parse(await readFile(path.join(workspace.rootPath!, '.artis/context/works.json'), 'utf8'));

      expect(works.map((work: { workId: string }) => work.workId)).toEqual(['page']);
    }
    await declare(second.rootPath!, 'note', 'new note');
    await host.accept(project.id, b.id, 'new-note');
    expect((await canvas.get(project.id))?.items.map(linked).sort()).toEqual(['note', 'page']);
    expect(await readFile(path.join(first.rootPath!, 'output/note.txt'), 'utf8')).toBe('new note');
  });

  it('retains an edited work as a conflict until its deletion on restore is resolved', async () => {
    const { host, project, a, canvas } = await fixture();
    const empty = await host.checkpoint(project.id, 'empty');
    const workspace = await host.open(project.id, a.id);

    await declare(workspace.rootPath!, 'note', 'accepted');
    await host.accept(project.id, a.id, 'note');
    await host.restore(project.id, empty.id);
    await writeFile(path.join(workspace.rootPath!, 'output/note.txt'), 'keep my draft');
    await host.synchronize(project.id, a.id);
    expect(await host.state(project.id, a.id)).toMatchObject({
      conflicts: [{ path: 'output/note.txt', acceptedHash: null }],
    });
    expect(await readFile(path.join(workspace.rootPath!, 'output/note.txt'), 'utf8')).toBe('keep my draft');
    expect(await readFile(path.join(workspace.rootPath!, 'works/note.tsx'), 'utf8')).toContain('Document');
    expect((await canvas.get(project.id))?.items).toEqual([]);
    await new WorkspaceClient(host.connection(project.id, a.id).connection).resolveFile('output/note.txt');
    await host.accept(project.id, a.id, 'resolved');
    expect((await canvas.get(project.id))?.items.map(linked)).toEqual(['note']);
    expect(await host.state(project.id, a.id)).toMatchObject({ conflicts: [] });
  });

  it('deletes workspace baselines with conversations and work metadata with projects', async () => {
    const { host, project, a, b, database } = await fixture();
    const first = await host.open(project.id, a.id);

    await declare(first.rootPath!, 'note', 'one');
    await host.accept(project.id, a.id, 'note');
    const second = await host.open(project.id, b.id);
    const bases = () => database.db.prepare('SELECT workspace_id FROM code_work_bases').all();
    const works = () => database.db.prepare('SELECT work_id FROM code_works').all();
    const nodes = () => database.db.prepare('SELECT node_id FROM code_work_nodes').all();

    expect(bases()).toHaveLength(2);
    await host.closeWorkspaces(project.id, a.id);
    new ConversationStore(database).delete(project.id, a.id);
    expect(bases()).toEqual([{ workspace_id: second.id }]);
    expect(works()).toHaveLength(1);
    expect(nodes()).toHaveLength(1);
    await host.closeWorkspaces(project.id);
    new ProjectStore(database).delete(project.id);
    expect(bases()).toEqual([]);
    expect(works()).toEqual([]);
    expect(nodes()).toEqual([]);
  });

  it('keeps named duplicates and skips unchanged restores without invalidating runs or broadcasting', async () => {
    const { host, project, a, canvas, database } = await fixture();
    const workspace = await host.open(project.id, a.id);

    await declare(workspace.rootPath!, 'note', 'one');
    await host.accept(project.id, a.id, 'seed');
    const first = await host.checkpoint(project.id, 'first');
    const second = await host.checkpoint(project.id, 'second');

    expect(database.db.prepare('SELECT count(*) AS total, count(DISTINCT content_hash) AS hashes FROM code_project_checkpoints WHERE project_id=?').get(project.id))
      .toEqual({ total: 2, hashes: 1 });
    const versions = () => database.db.prepare('SELECT revision,epoch FROM code_projects WHERE project_id=?').get(project.id);
    const before = versions();
    const updates: unknown[] = [];
    const unsubscribe = await canvas.subscribe(project.id, event => updates.push(event));

    await host.prepareRun(project.id, a.id, 'active');
    updates.length = 0;
    expect(await host.restore(project.id, first.id)).toBe('unchanged');
    expect(await host.checkpoints(project.id)).toEqual([second, first]);
    expect(versions()).toEqual(before);
    expect(updates).toEqual([]);
    unsubscribe();
    await writeFile(path.join(workspace.rootPath!, 'output/note.txt'), 'two');
    await host.accept(project.id, a.id, 'run-active');
    host.releaseRun(project.id, a.id, 'active');
    expect((await host.checkpoints(project.id)).every(entry => !entry.isCurrent)).toBe(true);
  });

  it('saves a changed layout once across concurrent restores and reuses existing manual or automatic snapshots', async () => {
    const { host, project, canvas, database } = await fixture();
    const initial = await host.checkpoint(project.id, 'initial');
    const items = [{ id: 'label', type: 'text', property: { position: [8, 9], text: 'hello' } }];

    await canvas.updateWorkspace(project.id, () => ({ items, persist() {} }));
    expect(await Promise.all([host.restore(project.id, initial.id), host.restore(project.id, initial.id)])).toEqual(['restored', 'unchanged']);
    const snapshots = await host.checkpoints(project.id);

    expect(snapshots).toEqual([expect.objectContaining({ name: '恢复前自动存档', isCurrent: false }), initial]);
    expect(await host.restore(project.id, snapshots[0].id)).toBe('restored');
    expect((await canvas.get(project.id))?.items).toEqual(items);
    expect(await host.checkpoints(project.id)).toEqual([{ ...snapshots[0], isCurrent: true }, { ...initial, isCurrent: false }]);
    await host.restore(project.id, initial.id);
    expect(await host.checkpoints(project.id)).toEqual(snapshots);
    expect(database.db.prepare('SELECT revision,epoch FROM code_projects WHERE project_id=?').get(project.id)).toEqual({ revision: 3, epoch: 3 });
  });

  it('ignores editor defaults but keeps real transforms, visibility and layer order in snapshot identity', async () => {
    const { host, project, canvas } = await fixture();
    const card = { id: 'card', type: 'html', property: { position: [10, 20] } };
    const second = { ...card, id: 'second' };
    const normalized = {
      ...card, schemaVersion: 1, duration: 999, delay: 0, endBehavior: 5,
      visible: true, isLocked: false, isCoreEditable: true,
      property: { ...card.property, rotation: [0, 0, 0], scale: [1, 1] },
    };

    await canvas.updateWorkspace(project.id, () => ({ items: [card, second], persist() {} }));
    const saved = await host.checkpoint(project.id, 'initial');

    await canvas.updateWorkspace(project.id, () => ({ items: [normalized, second], persist() {} }));
    expect(await host.restore(project.id, saved.id)).toBe('unchanged');
    expect(await host.checkpoints(project.id)).toEqual([saved]);
    for (const items of [
      [{ ...normalized, visible: false }, second],
      [{ ...normalized, property: { ...normalized.property, scale: [1, 2] } }, second],
      [second, normalized],
    ]) {
      await canvas.updateWorkspace(project.id, () => ({ items, persist() {} }));
      expect((await host.checkpoints(project.id))[0].isCurrent).toBe(false);
    }
  });

  it('recognizes changes to file, visibility and binding state independently of canvas changes', async () => {
    const { host, project, database } = await fixture();
    const { db } = database;
    const current = async () => (await host.checkpoints(project.id))[0].isCurrent;

    db.prepare('INSERT INTO code_work_nodes VALUES(?,?,?)').run(project.id, 'node', 'note');
    db.prepare('INSERT INTO code_works VALUES(?,?,?,?,?,?)').run(project.id, 'note', 'hash', '{"a":1,"b":2}', 0, 1);
    await host.checkpoint(project.id, 'initial');
    db.prepare('UPDATE code_works SET generation_json=?').run('{"b":2,"a":1}');
    expect(await current()).toBe(true);
    db.prepare('UPDATE code_works SET presented=0').run();
    expect(await current()).toBe(false);
    db.prepare('UPDATE code_works SET presented=1').run();
    db.prepare('UPDATE code_work_nodes SET work_id=?').run('other');
    expect(await current()).toBe(false);
    db.prepare('UPDATE code_work_nodes SET work_id=?').run('note');
    db.prepare('UPDATE code_projects SET hidden_json=?').run('["node"]');
    expect(await current()).toBe(false);
    db.prepare('UPDATE code_projects SET hidden_json=?, files_json=?').run('[]', '{"a.txt":{"hash":"new"}}');
    expect(await current()).toBe(false);
  });

  it('renames and deletes only a snapshot in its own project, leaving current content intact', async () => {
    const { host, project, database, canvas } = await fixture();
    const other = new ProjectStore(database).create({ titleSource: 'user', title: 'other' });
    const snapshot = await host.checkpoint(project.id, 'saved');
    const before = await canvas.get(project.id);

    for (const name of [' ', 'a'.repeat(121), 123]) {
      expect(() => host.renameCheckpoint(project.id, snapshot.id, name)).toThrow(/120/);
      await expect(host.checkpoint(project.id, name)).rejects.toMatchObject({ code: 'CHECKPOINT_NAME' });
    }
    expect(() => host.renameCheckpoint(other.id, snapshot.id, 'other')).toThrow(/不存在/);
    expect(() => host.deleteCheckpoint(other.id, snapshot.id)).toThrow(/不存在/);
    await expect(host.restore(other.id, snapshot.id)).rejects.toMatchObject({ code: 'CHECKPOINT_MISSING' });
    host.renameCheckpoint(project.id, snapshot.id, '  new  ');
    expect(await host.checkpoints(project.id)).toEqual([{ ...snapshot, name: 'new' }]);
    host.deleteCheckpoint(project.id, snapshot.id);
    expect(await host.checkpoints(project.id)).toEqual([]);
    expect(await canvas.get(project.id)).toEqual(before);
    expect(database.db.prepare('SELECT id FROM code_project_checkpoints WHERE project_id=?').all(project.id)).toEqual([]);
    await expect(host.restore(project.id, snapshot.id)).rejects.toMatchObject({ code: 'CHECKPOINT_MISSING' });
  });

  it('forks copied cards into independent works and restores checkpoints with epoch protection',async()=>{
    const {host,project,a,canvas,database}=await fixture();const first=await host.open(project.id,a.id);

    await declare(first.rootPath!,'note','one');await host.accept(project.id,a.id,'one');
    await canvas.updateWorkspace(project.id,current=>({items:[...current,{...structuredClone(current[0]),id:'copied-node',property:{...current[0].property,position:[800,100]}}],persist(){}}));
    await expect.poll(async()=>new Set((await canvas.get(project.id))?.items.map(linked)).size).toBe(2);
    const copy=(await canvas.get(project.id))!.items.find(item=>item.id==='copied-node')!;
    const workId=linked(copy)!;

    await expect.poll(()=>database.db.prepare('SELECT COUNT(*) AS n FROM code_works WHERE project_id=?').get(project.id)).toEqual({n:2});
    await host.synchronize(project.id,a.id);
    const metadata=copy.extension!.artisWorkspace as {source:string};
    const before=await readFile(path.join(first.rootPath!,metadata.source),'utf8');

expect(before).toBe('one');
    await writeFile(path.join(first.rootPath!,metadata.source),'copy only');await host.accept(project.id,a.id,'copy-edit');
    expect(await readFile(path.join(first.rootPath!,'output/note.txt'),'utf8')).toBe('one');
    const checkpoint=await host.checkpoint(project.id,'both');

    await canvas.updateWorkspace(project.id, current => ({
      items: current.map(item => item.id === 'copied-node' ? { ...item, property: { ...item.property, position: [30, 50] } } : item),
      persist() {},
    }));
    await host.prepareRun(project.id,a.id,'old-run');
    expect(await host.restore(project.id,checkpoint.id)).toBe('restored');
    await expect(host.accept(project.id,a.id,'run-old-run')).rejects.toMatchObject({code:'PROJECT_RESTORED'});
    host.releaseRun(project.id,a.id,'old-run');
    await host.synchronize(project.id,a.id);expect((await canvas.get(project.id))?.items.some(item=>linked(item)===workId)).toBe(true);
    const context = JSON.parse(await readFile(path.join(first.rootPath!, '.artis/context/canvas.json'), 'utf8'));

    expect(context.projectRestoration).toMatchObject({ epoch: 1, checkpointId: checkpoint.id, checkpointName: 'both' });
  });
  it('edits original sources through validation and rejects stale or invalid edits', async () => {
    const { host, project, a, canvas } = await fixture(); const workspace = await host.open(project.id, a.id);

    await declare(workspace.rootPath!, 'note', 'original'); await host.accept(project.id, a.id, 'seed');
    const node = (await canvas.get(project.id))!.items[0];
    const metadata = node.extension!.artisWorkspace as { resources: {path: string; hash: string}[] };
    const hash = metadata.resources.find(value => value.path === 'output/note.txt')!.hash;
    const snapshot = await host.documentSources(project.id, node.id!);
    const request = { expectedHash: snapshot.contentHash, expectedRevision: snapshot.revision, epoch: snapshot.epoch, clientRequestId: 'first',
      changes: [{ kind: 'source' as const, file: 'output/note.txt', sha256: hash, text: 'human edited' }] };

    await expect(host.editDocument(project.id, node.id!, { ...request, epoch: -1 })).rejects.toMatchObject({ code: 'FILE_CONFLICT' });
    const result = await host.editDocument(project.id, node.id!, request);

    expect(result.revision).toBeGreaterThan(snapshot.revision);
    await expect(host.editDocument(project.id, node.id!, request)).resolves.toEqual(result);
    await expect.poll(() => readFile(path.join(workspace.rootPath!, 'output/note.txt'), 'utf8')).toBe('human edited');
    await expect(host.editDocument(project.id, node.id!, { ...request, clientRequestId: 'second' })).rejects.toMatchObject({ code: 'FILE_CONFLICT' });
  });
  it('validates a complete HTML edit before publishing and patches only the selected source element', async () => {
    const { host, project, a, canvas } = await fixture();
    const { rootPath } = await host.open(project.id, a.id);

    await mkdir(path.join(rootPath!, 'output/site'), { recursive: true });
    const html = '<link rel="stylesheet" href="theme.css"><h1 id="hero">One</h1>';

    await writeFile(path.join(rootPath!, 'output/site/page.html'), html);
    await writeFile(path.join(rootPath!, 'output/site/theme.css'), 'h1 { color: red }');
    await writeFile(path.join(rootPath!, 'works/page.tsx'), 'export default <Document id="page" src="output/site/page.html" root="output/site" />;');
    await host.accept(project.id, a.id, 'html');
    const id = (await canvas.get(project.id))!.items[0].id!;
    const snapshot = await host.documentSources(project.id, id);
    const request = { expectedHash: snapshot.contentHash, expectedRevision: snapshot.revision, epoch: snapshot.epoch, clientRequestId: 'html',
      changes: snapshot.files.map(file => ({ kind: 'source' as const, file: file.path, sha256: file.sha256,
        text: file.path === snapshot.entry ? html.replace('One', 'Two') : 'h1 { color: blue }' })) };

    expect(request.changes).toHaveLength(2);
    await expect(host.editDocument(project.id, id, { ...request, changes: [request.changes[0], { ...request.changes[1], sha256: 'stale' }] })).rejects.toMatchObject({ code: 'FILE_CONFLICT' });
    expect(await host.documentSources(project.id, id)).toEqual(snapshot);
    await host.editDocument(project.id, id, request);
    const next = await host.documentSources(project.id, id);

    expect(next.files.map(file => file.text)).toEqual(request.changes.map(file => file.text));
    const change = { kind: 'element' as const, file: next.entry, sha256: next.files.find(file => file.path === next.entry)!.sha256,
      selector: '#hero', text: 'Three', styles: { color: '#bb0000', 'font-size': '30px' } };

    await host.editDocument(project.id, id, { expectedHash: next.contentHash, expectedRevision: next.revision, epoch: next.epoch, clientRequestId: 'patch', changes: [change] });
    const result = await readFile(path.join(rootPath!, next.entry), 'utf8');

    expect(result).toContain('Three');
    expect(result).toContain('#bb0000');
    expect(result).toContain('30px');
  });

  it('accepts a confirmed declaration deletion without deleting other works or reviving stale candidates', async () => {
    const { host, project, a, canvas } = await fixture(); const workspace = await host.open(project.id, a.id);

    await declare(workspace.rootPath!, 'a', 'one'); await declare(workspace.rootPath!, 'b', 'two');
    await host.accept(project.id, a.id, 'seed');
    await rm(path.join(workspace.rootPath!, 'works/a.tsx'));
    const client = new WorkspaceClient(host.connection(project.id, a.id).connection);

    await client.check(); await client.check();
    await expect.poll(async () => (await canvas.get(project.id))?.items.map(linked), { timeout: 10000 }).toEqual(['b']);
    expect(await readFile(path.join(workspace.rootPath!, 'output/a.txt'), 'utf8')).toBe('one');
    expect((await host.checkpoint(project.id, 'deleted')).id).toMatch(/^checkpoint-/);
  });

});
