import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { version } from '../package.json';
import { createLegacyData } from './legacy-data.js';

it('runs the compiled CLI through its real bin entrypoint', async () => {
  const { stdout } = await promisify(execFile)(process.execPath, ['bin/artis-connect.mjs', '--version'], {
    cwd: new URL('../', import.meta.url),
  });

  expect(stdout.trim()).toBe(version);
});

it.each([true, false])('does not prompt on a pipe or archive data (JSON mode %s)', async json => {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-cli-recovery-'));
  const directory = path.join(root, 'data');

  try {
    await createLegacyData(directory);
    const before = await readFile(path.join(directory, 'app.sqlite'));

    await expect(promisify(execFile)(process.execPath,
      ['bin/artis-connect.mjs', '--data-dir', directory, '--no-open', ...(json ? ['--json'] : [])],
      { cwd: new URL('../', import.meta.url), timeout: 15000 },
    )).rejects.toSatisfy((error: { code: number; stdout: string; stderr: string }) => {
      expect(error.code).toBe(1);
      expect(error.stdout).toBe('');
      expect(error.stderr).not.toContain('ARTIS_AGENT_DATA_DIR');
      expect(error.stderr).toContain('--data-dir');
      if (json) {
        expect(JSON.parse(error.stderr.trim().split('\n').at(-1)!)).toMatchObject({
          event: 'error', code: 'ARTIS_RECOVERY_REQUIRED',
        });
      }

      return true;
    });
    expect(await readdir(root)).toEqual(['data']);
    expect(await readFile(path.join(directory, 'app.sqlite'))).toEqual(before);
  } finally { await rm(root, { recursive: true, force: true }); }
}, 20000);
