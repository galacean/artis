import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildRelease, options, publish } from '../npm-release.mjs';
import { archiveName } from '../release-packages.mjs';

test('a scoped release builds its dependencies but packs only the pending package', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-pack-scope-'));
  const cwd = process.cwd();
  t.after(async () => {
    process.chdir(cwd);
    await rm(root, { recursive: true, force: true });
  });
  const packages = [
    { name: 'library', dependencies: { runtime: 'workspace:*' }, devDependencies: { compiler: 'workspace:*' } },
    { name: 'runtime' }, { name: 'compiler', private: true }, { name: 'unrelated' },
  ].map(pkg => ({ ...pkg, version: '1.0.0' }));
  const out = path.join(root, 'out');
  await mkdir(out);
  await writeFile(path.join(root, 'pnpm-workspace.yaml'), 'packages: ["packages/*"]\n');
  await writeFile(path.join(root, 'package.json'), '{"private":true}');
  for (const pkg of packages) {
    const dir = path.join(root, 'packages', pkg.name);
    await mkdir(dir, { recursive: true });
    const build = `node -e "require('node:fs').writeFileSync('../../out/${pkg.name}', '')"`;
    await writeFile(path.join(dir, 'package.json'), JSON.stringify({ ...pkg, scripts: { build } }));
    for (const file of ['LICENSE', 'README.md', 'README-zh_CN.md']) await writeFile(path.join(dir, file), file);
  }
  process.chdir(root);
  execFileSync('pnpm', ['install', '--offline', '--ignore-scripts', '--no-frozen-lockfile']);
  const [library] = packages;
  assert.deepEqual(await buildRelease(packages, new Map(), out), []);
  assert.deepEqual(await readdir(out), []);
  assert.deepEqual(await buildRelease(packages, new Map([[library.name, library]]), out), [library]);
  assert.deepEqual((await readdir(out)).sort(), ['compiler', 'library', archiveName(library), 'runtime']);
});

test('local uploads require a channel and an interactive terminal', () => {
  assert.equal(options(['preview']).tag, 'beta');
  assert.throws(() => options(['publish']), /--tag/);
  assert.throws(() => options(['publish', '--tag', 'other']), /--tag/);
  assert.throws(() => options(['publish', '--tag', 'latest', '--yes']), /Unknown option/);
  const result = spawnSync(process.execPath, ['scripts/npm-release.mjs', 'publish', '--tag', 'beta'], {
    cwd: path.join(import.meta.dirname, '../..'), encoding: 'utf8', input: 'publish all beta\n',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /interactive terminal/);
});

async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'artis-release-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const cwd = path.join(directory, 'source');
  await mkdir(cwd);
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git('init', '--quiet', '-b', 'main');
  git('config', 'user.name', 'test');
  git('config', 'user.email', 'test@example.invalid');
  const commit = () => git('commit', '--allow-empty', '--no-gpg-sign', '-m', 'test');
  commit();
  git('clone', '--quiet', '--bare', '.', '../remote.git');
  git('remote', 'add', 'origin', '../remote.git');
  const sha = git('rev-parse', 'HEAD');
  const packages = [];
  const uploads = [];
  const registry = new Map();
  for (const name of ['@galacean/artis', '@galacean/artis-agent-sdk']) {
    const pkg = { name, version: '1.2.3', firstPublish: false, integrity: 'sha512-' + createHash('sha512').update(name).digest('base64') };
    await writeFile(path.join(directory, archiveName(pkg)), name);
    packages.push(pkg);
    registry.set(name, { versions: {} });
  }
  const plan = { sha, tag: 'beta', packages };
  const summary = path.join(directory, 'summary.md');
  const run = async ({ upload = (file, tag) => uploads.push([path.basename(file), tag]), allowFirstPublish = false } = {}) => {
    await writeFile(path.join(directory, 'release.json'), JSON.stringify(plan));
    await publish(directory, sha, 'beta', { cwd, lookup: name => registry.get(name), upload, allowFirstPublish, summary });
  };
  return { git, commit, run, cwd, sha, uploads, plan, registry, directory, summary };
}

