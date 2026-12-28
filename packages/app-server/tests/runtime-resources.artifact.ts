import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { mkdtemp, readFile, readdir, writeFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { copyRuntimeResources } from '../scripts/copy-runtime-resources.mjs';

it('ships the iframe capture resources without loading the browser SDK at runtime', async () => {
  const { captureAssets } = await import('@galacean/artis/capture');
  const directory = path.resolve(import.meta.dirname, '../dist/capture');

  expect(await readFile(path.join(directory, 'bridge.js'))).toEqual(await readFile(captureAssets.bridge));
  expect(await readFile(path.join(directory, 'renderer.mjs'))).toEqual(await readFile(captureAssets.renderer));
});

it('ships the current Skill files and removes obsolete files on a rebuild', async () => {
  const source = path.resolve(import.meta.dirname, '../../../skills');
  const shipped = path.resolve(import.meta.dirname, '../dist/skill-resources');
  const expected = (await readdir(source, { recursive: true })).sort();

  expect((await readdir(shipped, { recursive: true })).sort()).toEqual(expected);
  const output = await mkdtemp(path.join(tmpdir(), 'artis-resources-'));

  try {
    await copyRuntimeResources(output);
    const obsolete = path.join(output, 'skill-resources/obsolete-transport.mjs');

    await writeFile(obsolete, 'obsolete');
    await copyRuntimeResources(output);
    await expect(stat(obsolete)).rejects.toMatchObject({ code: 'ENOENT' });
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});

it('exposes the documented extension points without exposing internal storage or runtime files', async () => {
  const script = `
    import assert from 'node:assert/strict';
    for (const [entry, symbol] of [
      ['runtime', 'nativeSession'], ['tools', 'createHostToolRegistry'],
      ['workspace', 'resolveWorkspaceDirectory'], ['testing', 'InMemoryAgentSessionStore'],
    ]) {
      const api = await import('@galacean/artis-app-server/' + entry);
      assert.equal(typeof api[symbol], 'function');
    }
    for (const path of ['storage/database', 'runtimes/agent-prompt']) {
      await assert.rejects(import('@galacean/artis-app-server/' + path), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
    }
  `;

  await promisify(execFile)(process.execPath, ['--input-type=module', '--eval', script], {
    cwd: new URL('../', import.meta.url),
  });
});
