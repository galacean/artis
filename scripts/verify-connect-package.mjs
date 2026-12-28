import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { archiveName, selectPackages, workspaces } from './release-packages.mjs';

const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
const cli = '@galacean/artis-connect';

// Recursive pack returns the requested archives in dependency order.
export async function verifyPackages(packages, names, destination) {
  assert(names.length, 'No packages selected for verification');
  const directory = await mkdtemp(path.join(tmpdir(), 'artis-packages-'));
  try {
    const args = ['-r', ...names.flatMap(name => ['--filter', name]), 'pack', '--json', '--pack-destination', directory];
    const packed = JSON.parse(execFileSync(pnpm, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));
    const order = [packed].flat().map(pkg => pkg.name);
    assert.deepEqual([...order].sort(), [...names].sort(), 'Unexpected packages from pnpm pack');
    checkArchives(directory, packages, order);
    console.info('Verified package archives:', order.join(', '));
    if (order.includes(cli)) {
      await installCLI(directory, packages, order);
      await checkCLI(directory);
      console.info('Verified the installed CLI, pairing and welcome projects.');
    }

    if (destination) {
      for (const name of order) {
        const file = archiveName(packages.find(pkg => pkg.name === name));
        await copyFile(path.join(directory, file), path.join(destination, file));
      }
    }
    return order;
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}

function checkArchives(directory, packages, order) {
  for (const name of order) {
    const pkg = packages.find(candidate => candidate.name === name);
    const archive = archiveName(pkg);
    const packed = JSON.parse(execFileSync('tar', ['-xOf', archive, 'package/package.json'], { cwd: directory }));

    assert.equal(packed.name, name);
    assert.equal(packed.version, pkg.version);
    const files = new Set(execFileSync('tar', ['-tzf', archive], { cwd: directory, encoding: 'utf8' }).trim().split(/\r?\n/));
    const entries = Object.values(packed.exports ?? {}).flatMap(value => typeof value === 'string' ? [value] : Object.values(value));
    for (const file of ['LICENSE', 'README.md', 'README-zh_CN.md', ...entries, ...Object.values(packed.bin ?? {})]) {
      assert(files.has('package/' + file.replace(/^\.\//, '')), `${name} is missing ${file}`);
    }
    if (name === '@galacean/artis-app-server') {
      assert(files.has('package/dist/examples/catalog.json'), 'Missing built-in example catalog');
      assert(![...files].some(file => file.endsWith('.zip')), 'Unexpected embedded project archive');
    }
    if (name === '@galacean/artis-document-renderers') {
      assert(files.has('package/dist/spreadsheet-worker.js'));
      assert(files.has('package/dist/model-resources.js') && files.has('package/dist/model-licenses.md'));
      assert(!packed.dependencies['@vvfx/resource-detection'], 'Model conversion must ship without its Node tooling.');
      assert(files.has('package/dist/LICENSE.exceljs') && files.has('package/dist/LICENSE.jszip'));
      assert(!packed.dependencies.exceljs, 'The published browser worker should not install ExcelJS Node dependencies.');
    }
    for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
      for (const [dep, spec] of Object.entries(packed[field] ?? {})) {
        assert.doesNotMatch(spec, /^(workspace|catalog|file|link):/);
        const local = packages.find(candidate => candidate.name === dep);
        if (local && field !== 'peerDependencies') {
          // Dependencies outside this batch were checked against npm by releasePlan.
          if (order.includes(dep)) assert(order.indexOf(dep) < order.indexOf(name), dep + ' must precede ' + name);
          assert.equal(spec, local.version);
        }
      }
    }
  }
}

async function installCLI(directory, packages, order) {
  // Use registry versions for CLI dependencies outside the release scope.
  const overrides = {};
  for (const name of selectPackages(packages, { filter: [cli + '...'] })) {
    if (order.includes(name)) overrides[name] = 'file:./' + archiveName(packages.find(pkg => pkg.name === name));
  }
  const consumer = {
    name: 'artis-connect-consumer', private: true, dependencies: { [cli]: overrides[cli] },
    pnpm: { overrides, onlyBuiltDependencies: ['better-sqlite3', 'esbuild'] },
  };
  await writeFile(path.join(directory, 'package.json'), JSON.stringify(consumer));
  execFileSync(pnpm, ['install', '--prod', '--prefer-offline'], { cwd: directory, stdio: 'inherit' });
}

async function checkCLI(directory) {
  const pkg = JSON.parse(await readFile(path.join(directory, 'node_modules', cli, 'package.json'), 'utf8'));
  const bin = path.join(directory, 'node_modules', cli, pkg.bin['artis-connect']);
  const catalog = JSON.parse(await readFile(new URL('../packages/app-server/src/examples/catalog.json', import.meta.url), 'utf8'));
  const initial = catalog.examples.filter(entry => entry.initial);
  // No static site or example file server is running during this check.
  const origin = 'http://localhost:3001';
  const missing = path.join(directory, 'no-agent');
  const child = spawn(process.execPath, [bin, '--json', '--no-open', '--app-url', origin + '/preview/app/', '--data-dir', directory + '/data'], {
    cwd: directory, stdio: ['ignore', 'pipe', 'inherit'], timeout: 120000,
    env: { ...process.env, ARTIS_EXAMPLES_CATALOG_URL: undefined, ARTIS_AGENT_CODEX_PATH: missing, ARTIS_AGENT_AGY_PATH: missing },
  });
  const exited = once(child, 'exit');

  try {
    const lines = createInterface({ input: child.stdout });
    const { value } = await lines[Symbol.asyncIterator]().next();

    assert(value, 'Installed CLI exited before reporting readiness');
    const ready = JSON.parse(value);

    assert.equal(ready.event, 'ready');
    assert.equal(ready.version, pkg.version);
    const fragment = new URLSearchParams(new URL(ready.launchURL).hash.slice(1));
    const response = await fetch(ready.serviceURL + '/v1/connect/pair', {
      method: 'POST', headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ ticket: fragment.get('ticket'), protocolVersion: Number(fragment.get('artis-connect')) }),
      signal: AbortSignal.timeout(5000),
    });

    assert.equal(response.status, 200);
    const session = await response.json();
    const signal = AbortSignal.timeout(100000);
    let state;

    do {
      const projects = await fetch(session.baseURL + '/v1/projects', {
        headers: { origin, authorization: 'Bearer ' + session.accessToken }, signal,
      });
      assert.equal(projects.status, 200);
      state = await projects.json();
      if (state.examplesPending) await delay(100, undefined, { signal });
    } while (state.examplesPending);
    const welcome = state.projects;
    assert.equal(welcome.length, initial.length, 'Fresh installs should include all initial examples');
    assert.equal(new Set(welcome.map(project => project.id)).size, welcome.length);
    for (const project of welcome) {
      assert(project.title.trim() && project.canvasVersion > 0);
      const canvas = await fetch(`${session.baseURL}/v1/projects/${project.id}/canvas`, {
        headers: { origin, authorization: 'Bearer ' + session.accessToken }, signal: AbortSignal.timeout(5000),
      });
      assert.equal(canvas.status, 200);
      assert((await canvas.json()).items.length > 0, 'Missing welcome canvas: ' + project.title);
    }
  } finally {
    child.kill('SIGTERM');
    await exited;
  }
}

if (path.resolve(process.argv[1] ?? '') === import.meta.filename) {
  const packages = workspaces();
  const selection = process.argv.includes('--all-packages') ? {} : { filter: [cli + '...'] };
  await verifyPackages(packages, selectPackages(packages, selection));
}
