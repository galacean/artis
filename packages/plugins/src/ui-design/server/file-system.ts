import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import { assertProjectId } from '@galacean/artis-app-server/plugin';

const projectTails = new Map<string, Promise<unknown>>();
const activeProjectLocks = new AsyncLocalStorage<Set<string>>();

export class UIFileConflictError extends Error {
  readonly code = 'UI_FILE_CONFLICT';

  constructor (message = 'UI data changed since it was read.') {
    super(message);
    this.name = 'UIFileConflictError';
  }
}

export class UIFileFormatError extends Error {
  constructor (message: string) {
    super(message);
    this.name = 'UIFileFormatError';
  }
}

export async function withUIProjectWriteLock<T> (projectId: string, operation: () => Promise<T>): Promise<T> {
  assertProjectId(projectId);
  const key = projectId;

  if (activeProjectLocks.getStore()?.has(key)) {
    return operation();
  }
  const previous = projectTails.get(key) ?? Promise.resolve();
  const run = (): Promise<T> => {
    const locks = new Set(activeProjectLocks.getStore());

    locks.add(key);

    return activeProjectLocks.run(locks, operation);
  };
  const result = previous.then(run, run);

  projectTails.set(key, result);
  try {
    return await result;
  } finally {
    if (projectTails.get(key) === result) {
      projectTails.delete(key);
    }
  }
}

export function resolveSafeUIFile (directory: string, relativePath: string): string {
  const segments = relativePath.split('/');

  if (!relativePath || relativePath.startsWith('/') || relativePath.includes('\\') || segments.some(segment => !segment || segment === '.' || segment === '..')) {
    throw new UIFileFormatError('UI file path must be a safe relative path.');
  }
  const resolved = path.resolve(directory, ...segments);

  if (path.relative(directory, resolved).startsWith('..') || path.isAbsolute(path.relative(directory, resolved))) {
    throw new UIFileFormatError('UI file path escapes its storage directory.');
  }

  return resolved;
}
