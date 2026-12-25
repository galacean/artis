import { afterEach, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cp, lstat, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { scaffoldWorkspace, workspaceToolDirectory } from '@galacean/artis-workspace/node';

const exec = promisify(execFile);
const roots: string[] = [];

it('moves a creative directory to a different root without host links or stale connections', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'artis-portable-'));

  roots.push(directory);
  const source = path.join(directory, 'projects/P/workspaces/W');
  const target = path.join(directory, 'sandbox/workspace');

  await scaffoldWorkspace(source);
  await mkdir(path.join(source, 'skills/plain'), { recursive: true });
  await writeFile(path.join(source, 'skills/plain/generate.mjs'), "import {writeFile} from 'node:fs/promises';await writeFile('output/result.txt','portable skill result');");
  await writeFile(path.join(source, 'works/result.tsx'), 'export default <Document id="result" src="output/result.txt"/>;');
  await exec(process.execPath, ['skills/plain/generate.mjs'], { cwd: source });
  await writeFile(path.join(source, '.artis/connection.json'), '{"baseUrl":"http://stale","pid":999999}');
  await cp(source, target, { recursive: true, filter: file => !file.startsWith(path.join(source, '.artis')) });
  await scaffoldWorkspace(target);
  await expect(lstat(path.join(target, 'node_modules'))).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await readFile(path.join(target, 'package.json'), 'utf8')).not.toContain('@galacean/artis-workspace');
  await exec(process.execPath, ['skills/plain/generate.mjs'], { cwd: target });
  const result = await exec(path.join(workspaceToolDirectory, 'artis-workspace'), ['check', '--root', target]);

  expect(JSON.parse(result.stdout).status).toBe('ready');
  await expect(lstat(path.join(target, '.artis/connection.json'))).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await readFile(path.join(target, 'output/result.txt'), 'utf8')).toBe('portable skill result');
});

afterEach(async () => { for (const root of roots.splice(0)) { await rm(root, { recursive: true, force: true }); } });
