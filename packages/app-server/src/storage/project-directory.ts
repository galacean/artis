import { chmod, lstat, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { resolveAgentDataDirectory } from './data-directory.js';

export type ProjectWorkspaceRef = {
  projectId: string;
}

const PROJECT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const preparationTails = new Map<string, Promise<void>>();

export class InvalidProjectIdError extends Error {
  constructor () {
    super('projectId must be a safe, non-empty path segment of at most 128 characters.');
    this.name = 'InvalidProjectIdError';
  }
}

/** @hidden */
export function assertProjectId (projectId: string): void {
  if (!PROJECT_ID_PATTERN.test(projectId) || projectId === '.' || projectId === '..') {
    throw new InvalidProjectIdError();
  }
}

export function resolveProjectDirectory (ref: ProjectWorkspaceRef, dataDirectory = resolveAgentDataDirectory()): string {
  assertProjectId(ref.projectId);
  const projectsDirectory = path.resolve(dataDirectory, 'projects');
  const projectDirectory = path.resolve(projectsDirectory, ref.projectId);

  if (path.dirname(projectDirectory) !== projectsDirectory) {
    throw new InvalidProjectIdError();
  }

  return projectDirectory;
}

/** Resolve the project's working path under the data directory from the workspace identifier. */
export function resolveWorkspaceDirectory(ref: ProjectWorkspaceRef & { workspaceId: string }, dataDirectory = resolveAgentDataDirectory()): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,118}$/.test(ref.workspaceId)) { throw new InvalidProjectIdError(); }

  return path.join(resolveProjectDirectory(ref, dataDirectory), 'workspaces', ref.workspaceId);
}

async function prepare (projectDirectory: string): Promise<void> {
  await mkdir(path.dirname(projectDirectory), { recursive: true, mode: 0o700 });
  const current = await lstat(projectDirectory).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined;
    }
    throw error;
  });

  if (current?.isSymbolicLink() || current && !current.isDirectory()) {
    throw new Error('The resolved project workspace is not a directory.');
  }
  await mkdir(projectDirectory, { recursive: true, mode: 0o700 });
  await chmod(projectDirectory, 0o700);
}

export async function prepareProjectDirectory (projectDirectory: string): Promise<void> {
  const key = path.resolve(projectDirectory);
  const previous = preparationTails.get(key) ?? Promise.resolve();
  const current = previous.then(() => prepare(key), () => prepare(key));

  preparationTails.set(key, current);
  try {
    await current;
  } finally {
    if (preparationTails.get(key) === current) {
      preparationTails.delete(key);
    }
  }
}
