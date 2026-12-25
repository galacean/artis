import { spawn } from 'node:child_process';
import { cp, lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, symlink } from 'node:fs/promises';
import path from 'node:path';
import { parseJSON } from '../json.js';
import { WorkspaceError } from '../protocol.js';
import type { SourceFile, WorkBaseline } from '../protocol.js';
import { compileWork } from './compiler.js';
import { readPluginCatalog } from './scaffold.js';
import { declarationItem, workIdPattern } from './declarations.js';
import { atomicWrite, canonicalRoot, fileFingerprint, safePath, selectedPaths, stableRead, verifySources } from './files.js';
import {
  assertProjectOwnership,
  buildReceipt,
  includeProjectFile,
  outputClaims,
  receiptPath,
  webProject,
} from './project-files.js';
import type { WebProject } from './project-files.js';

async function execute(cwd: string, command: string[]): Promise<void> {
  const [program, ...args] = command;

  await new Promise<void>((resolve, reject) => {
    const child = spawn(program, args, { cwd, stdio: 'inherit', env: { ...process.env, PWD: cwd } });

    child.once('error', reject);
    child.once('close', (code, signal) => {
      if (code === 0) { resolve(); } else { reject(new WorkspaceError('BUILD_FAILED', `构建命令失败（${signal ?? code}），未发布新版本。`)); }
    });
  });
}

async function exists(file: string) {
  return lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') { throw error; }

    return undefined;
  });
}

// Saved claims protect a work while its declaration is being edited or removed.
// Live declarations also cover unpublished works and changes since the last sync.
async function checkOwnership(root: string, workId: string, project: WebProject): Promise<void> {
  const context = await safePath(root, '.artis/context/works.json');

  if (await exists(context)) {
    // The host swaps this entire snapshot atomically, including on unrelated canvas events.
    const works = parseJSON<WorkBaseline[]>(await readFile(context, 'utf8'));

    for (const other of works) {
      if (!other.deleted && other.workId !== workId) { assertProjectOwnership(project, other.workId, other.outputClaims ?? []); }
    }
  }
  for (const name of await readdir(await safePath(root, 'works'))) {
    if (!name.endsWith('.tsx')) { continue; }
    const id = name.slice(0, -4);

    if (id === workId || !workIdPattern.test(id)) { continue; }
    const source = await stableRead(root, 'works/' + name, 2 * 1024 * 1024);
    let claims: string[];

    try {
      claims = outputClaims(declarationItem(source.toString('utf8'), id).extension?.artisWorkspace);
    } catch (error) {
      // Incomplete drafts have no new binding. Keep their last saved claims above.
      if (error instanceof WorkspaceError && ['DECLARATION_INVALID', 'PATH_INVALID', 'DOCUMENT_ROOT'].includes(error.code)) { continue; }
      throw error;
    }
    assertProjectOwnership(project, id, claims);
  }
}

/** Only the explicit CLI runs project code. Watchers and the service validate immutable file lists. */
export async function buildWork(workspace: string, workId: string, command: string[] = ['npm', 'run', 'build']): Promise<void> {
  if (!workId || !workIdPattern.test(workId) || !command[0]) {
    throw new WorkspaceError('BUILD_ARGUMENTS', 'artis-workspace build-work <workId> [-- npm run build]');
  }
  const root = await canonicalRoot(workspace);
  const declaration = 'works/' + workId + '.tsx';
  const bytes = await stableRead(root, declaration, 2 * 1024 * 1024);
  const item = declarationItem(bytes.toString('utf8'), workId);
  const project = webProject(workId, item.extension?.artisWorkspace);

  if (!project) { throw new WorkspaceError('BUILD_ARGUMENTS', '仅声明 sourceRoot 的网页工程需要 build-work。'); }
  await checkOwnership(root, workId, project);
  const { sourceRoot, root: output } = project;
  const receipt = receiptPath(project);
  const include = (file: string) => file === declaration || includeProjectFile(sourceRoot, file);
  const scopes = [declaration, sourceRoot];
  const buildDir = await safePath(root, '.artis/builds');

  await mkdir(buildDir, { recursive: true });
  const stage = await mkdtemp(path.join(buildDir, workId + '-'));
  const previous = path.join(stage, 'previous');
  let keepPrevious = false;

  try {
    const cwd = path.join(stage, sourceRoot);
    const files = await selectedPaths(root, include, scopes);

    if (files.length > 1024) { throw new WorkspaceError('FILE_LIMIT', '工程文件数量超过限制。'); }
    const inputs: SourceFile[] = [];
    let total = 0;

    await mkdir(cwd, { recursive: true });
    for (const file of files) {
      const input = await fileFingerprint(root, file);

      total += input.size;
      if (total > 1024 * 1024 * 1024) { throw new WorkspaceError('BYTE_LIMIT', '工程文件超过 1 GiB。'); }
      inputs.push(input);
      if (file === receipt || file.startsWith(output + '/')) { continue; }
      await cp(await safePath(root, file), path.join(stage, file));
    }
    const modules = await safePath(root, sourceRoot + '/node_modules');

    if ((await exists(modules))?.isDirectory() === true) { await symlink(modules, path.join(cwd, 'node_modules'), 'junction'); }
    await execute(cwd, command);
    // A clean output tree prevents a no-op command from reusing the previous build.
    await safePath(stage, output);
    const artifacts = await selectedPaths(stage, include, [output]);

    if (!artifacts.includes(project.source)) { throw new WorkspaceError('BUILD_ENTRY', '构建没有生成声明的 HTML 入口，请核对构建输出目录。'); }
    const expected = inputs.filter(file => file.path !== receipt && !file.path.startsWith(output + '/'));

    for (const file of artifacts) { expected.push(await fileFingerprint(stage, file)); }
    await verifySources(stage, expected, file => file !== receipt && include(file), scopes);
    const record = buildReceipt(project, expected);

    await atomicWrite(await safePath(stage, receipt), record);
    const plugins = await readPluginCatalog(root);

    if (plugins.length) { await atomicWrite(await safePath(stage, '.artis/plugins/catalog.json'), JSON.stringify(plugins)); }
    const { directory } = await compileWork(stage, 'build', workId);
    const destination = await safePath(root, output);
    // Only hold the OS-backed lock during publication. A killed CLI cannot
    // strand a lock, and the database file must not be unlinked between owners.
    const { DatabaseSync } = await import('node:sqlite');
    const lock = new DatabaseSync(await safePath(root, '.artis/builds/' + workId + '.sqlite'), { timeout: 0 });

    try {
      try { lock.exec('BEGIN EXCLUSIVE'); } catch (error) {
        const { errcode } = error as { errcode?: number };

        if (errcode !== undefined && [5, 6].includes(errcode & 0xff)) {
          throw new WorkspaceError('BUILD_BUSY', '正在发布此作品，请稍后重试。', 409);
        }
        throw error;
      }
      await verifySources(root, inputs, include, scopes);
      await checkOwnership(root, workId, project);
      const stamp = await safePath(root, receipt);

      await mkdir(path.dirname(destination), { recursive: true });
      if (await exists(destination)) {
        await rename(destination, previous);
        keepPrevious = true;
      }
      try {
        await rename(path.join(directory, 'files', output), destination);
        await atomicWrite(stamp, record);
      } catch (error) {
        if (await exists(destination)) { await rename(destination, path.join(stage, 'failed')); }
        if (keepPrevious) { await rename(previous, destination); keepPrevious = false; }
        throw error;
      }
      keepPrevious = false;
    } finally { lock.close(); }
  } finally {
    if (!keepPrevious) { await rm(stage, { recursive: true, force: true }); }
  }
}
