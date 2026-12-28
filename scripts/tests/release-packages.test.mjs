import test from 'node:test';
import assert from 'node:assert/strict';
import { groups, releasePlan, selectPackages, workspaces } from '../release-packages.mjs';

const packages = workspaces();

test('publishes only listed products, keeping deployment and development workspaces private', () => {
  const all = selectPackages(packages, {});

  assert.equal(all.length, 13);
  assert.deepEqual(selectPackages(packages, { group: 'document-sdk' }), ['@galacean/artis-document-renderers']);
  assert.deepEqual(selectPackages(packages, { group: 'cli' }), ['@galacean/artis-connect']);
  for (const pkg of packages.filter(pkg => pkg.private)) {
    assert.throws(() => selectPackages(packages, { filter: [pkg.name] }), /private/);
  }
  assert.throws(() => selectPackages(packages, { group: 'unknown' }), /Unknown/);
  assert.throws(() => selectPackages(packages, { filter: ['*'] }), /Unknown/);
  assert.throws(() => selectPackages([...packages, { name: 'accidental-public-package' }], {}), /must be private/);
});

test('Connect pulls in the public service dependencies without the browser SDK or daemon', () => {
  const cli = selectPackages(packages, { filter: ['@galacean/artis-connect...'] });

  assert.deepEqual(cli.sort(), [
    '@galacean/artis-connect', '@galacean/artis-app-server', '@galacean/artis-app-protocol',
    '@galacean/artis-agent-sdk', '@galacean/artis-workspace', '@galacean/design-system', '@galacean/artis-plugins',
  ].sort());
  const leaked = packages.map(pkg => pkg.name === groups.cli[0]
    ? { ...pkg, dependencies: { ...pkg.dependencies, '@galacean/artis-agent-daemon': 'workspace:*' } }
    : pkg);

  assert.throws(() => selectPackages(leaked, {}), /unpublished/);
});

test('workflow selections use the same groups and filters as the CLI', () => {
  const select = scope => selectPackages(packages, { scope });
  assert.equal(select('all').length, 13);
  assert.deepEqual(select('cli'), groups.cli);
  assert.deepEqual(select('@galacean/artis, @galacean/export-media'), ['@galacean/artis', '@galacean/export-media']);
  assert.deepEqual(select('@galacean/artis-connect...'), selectPackages(packages, { filter: ['@galacean/artis-connect...'] }));
  for (const scope of ['', 'all,cli', '--publish', '*', '@galacean/artis-agent-daemon']) assert.throws(() => select(scope));
});

const sdk = { name: 'sdk', version: '1.0.0-beta.1' };
const cli = { name: 'cli', version: '1.0.1', dependencies: { sdk: 'workspace:*' } };
const missing = async () => undefined;

test('the shared plan marks first releases, blocks missing dependencies and protects latest', async () => {
  const all = [cli, sdk];
  const first = await releasePlan(all, ['cli', 'sdk'], 'beta', missing);
  assert(first.every(pkg => pkg.firstPublish && !pkg.skip));
  await assert.rejects(releasePlan(all, ['cli'], 'beta', missing), /sdk@1.0.0-beta.1/);
  await assert.rejects(releasePlan(all, ['sdk'], 'latest', missing), /prerelease/);
  await assert.rejects(releasePlan(all, ['cli'], 'beta', async () => { throw new Error('offline'); }), /offline/);
});

test('skip published versions even if the requested channel points elsewhere', async () => {
  const lookup = async name => name === 'sdk'
    ? { versions: { [sdk.version]: {} }, 'dist-tags': { beta: '0.9.0' } }
    : { versions: { '1.0.0': {} }, 'dist-tags': { beta: '1.0.0' } };
  const [app, dependency] = await releasePlan([cli, sdk], ['cli', 'sdk'], 'beta', lookup);
  assert.equal(app.skip, false);
  assert.equal(dependency.skip, true);
  assert.equal(dependency.current, '0.9.0');
  assert.deepEqual(await releasePlan([cli, sdk], ['cli'], 'beta', lookup), [app]);
});
