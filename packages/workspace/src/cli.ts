#!/usr/bin/env node
import path from 'node:path';
import { parseArgs } from 'node:util';
import { spawn } from 'node:child_process';
import { lstat, readFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseJSON } from './json.js';
import { readPluginCatalog, scaffoldWorkspace } from './node/scaffold.js';
import { workspaceHelp } from './help.js';
import { WORKSPACE_PROTOCOL_VERSION } from './protocol-version.js';
import { atomicWrite, relativePath, stableRead } from './node/files.js';
import { WorkspaceClient } from './client.js';
import type { WorkspaceConnection } from './client.js';
const argv = process.argv.slice(2);
const separator = argv.indexOf('--');
const args = separator === -1 ? argv : argv.slice(0, separator);
const command = args[0] ?? 'help';
const option = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);

  return i < 0 ? undefined : args[i + 1];
};
const root = path.resolve(option('root') ?? process.cwd());
const connectionFile = option('connection-file') ?? path.join(root, '.artis/connection.json');

if (command === 'help' || args.includes('--help') || args.includes('-h')) {
  const topic = command === 'pack-viewer' ? command : command === 'help' && !args[1]?.startsWith('--') ? args[1] : undefined;
  const help = topic === 'plugins'
    ? JSON.stringify((await readPluginCatalog(root)).filter(plugin => !args[2] || args[2].startsWith('--') || plugin.id === args[2]), null, 2)
    : workspaceHelp(topic, topic === 'components' ? await readPluginCatalog(root) : []);

  if (help === undefined) {
    console.error(`Unknown help topic "${topic}". Use artis-workspace help.`);
    process.exitCode = 1;
  } else {
    console.info(help);
  }
} else if (command === '--version' || command === '-v') {
  const { version } = parseJSON<{ version: string }>(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

  console.info(`artis-workspace ${version} (workspace protocol ${WORKSPACE_PROTOCOL_VERSION})`);
} else if (command === 'pack-viewer') {
  try {
    const { values } = parseArgs({
      args: argv.slice(1),
      options: { entry: { type: 'string' }, manifest: { type: 'string' }, out: { type: 'string' }, root: { type: 'string' } },
    });
    const { entry, manifest, out } = values;

    if (entry === undefined || manifest === undefined || out === undefined || !entry.trim() || !manifest.trim() || !out.trim()) { throw new Error(workspaceHelp('pack-viewer')); }
    const { packViewer } = await import('./node/pack-viewer.js');
    const result = await packViewer(path.resolve(root, entry), path.resolve(root, manifest), path.resolve(root, out));

    console.info(JSON.stringify(result));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} else if (command === 'build-work') {
  const { buildWork } = await import('./node/build-work.js');
  const workId = args[1];

  try {
    await buildWork(root, workId, separator < 0 ? undefined : argv.slice(separator + 1));
    console.info(JSON.stringify({ workId, status: 'built', next: 'Confirm the host save receipt.' }));
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : 'BUILD_FAILED';

    console.error(JSON.stringify({ workId, status: 'failed', code, message: error instanceof Error ? error.message : String(error) }));
    process.exitCode = 1;
  }
} else if (command === 'init') {
  // A direct CLI invocation may point at an unrelated repository.
  const exists = async (name: string) => lstat(path.join(root, name)).then(() => true).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') { throw error; }

    return false;
  });

  if (!await exists('.artis/authoring.d.ts') && (await exists('AGENTS.md') || await exists('CLAUDE.md'))) {
    throw new Error('This directory already contains agent instructions. Choose a dedicated Artis workspace with --root.');
  }
  const result = await scaffoldWorkspace(root);

  process.stdout.write(JSON.stringify({ root, status: 'initialized', ...result }) + '\n');
} else if (command === 'serve') {
  let connected = false;

  try {
    const connection = parseJSON<WorkspaceConnection>(await readFile(connectionFile, 'utf8'));
    const state = await new WorkspaceClient(connection).state(AbortSignal.timeout(2000));

    connected = state.workspaceId === (option('workspace') ?? path.basename(root));
  } catch { /* Start a new owned service. */ }
  if (!connected) {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'dev', ...args.slice(1)], { detached: true, stdio: 'ignore', env: process.env });

    child.unref();
    for (let attempt = 0; attempt < 120; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 250));
      try {
        const saved = parseJSON<WorkspaceConnection>(await readFile(connectionFile, 'utf8'));

        await new WorkspaceClient(saved).state(AbortSignal.timeout(1500));
        connected = true;

        break;
      } catch { /* Wait for the initial check. */ }
    }
    if (!connected) {
      throw new Error('工作区服务未就绪。');
    }
  }
  process.stdout.write(JSON.stringify({ status: 'ready', connectionFile }) + '\n');
} else if (command === 'stop') {
  const connection = parseJSON<WorkspaceConnection>(await readFile(connectionFile, 'utf8'));
  const state = await new WorkspaceClient(connection).state(AbortSignal.timeout(2000));

  if (!option('instance') || state.instanceId !== option('instance')) {
    throw new Error('需要当前实例身份才能停止服务。');
  }
  const response = await fetch(`${connection.baseUrl}/__artis/stop`, { method: 'POST', headers: { Authorization: `Bearer ${connection.token}` } });

  if (!response.ok) {
    throw new Error('停止请求失败。');
  }
} else if (command === 'context') {
  const connection = parseJSON<WorkspaceConnection>(await readFile(connectionFile, 'utf8'));

  process.stdout.write(JSON.stringify(await new WorkspaceClient(connection).authoringContext(args.includes('--inputs') ? 'inputs' : args.includes('--works') ? 'works' : undefined), null, 2) + '\n');
} else if (command === 'conflicts') {
  const connection = parseJSON<WorkspaceConnection>(await readFile(connectionFile, 'utf8'));
  const client = new WorkspaceClient(connection);
  const file = option('file');

  process.stdout.write(JSON.stringify(file ? await client.reviewConflict(file) : await client.conflicts(), null, 2) + '\n');
} else if (command === 'resolve' && option('review')) {
  const connection = parseJSON<WorkspaceConnection>(await readFile(connectionFile, 'utf8'));
  const from = option('from');

  if (!from && !args.includes('--delete')) { throw new Error('resolve --review 需要 --from <合并文本文件>，或明确使用 --delete。'); }
  const content = args.includes('--delete') ? null : new TextDecoder('utf-8', { fatal: true }).decode(await stableRead(root, relativePath(from!), 2 * 1024 * 1024));

  process.stdout.write(JSON.stringify(await new WorkspaceClient(connection).mergeConflict(option('review')!, content)) + '\n');
} else if (command === 'resolve') {
  const connection = parseJSON<WorkspaceConnection>(await readFile(connectionFile, 'utf8'));
  const file = option('file');

  if (!file) {
    throw new Error('resolve 需要 --file <已合并的文件路径>。');
  }
  process.stdout.write(JSON.stringify(await new WorkspaceClient(connection).resolveFile(file)) + '\n');
} else if (command === 'check' || command === 'build') {
  try {
    const connection = command === 'check' ? await readFile(connectionFile, 'utf8').then(value => parseJSON<WorkspaceConnection>(value)).catch(() => undefined) : undefined;
    const checked = connection ? await new WorkspaceClient(connection).check(AbortSignal.timeout(35000)) : undefined;

    let works = checked?.works;

    if (!works) {
      const { WorkCompiler } = await import('./node/work-compiler.js');
      const compiler = new WorkCompiler(root, option('workspace') ?? path.basename(root));

      await compiler.scan();
      works = compiler.works;
    }
    const diagnostics = [...(checked?.diagnostics ?? []), ...works.flatMap(work => work.diagnostics)];
    const valid = !diagnostics.some(value => value.severity !== 'warning') && works.every(work => work.status === 'ready');

    process.stdout.write(JSON.stringify({ status: valid ? 'ready' : 'invalid', works: works.map(work => ({ workId: work.workId, status: work.status, generation: work.generation?.id })), diagnostics }, null, 2) + '\n');
    if (!valid) { process.exitCode = 1; }
  } catch (error) {
    process.stdout.write(JSON.stringify({ status: 'invalid', diagnostics: [{ message: error instanceof Error ? error.message : String(error) }] }, null, 2) + '\n');
    process.exitCode = 1;
  }
} else if (command === 'dev') {
  const { startWorkspaceRuntime } = await import('./node/runtime.js');
  const runtime = await startWorkspaceRuntime({ root, workspaceId: option('workspace') ?? path.basename(root), host: option('host'), port: Number(option('port') ?? 0), token: process.env.ARTIS_WORKSPACE_TOKEN, allowedHosts: option('allowed-host')?.split(','), allowedOrigins: option('allowed-origin')?.split(','), transportEnvelope: args.includes('--transport-envelope') });

  await atomicWrite(connectionFile, JSON.stringify({ baseUrl: runtime.url, token: runtime.token, resourceToken: runtime.resourceToken, instanceId: runtime.state().instanceId, pid: process.pid }));
  process.stdout.write(JSON.stringify({ status: runtime.state().status, url: runtime.url, connectionFile }) + '\n');
  const close = async (): Promise<void> => { await runtime.close(); await rm(connectionFile, { force: true }); };

  process.once('SIGINT', () => { void close().then(() => process.exit()); });
  process.once('SIGTERM', () => { void close().then(() => process.exit()); });
} else {
  console.error(`Unknown command "${command}". Use artis-workspace help.`);
  process.exitCode = 1;
}
