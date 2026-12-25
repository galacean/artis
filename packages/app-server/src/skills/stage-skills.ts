import { randomUUID } from 'node:crypto';
import { cp, lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BUILT_IN_SKILLS_DIRECTORY, hashSkillSnapshotFiles } from './built-in-skills.js';
import type { BuiltInSkillCatalog } from './built-in-skills.js';

const STAGED_SKILLS_DIRECTORY = BUILT_IN_SKILLS_DIRECTORY;
const STAGE_MANIFEST = '.manifest.json';
const stagingTails = new Map<string, Promise<void>>();

export class SkillStageError extends Error {
  constructor (message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'SkillStageError';
  }
}

async function exists (target: string): Promise<boolean> {
  return lstat(target).then(() => true, (error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return false;
    }
    throw error;
  });
}

async function readStagedFiles (directory: string, prefix = '', managedEntries?: ReadonlySet<string>): Promise<Map<string, string>> {
  const files = new Map<string, string>();

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!prefix && entry.name === STAGE_MANIFEST) {
      continue;
    }
    if (!prefix && managedEntries && !managedEntries.has(entry.name)) {
      continue;
    }
    const relativePath = prefix ? path.posix.join(prefix, entry.name) : entry.name;
    const absolutePath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      for (const [nestedPath, content] of await readStagedFiles(absolutePath, relativePath)) {
        files.set(nestedPath, content);
      }
    } else if (entry.isFile()) {
      files.set(relativePath, await readFile(absolutePath, 'utf8'));
    } else {
      throw new SkillStageError('The staged Skill snapshot contains a non-regular file.');
    }
  }

  return files;
}

async function hasCurrentSnapshot (target: string, catalog: BuiltInSkillCatalog): Promise<boolean> {
  try {
    const manifestPath = path.join(target, STAGE_MANIFEST);
    const manifestStat = await lstat(manifestPath);

    if (manifestStat.isSymbolicLink() || !manifestStat.isFile()) {
      return false;
    }
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as { version?: unknown; contentHash?: unknown };

    if (manifest.version !== 1 || manifest.contentHash !== catalog.contentHash) {
      return false;
    }

    const entries = new Set([...catalog.snapshotFiles.keys()].map(name => name.split('/')[0]));

    return hashSkillSnapshotFiles(await readStagedFiles(target, '', entries)) === catalog.contentHash;
  } catch {
    return false;
  }
}

function assertSafeProjectDirectory (projectCwd: string): string {
  const resolved = path.resolve(projectCwd);

  if (!path.isAbsolute(projectCwd) || resolved === path.parse(resolved).root || path.basename(resolved) === '..') {
    throw new SkillStageError('Project cwd is not a safe staging target.');
  }

  return resolved;
}

