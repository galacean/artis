import { lstat, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { prepareProjectDirectory, resolveProjectDirectory } from '../../src/storage/project-directory.js';

describe('project directory', () => {
  it('prepares private project storage without creating a Git repository', async () => {
    const dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-project-directory-'));

    try {
      const projectDirectory = resolveProjectDirectory({ projectId: 'project-1' }, dataDirectory);

      expect(projectDirectory).toBe(path.join(dataDirectory, 'projects', 'project-1'));
      await prepareProjectDirectory(projectDirectory);
      expect((await lstat(projectDirectory)).mode & 0o777).toBe(0o700);
      await expect(lstat(path.join(projectDirectory, '.git'))).rejects.toMatchObject({ code: 'ENOENT' });
    } finally {
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });

  it.each(['', '.', '..', '../escape', 'nested/project', '/absolute', 'bad\\segment'])(
    'rejects unsafe projectId %j',
    projectId => {
      expect(() => resolveProjectDirectory({ projectId }, '/tmp/artis-agent-data')).toThrow('projectId must be a safe');
    },
  );
});
