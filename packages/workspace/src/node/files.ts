import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, link, lstat, mkdir, open, readdir, rename, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { SourceFile } from '../protocol.js';
import { WorkspaceError } from '../protocol.js';
export function hash(bytes: string | Uint8Array): string { return createHash('sha256').update(bytes).digest('hex'); }
export function relativePath(value: string): string {
  const normalized = value.startsWith('./') ? value.slice(2) : value;

  if (!normalized || normalized.length > 512 || /[\\\0]/.test(normalized) || path.isAbsolute(normalized) || normalized.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new WorkspaceError('PATH_INVALID', `无效的工作区相对路径：${value}`);
  }

  return normalized;
}
export async function safePath(root: string, value: string): Promise<string> {
  const relative = relativePath(value);
  let current = root;

  for (const segment of relative.split('/')) {
    current = path.join(current, segment);
    const info = await lstat(current).catch(() => undefined);

    if (info?.isSymbolicLink()) {
      throw new WorkspaceError('SYMLINK_REJECTED', `不允许资源符号链接：${value}`);
    }
  }

  return current;
}
export async function atomicWrite(file: string, bytes: string | Uint8Array): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;

  try {
    await writeFile(temporary, bytes, { mode: 0o600, flag: 'wx' });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}
export async function stableRead(root: string, relative: string, maxBytes = 64 * 1024 * 1024): Promise<Buffer> {
  const file = await safePath(root, relative);
  const before = await lstat(file, { bigint: true });

  if (!before.isFile() || before.size > BigInt(maxBytes)) {
    throw new WorkspaceError('FILE_INVALID', `文件无效或超过限制：${relative}`);
  }
  const handle = await open(file, 'r');

  try {
    const selected = await handle.stat({ bigint: true });

    if (selected.ino !== before.ino || selected.dev !== before.dev) {
      throw new WorkspaceError('INPUT_CHANGED', `文件正在改变：${relative}`);
    }
    const bytes = await handle.readFile();
    const after = await handle.stat({ bigint: true });
    const current = await lstat(file, { bigint: true });

    if (before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs || before.size !== after.size || current.ino !== after.ino || current.ctimeNs !== after.ctimeNs) {
      throw new WorkspaceError('INPUT_CHANGED', `文件正在改变：${relative}`);
    }

    return bytes;
  } finally {
    await handle.close();
  }
}
const excluded = new Set(['.git', '.artis', '.agents', '.claude', 'node_modules', 'scratch', 'skills', '.env']);

export const authoringSource = (file: string): boolean => /\.(?:tsx?|jsx?|mjs|cjs|json|py|sh|ya?ml|toml|md|txt|lock)$/i.test(file) || file === '.gitignore';
const fingerprints = new Map<string, {
  stamp: string;
  hash: string;
}>();