async function stage (projectCwd: string, catalog: BuiltInSkillCatalog): Promise<void> {
  if (hashSkillSnapshotFiles(catalog.snapshotFiles) !== catalog.contentHash) {
    throw new SkillStageError('The Skill catalog does not match its content hash.');
  }
  const resolvedProjectCwd = assertSafeProjectDirectory(projectCwd);

  await mkdir(resolvedProjectCwd, { recursive: true, mode: 0o700 });
  const agentsDirectory = path.join(resolvedProjectCwd, '.agents');

  if (await exists(agentsDirectory) && !(await lstat(agentsDirectory)).isDirectory()) {
    throw new SkillStageError('The project .agents path must be a real directory.');
  }
  await mkdir(agentsDirectory, { recursive: true, mode: 0o700 });
  const target = path.join(resolvedProjectCwd, STAGED_SKILLS_DIRECTORY);
  const temporary = path.join(resolvedProjectCwd, `${STAGED_SKILLS_DIRECTORY}.stage-${randomUUID()}`);
  const backup = path.join(resolvedProjectCwd, `${STAGED_SKILLS_DIRECTORY}.backup-${randomUUID()}`);
  const managedEntries = new Set([...catalog.snapshotFiles.keys()].map(name => name.split('/')[0]));
  let backedUp = false;

  try {
    if (await exists(target)) {
      const targetStat = await lstat(target);

      if (targetStat.isSymbolicLink() || !targetStat.isDirectory()) {
        throw new SkillStageError(`${target} is reserved for daemon-managed built-in Skills.`);
      }
      if (await hasCurrentSnapshot(target, catalog)) {

        return;
      }
    }
    await mkdir(temporary, { mode: 0o700 });
    if (await exists(target)) {
      const manifestPath = path.join(target, STAGE_MANIFEST);
      const manifestStat = await lstat(manifestPath).catch(() => undefined);
      const manifest = manifestStat?.isFile() && !manifestStat.isSymbolicLink()
        ? await readFile(manifestPath, 'utf8').then(value => JSON.parse(value) as { version?: number; managedEntries?: unknown }).catch(() => undefined)
        : undefined;
      const previousEntries = new Set(Array.isArray(manifest?.managedEntries)
        ? manifest.managedEntries.filter((name): name is string => typeof name === 'string' && !/[\\/]/.test(name) && name !== '.' && name !== '..')
        : []);

      for (const entry of await readdir(target, { withFileTypes: true })) {
        if (entry.name === STAGE_MANIFEST) { continue; }
        if (managedEntries.has(entry.name)) {
          if (manifest?.version !== 1 || !previousEntries.has(entry.name)) {
            throw new SkillStageError(`Built-in Skill name conflicts with an existing entry: ${entry.name}`);
          }
          continue;
        }
        if (!previousEntries.has(entry.name)) {
          // Native discovery is shared with workspace/user Skills. Preserve their bytes and modes.
          await cp(path.join(target, entry.name), path.join(temporary, entry.name), { recursive: true, dereference: false, preserveTimestamps: true });
        }
      }
    }
    for (const [relativePath, content] of catalog.snapshotFiles) {
      if (path.posix.normalize(relativePath) !== relativePath || relativePath.startsWith('/') || relativePath.includes('\0')
        || relativePath === STAGE_MANIFEST || relativePath.split('/').some(part => part === '.' || part === '..')) {
        throw new SkillStageError('The Skill snapshot contains an unsafe file path.');
      }
      const destination = path.resolve(temporary, relativePath);

      if (!destination.startsWith(`${temporary}${path.sep}`)) {
        throw new SkillStageError('The Skill snapshot escapes its staging directory.');
      }
      await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
      await writeFile(destination, content, { flag: 'wx', mode: 0o600 });
    }
    await writeFile(path.join(temporary, STAGE_MANIFEST), JSON.stringify({ version: 1, contentHash: catalog.contentHash, managedEntries: [...managedEntries].sort() }), { flag: 'wx', mode: 0o600 });
    if (await exists(target)) {
      await rename(target, backup);
      backedUp = true;
    }
    await rename(temporary, target);
    if (backedUp) {
      await rm(backup, { recursive: true, force: true });
    }
  } catch (error) {
    await rm(temporary, { recursive: true, force: true }).catch(() => undefined);
    if (backedUp && !await exists(target)) {
      await rename(backup, target).catch(() => undefined);
    }
    throw error instanceof SkillStageError
      ? error
      : new SkillStageError('Built-in Skills could not be staged.', { cause: error });
  }
}

export async function stageBuiltInSkills (projectCwd: string, catalog: BuiltInSkillCatalog): Promise<void> {
  const key = path.resolve(projectCwd);
  const previous = stagingTails.get(key) ?? Promise.resolve();
  const current = previous.then(() => stage(projectCwd, catalog), () => stage(projectCwd, catalog));

  stagingTails.set(key, current);
  try {
    await current;
  } finally {
    if (stagingTails.get(key) === current) {
      stagingTails.delete(key);
    }
  }
}
