import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { version } from '../package.json';

it('runs the compiled CLI through its real bin entrypoint', async () => {
  const { stdout } = await promisify(execFile)(process.execPath, ['bin/artis-connect.mjs', '--version'], {
    cwd: new URL('../', import.meta.url),
  });

  expect(stdout.trim()).toBe(version);
});
