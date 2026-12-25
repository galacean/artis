import { afterEach, expect, it } from 'vitest';
import { lstat, mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { scaffoldWorkspace, WorkspaceRetention } from '../src/node/index.js';
import { WorkCompiler } from '../src/node/work-compiler.js';
import { hash } from '../src/node/files.js';
const roots: string[] = [];

afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))); });

it('collects old candidates/cache while protecting baselines, conflicts, transfers, readers and recent results', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-retention-'));

  roots.push(root);
  await scaffoldWorkspace(root);
  await writeFile(path.join(root, 'works/a.tsx'), 'export default <Document id="a" src="output/a.txt"/>;');
  const compiler = new WorkCompiler(root, 'test');
  const candidates = [];
  const now = Date.now();
  const old = new Date(now - 100_000);

  for (let index = 0; index < 6; index++) {
    await writeFile(path.join(root, 'output/a.txt'), `version-${index}`);
    await compiler.scan();
    const generation = compiler.works[0].generation!;

    candidates.push(generation);
    const stamp = new Date(old.getTime() + index * 1000);

    await utimes(path.join(root, '.artis/generations', generation.id), stamp, stamp);
  }
  const retention = new WorkspaceRetention(root, { keepRecentPerWork: 2, gracePeriodMs: 1000 });
  const lease = await retention.acquire(candidates[0].id);
  const obsoleteHash = hash('version-3');
  const releaseReader = retention.hold(obsoleteHash);

  await retention.synchronize('a', candidates[2].id, 'conflict');
  await writeFile(path.join(root, '.artis/context/works.json'), JSON.stringify([{ workId: 'a', hash: candidates[1].id, deleted: false }]));
  await utimes(path.join(root, '.artis/cache/objects', obsoleteHash), old, old);
  await utimes(path.join(root, '.artis/cache/resources', obsoleteHash + '.json'), old, old);
  await mkdir(path.join(root, '.artis/generations/.stage-unfinished'));
  await writeFile(path.join(root, 'scratch/draft.txt'), 'private draft');
  const result = await retention.collect(compiler.works, now);

  expect(result).toMatchObject({ generations: 5, removedGenerations: 1 });
  await expect(lstat(path.join(root, '.artis/generations', candidates[3].id))).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(readFile(path.join(root, '.artis/cache/objects', obsoleteHash), 'utf8')).resolves.toBe('version-3');
  releaseReader();
  retention.release(lease);
  const collected = await retention.collect(compiler.works, now);

  expect(collected.removedGenerations).toBe(1);
  await expect(lstat(path.join(root, '.artis/cache/objects', obsoleteHash))).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(lstat(path.join(root, '.artis/cache/resources', obsoleteHash + '.json'))).rejects.toMatchObject({ code: 'ENOENT' });
  // Conflict protection survives runtime restart, even when the current declaration is invalid.
  await writeFile(path.join(root, 'works/a.tsx'), 'export default <Document');
  await compiler.scan();
  expect(compiler.works[0].status).toBe('invalid');
  await new WorkspaceRetention(root, { keepRecentPerWork: 1, gracePeriodMs: 1000 }).collect(compiler.works, now);
  await expect(lstat(path.join(root, '.artis/generations', candidates[2].id))).resolves.toBeDefined();
  await expect(lstat(path.join(root, '.artis/generations', candidates[5].id))).resolves.toBeDefined();
  await expect(lstat(path.join(root, '.artis/generations/.stage-unfinished'))).resolves.toBeDefined();
  await expect(readFile(path.join(root, 'scratch/draft.txt'), 'utf8')).resolves.toBe('private draft');
  await expect(readFile(path.join(root, 'output/a.txt'), 'utf8')).resolves.toBe('version-5');
  await retention.synchronize('a', candidates[5].id, 'saved');
  await new WorkspaceRetention(root, { keepRecentPerWork: 1, gracePeriodMs: 1000 }).collect(compiler.works, now);
  await expect(lstat(path.join(root, '.artis/generations', candidates[2].id))).rejects.toMatchObject({ code: 'ENOENT' });
});

it('keeps superseded results through the grace period and stops collection on a corrupt manifest', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-retention-grace-'));

  roots.push(root);
  await scaffoldWorkspace(root);
  const compiler = new WorkCompiler(root, 'test');

  await writeFile(path.join(root, 'works/a.tsx'), 'export default <Text id="a" text="first"/>;');
  await compiler.scan();
  const first = compiler.works[0].generation!;

  await writeFile(path.join(root, 'works/a.tsx'), 'export default <Text id="a" text="second"/>;');
  await compiler.scan();
  const retention = new WorkspaceRetention(root, { keepRecentPerWork: 1 });

  expect((await retention.collect(compiler.works)).removedGenerations).toBe(0);
  await writeFile(path.join(root, '.artis/generations', first.id, 'generation.json'), '{incomplete');
  await expect(retention.collect(compiler.works, Date.now() + 48 * 60 * 60 * 1000)).rejects.toThrow();
  await expect(lstat(path.join(root, '.artis/generations', first.id))).resolves.toBeDefined();
});