test('publishing a batch preserves local and remote Git tags and uses the requested npm channel', async t => {
  const { git, run, sha, uploads, plan, summary } = await fixture(t);
  git('tag', '--no-sign', '1.2.3');
  git('push', '--quiet', 'origin', 'refs/tags/1.2.3');
  git('tag', '--no-sign', 'local-only');

  await run();

  assert.deepEqual(uploads, plan.packages.map(pkg => [archiveName(pkg), 'beta']));
  assert.equal(git('tag'), '1.2.3\nlocal-only');
  assert.equal(git('ls-remote', '--tags', 'origin'), sha + '\trefs/tags/1.2.3');
  assert.equal(await readFile(summary, 'utf8'), '- Published @galacean/artis@1.2.3\n- Published @galacean/artis-agent-sdk@1.2.3\n');
});

test('only a confirmed local batch can mix updates and new packages', async t => {
  const { git, run, plan, registry, uploads } = await fixture(t);
  const second = plan.packages[1];
  second.firstPublish = true;
  registry.delete(second.name);
  await assert.rejects(run(), /local confirmation/);
  assert.deepEqual(uploads, []);
  assert.equal(git('tag'), '');

  await run({ allowFirstPublish: true });
  assert.deepEqual(uploads, plan.packages.map(pkg => [archiveName(pkg), 'beta']));
  assert.equal(git('tag'), '');
  assert.equal(git('ls-remote', '--tags', 'origin'), '');
});

test('a change in package availability after preview stops the entire local batch', async t => {
  const { run, plan, registry, uploads } = await fixture(t);
  const second = plan.packages[1];
  second.firstPublish = true;
  await assert.rejects(run({ allowFirstPublish: true }), /availability changed/);
  second.firstPublish = false;
  registry.delete(second.name);
  await assert.rejects(run({ allowFirstPublish: true }), /availability changed/);
  assert.deepEqual(uploads, []);
});

test('retrying a partial release skips identical uploads without creating Git tags', async t => {
  const { git, run, plan, registry, uploads, summary } = await fixture(t);
  const [first, second] = plan.packages;
  await assert.rejects(run({ upload(file) {
    if (path.basename(file) === archiveName(second)) throw new Error('npm failed');
    registry.get(first.name).versions[first.version] = { dist: { integrity: first.integrity } };
  } }), /npm failed/);
  assert.equal(git('tag'), '');
  await run();
  assert.deepEqual(uploads, [[archiveName(second), 'beta']]);
  assert.match(await readFile(summary, 'utf8'), /Already published @galacean\/artis@1\.2\.3/);
  assert.equal(git('tag'), '');
  assert.equal(git('ls-remote', '--tags', 'origin'), '');
});

test('check the complete batch before uploading any package', async t => {
  const { git, commit, run, cwd, sha, plan, registry, uploads, directory } = await fixture(t);
  const second = plan.packages[1];
  plan.tag = 'latest';
  await assert.rejects(run(), /Unexpected release/);
  plan.tag = 'beta';
  await writeFile(path.join(cwd, 'draft.txt'), 'draft');
  await assert.rejects(run(), /clean checkout/);
  git('add', 'draft.txt');
  commit();
  git('switch', '--quiet', '--detach', sha);
  git('push', '--quiet', 'origin', 'main');
  await assert.rejects(run(), /origin\/main/);
  registry.get(second.name).versions[second.version] = { dist: { integrity: 'other' } };
  await assert.rejects(run(), /Different archive/);
  registry.delete(second.name);
  await assert.rejects(run(), /availability changed/);
  await writeFile(path.join(directory, archiveName(second)), 'modified');
  await assert.rejects(run(), /Archive changed/);
  assert.deepEqual(uploads, []);
});