export async function selectedPaths(root: string, include: (file: string) => boolean, scopes?: string[]): Promise<string[]> {
  const paths: string[] = [];
  const visit = async (directory: string): Promise<void> => {
    for (const entry of (await readdir(path.join(root, directory), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      if (excluded.has(entry.name) || entry.name.startsWith('.') && entry.name !== '.gitignore' || entry.name.endsWith('.tmp')) {
        continue;
      }
      const relative = directory ? `${directory}/${entry.name}` : entry.name;

      if (entry.isDirectory()) {
        await visit(relative);
      } else if (include(relative)) {
        if (!entry.isFile()) {
          throw new WorkspaceError('SYMLINK_REJECTED', `不允许源文件符号链接或特殊文件：${relative}`);
        }
        paths.push(relative);
      }
    }
  };

  if (scopes) {
    // A work only owns its declaration, explicit resources and document roots.
    // Avoid walking unrelated works for every candidate while still detecting
    // additions/removals anywhere inside a selected document root.
    const selected = [...new Set(scopes.map(relativePath))];

    for (const relative of selected.filter(value => !selected.some(other => other !== value && value.startsWith(other + '/')))) {
      if (relative.split('/').some(name => excluded.has(name) || name.startsWith('.') && name !== '.gitignore' || name.endsWith('.tmp'))) { continue; }
      const file = await safePath(root, relative);
      const info = await lstat(file).catch(error => {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return undefined; }
        throw error;
      });

      if (info?.isDirectory()) { await visit(relative); } else if (info && include(relative)) {
        if (!info.isFile()) { throw new WorkspaceError('SYMLINK_REJECTED', `不允许源文件符号链接或特殊文件：${relative}`); }
        paths.push(relative);
      }
    }
  } else { await visit(''); }

  return paths.sort((a, b) => a.localeCompare(b));
}
async function fingerprint(root: string, relative: string, destination?: string): Promise<SourceFile> {
  const file = await safePath(root, relative);
  const before = await lstat(file, { bigint: true });

  if (!before.isFile() || before.size > 512n * 1024n * 1024n) {
    throw new WorkspaceError('FILE_INVALID', `文件无效或超过限制：${relative}`);
  }
  const stamp = `${before.dev}:${before.ino}:${before.size}:${before.mtimeNs}:${before.ctimeNs}`;
  const cached = fingerprints.get(file);
  let selectedHash = cached?.stamp === stamp ? cached.hash : undefined;

  if (destination) {
    await mkdir(path.dirname(destination), { recursive: true });
    // A file can be both an imported module and part of a document directory.
    // Never truncate a stage file that is hard-linked to immutable cached bytes.
    await rm(destination, { force: true });
  }
  if (selectedHash) {
    if (destination) {
      const cachedFile = path.join(root, '.artis/cache/objects', selectedHash);

      if (await lstat(cachedFile).catch(() => undefined)) { await link(cachedFile, destination); } else { await copyFile(file, destination, constants.COPYFILE_FICLONE); }
    }
  } else {
    const source = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
    const digest = createHash('sha256');
    const target = destination ? await open(destination, 'w', 0o600) : undefined;

    try {
      const selected = await source.stat({ bigint: true });

      if (selected.ino !== before.ino || selected.dev !== before.dev) {
        throw new WorkspaceError('INPUT_CHANGED', `文件正在变化：${relative}`);
      }
      const buffer = Buffer.alloc(128 * 1024);
      let total = 0;

      while (true) {
        const { bytesRead } = await source.read(buffer);

        if (!bytesRead) {
          break;
        }
        total += bytesRead;
        if (total > Number(before.size)) {
          throw new WorkspaceError('INPUT_CHANGED', `文件正在增长：${relative}`);
        }
        const chunk = buffer.subarray(0, bytesRead);

        digest.update(chunk);
        await target?.writeFile(chunk);
      }
      selectedHash = digest.digest('hex');
    } finally {
      await source.close();
      await target?.close();
    }
  }
  const after = await lstat(file, { bigint: true });

  if (`${after.dev}:${after.ino}:${after.size}:${after.mtimeNs}:${after.ctimeNs}` !== stamp) {
    throw new WorkspaceError('INPUT_CHANGED', `文件正在变化：${relative}`);
  }
  if (destination) {
    const cachedFile = path.join(root, '.artis/cache/objects', selectedHash);

    await mkdir(path.dirname(cachedFile), { recursive: true });
    await link(destination, cachedFile).catch(error => { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') { throw error; } });
  }
  if (fingerprints.size >= 4096) {
    fingerprints.clear();
  }
  fingerprints.set(file, { stamp, hash: selectedHash });

  return { path: relative, size: Number(before.size), hash: selectedHash };
}
export async function fileFingerprint(root: string, relative: string): Promise<SourceFile> { return fingerprint(root, relativePath(relative)); }
export async function snapshotFiles(root: string, destination: string, files: string[]): Promise<SourceFile[]> {
  return Promise.all([...new Set(files)].sort().map(file => fingerprint(root, relativePath(file), path.join(destination, relativePath(file)))));
}
export async function snapshot(root: string, destination: string, include: (file: string) => boolean = () => true, scopes?: string[]): Promise<SourceFile[]> {
  const files = await selectedPaths(root, include, scopes);

  if (files.length > 1024) {
    throw new WorkspaceError('FILE_LIMIT', '项目超过 1024 个选定文件。');
  }
  const sources: SourceFile[] = [];
  let total = 0;

  for (const file of files) {
    const entry = await fingerprint(root, file, path.join(destination, file));

    total += entry.size;
    if (total > 1024 * 1024 * 1024) {
      throw new WorkspaceError('BYTE_LIMIT', '选定项目快照超过 1 GiB。');
    }
    sources.push(entry);
  }

  return sources;
}
export async function verifySources(root: string, files: SourceFile[], include: (file: string) => boolean = () => true, scopes?: string[]): Promise<void> {
  for (const file of files) {
    if ((await fingerprint(root, file.path)).hash !== file.hash) {
      throw new WorkspaceError('INPUT_CHANGED', `源文件发生变化：${file.path}`);
    }
  }
  const paths = await selectedPaths(root, include, scopes);

  if (JSON.stringify(paths) !== JSON.stringify(files.map(file => file.path).sort((a, b) => a.localeCompare(b)))) {
    throw new WorkspaceError('INPUT_CHANGED', '构建期间文件集合发生变化。');
  }
}
export async function canonicalRoot(root: string): Promise<string> {
  await mkdir(root, { recursive: true });

  return realpath(root);
}
