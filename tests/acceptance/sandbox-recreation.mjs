import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { option } from './options.mjs';
import { OpenSandboxHost } from '../../packages/sandbox-opensandbox/dist/index.js';
import { SandboxManager, ConnectionConfig } from '../../packages/sandbox-opensandbox/node_modules/@alibaba-group/opensandbox/dist/index.js';
import { AgentDatabase } from '../../packages/app-server/dist/storage/database.js';
import { ProjectStore } from '../../packages/app-server/dist/storage/project-store.js';
import { ConversationStore } from '../../packages/app-server/dist/storage/conversation-store.js';
import { WorkspaceCanvasStore } from '../../packages/app-server/dist/storage/workspace-canvas-store.js';
import { WorkspaceProjectHost } from '../../packages/app-server/dist/workspaces/project-host.js';

if (!process.argv.includes('--real')) throw new Error('Pass --real to create and replace disposable test sandboxes.');
const output = option('report') ?? '/tmp/artis-recreation/report.json';
const report = { startedAt: new Date().toISOString(), passed: false, modelCalled: false };
const connection = { domain: process.env.OPEN_SANDBOX_DOMAIN ?? '127.0.0.1:18080', protocol: 'http', apiKey: process.env.OPEN_SANDBOX_API_KEY, useServerProxy: true };
assert(connection.apiKey, 'OPEN_SANDBOX_API_KEY is required.');
const directory = await mkdtemp(path.join(tmpdir(), 'artis-recreation-'));
const manager = SandboxManager.create({ connectionConfig: new ConnectionConfig(connection) });
const owned = new Set();
const sessions = new Map();
const sandboxes = new OpenSandboxHost({
  connection, image: process.env.ARTIS_SANDBOX_IMAGE ?? 'artis-agent:dev',
  load: (projectId, workspaceId) => sessions.get(`${projectId}/${workspaceId}`),
  save: (projectId, workspaceId, id) => { sessions.set(`${projectId}/${workspaceId}`, id); owned.add(id); },
});
const database = new AgentDatabase(directory);
let host;
try {
  await database.initialize();
  const project = new ProjectStore(database).create({ titleSource: 'user', title: 'Disposable sandbox recovery verification' });
  const conversation = new ConversationStore(database).create(project.id, { titleSource: 'user', title: 'Recovery' });
  const canvases = new WorkspaceCanvasStore(database);
  host = new WorkspaceProjectHost(database, canvases, directory, 'opensandbox');
  host.registerProvider('opensandbox', sandboxes.provider);
  const workspace = await host.open(project.id, conversation.id);
  const old = await sandboxes.sandbox(project.id, workspace.id);
  report.projectId = project.id;
  report.oldSandboxId = old.id;
  console.log(JSON.stringify({ phase: 'created', sandboxId: old.id }));
  const context = await old.commands.run('artis-workspace context', { workingDirectory: workspace.rootPath, timeoutSeconds: 30 });
  assert.equal(context.exitCode, 0, 'The sandbox image must contain the current workspace CLI.');
  assert(Array.isArray(JSON.parse(context.logs.stdout.map(item => item.text).join('')).conflicts));
  const conflicts = await old.commands.run('artis-workspace conflicts', { workingDirectory: workspace.rootPath, timeoutSeconds: 30 });
  assert.equal(conflicts.exitCode, 0);
  assert.deepEqual(JSON.parse(conflicts.logs.stdout.map(item => item.text).join('')), []);
  report.cliAuthoringCommandsAvailable = true;
  const runId = 'file-delivery';
  await host.prepareRun(project.id, conversation.id, runId);
  // The same 1×1 PNG must reach the export, preview and published UI unchanged.
  const pixels = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQCNsEAAGqASGTIx8LAAAAAElFTkSuQmCC', 'base64');
  const exportAsset = await host.importResource(project.id, pixels, 'image/png', 'pixel.png', 'exports');
  const exported = await host.deliverInput(project.id, conversation.id, runId, exportAsset.path);
  const preview = await host.stagePreview(project.id, conversation.id, runId, pixels);
  const bundle = new Map([
    ['index.html', Buffer.from('<img src="' + exportAsset.path + '">')],
    ['styles/tokens.css', Buffer.from('body{color:teal}')],
  ]);
  const entry = await host.stagePluginVersion(project.id, conversation.id, runId, 'north', 1, 'index.html', bundle);
  assert.equal(entry, 'references/ui/north/r1/index.html');
  assert(exported?.startsWith('references/') && preview?.startsWith('scratch/previews/'));
  const localImage = 'resources/' + exportAsset.path.split(':')[1];
  assert.equal(await old.files.readFile(workspace.rootPath + '/' + entry), '<img src="' + localImage + '">');
  const check = await old.commands.run('sha256sum ' + [exported, preview, 'references/ui/north/r1/' + localImage].join(' '), {
    workingDirectory: workspace.rootPath, timeoutSeconds: 30,
  });
  assert.equal(check.exitCode, 0);
  const digests = check.logs.stdout.map(item => item.text).join('\n').match(/^[a-f0-9]{64}(?=\s)/gm);
  assert.deepEqual(digests, Array(3).fill(exportAsset.path.split(':')[1].split('.')[0]));
  await host.clearTempInputs(project.id, conversation.id, runId);
  await assert.rejects(old.files.readFile(workspace.rootPath + '/' + preview));
  host.releaseRun(project.id, conversation.id, runId);
  report.sameRunExportVerified = true;
  report.previewVerifiedAndReleased = true;
  report.uiDependencyVerified = true;
  const input = await host.importResource(project.id, Buffer.from('retained input'), 'text/plain', 'input.txt', 'uploads');
  await old.files.writeFiles([
    { path: `${workspace.rootPath}/output/note.txt`, data: 'accepted content' },
    { path: `${workspace.rootPath}/works/note.tsx`, data: 'export default <Document id="note" src="output/note.txt"/>;' },
  ]);
  const buildSite = async (sandbox, root, title) => {
    await sandbox.files.writeFiles([{ path: root + '/output/site/title.txt', data: title }]);
    const result = await sandbox.commands.run('artis-workspace build-work site', { workingDirectory: root, timeoutSeconds: 45 });

    assert.equal(result.exitCode, 0, JSON.stringify(result.logs.stderr));
    await host.accept(project.id, conversation.id, 'build-' + title);
    const { files } = await host.document(project.id, 'node-site');

    assert.deepEqual(files.map(file => file.path), ['output/site/dist/index.html']);
    assert.equal((await host.objects.read(files[0].sha256)).toString(), '<h1>' + title + '</h1>');
  };
  await old.files.writeFiles([
    { path: workspace.rootPath + '/output/site/package.json', data: JSON.stringify({ scripts: { build: 'node build.cjs' } }) },
    { path: workspace.rootPath + '/output/site/build.cjs', data: `const fs = require('fs'); fs.mkdirSync('dist'); fs.writeFileSync('dist/index.html', '<h1>' + fs.readFileSync('title.txt') + '</h1>');` },
    { path: workspace.rootPath + '/works/site.tsx', data: 'export default <Document id="site" sourceRoot="output/site" root="output/site/dist" src="output/site/dist/index.html" />;' },
  ]);
  await buildSite(old, workspace.rootPath, 'Initial');
  await old.files.writeFiles([{ path: `${workspace.rootPath}/scratch/unaccepted.txt`, data: 'not a saved project resource' }]);
  host.blockRun(project.id, conversation.id, 'old sandbox stop was unconfirmed');
  // Only sandbox IDs created by this isolated test can be terminated here.
  assert(owned.has(old.id));
  await manager.killSandbox(old.id);
  const deadline = Date.now() + 30000;
  let deleted = false;
  while (Date.now() < deadline) {
    try { await old.getInfo(); } catch (error) {
      if (error.statusCode !== 404) throw error;
      deleted = true;
      break;
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert(deleted, 'The disposable sandbox did not terminate.');
  const restored = await host.prepareRun(project.id, conversation.id, 'recreated-run');
  const next = await sandboxes.sandbox(project.id, restored.id, false);
  report.newSandboxId = next.id;
  assert.notEqual(next.id, old.id);
  assert.equal(await next.files.readFile(`${restored.rootPath}/output/note.txt`), 'accepted content');
  assert((await next.files.readFile(`${restored.rootPath}/works/note.tsx`)).includes('id="note"'));
  const inputPath = host.inputPath(project.id, input.path);
  await assert.rejects(next.files.readFile(`${restored.rootPath}/${inputPath}`));
  assert.equal(await host.deliverInput(project.id, conversation.id, 'recreated-run', input.path), inputPath);
  assert.equal(await next.files.readFile(`${restored.rootPath}/${inputPath}`), 'retained input');
  await assert.rejects(next.files.readFile(`${restored.rootPath}/scratch/unaccepted.txt`));
  assert.equal((await canvases.get(project.id)).items.length, 2);
  assert.equal(await next.files.readFile(restored.rootPath + '/output/site/title.txt'), 'Initial');
  assert.equal(await next.files.readFile(restored.rootPath + '/output/site/dist/index.html'), '<h1>Initial</h1>');
  await buildSite(next, restored.rootPath, 'Rebuilt');
  report.projectRestoredAndRebuilt = true;
  assert.equal(database.db.prepare('SELECT 1 FROM code_workspace_blocks WHERE workspace_id=?').get(restored.id), undefined);
  assert.equal(await host.stagePluginVersion(project.id, conversation.id, 'recreated-run', 'north', 1, 'index.html', bundle), entry);
  assert.equal(await next.files.readFile(restored.rootPath + '/' + entry), '<img src="' + localImage + '">');
  report.uiRestaged = true;
  host.releaseRun(project.id, conversation.id, 'recreated-run');
  report.sourcesRestored = true;
  report.inputsRestored = true;
  report.unacceptedDraftNotRestored = true;
  report.oldExecutionBlockCleared = true;
  report.canvasItems = 2;
  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
} finally {
  await host?.close().catch(() => {});
  database.close();
  report.cleanupErrors = [];
  for (const id of owned) {
    try { await manager.killSandbox(id); } catch (error) { if (error.statusCode !== 404) report.cleanupErrors.push({ sandboxId: id, message: error.message }); }
  }
  await manager.close();
  await rm(directory, { recursive: true, force: true });
  report.finishedAt = new Date().toISOString();
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
}
