import test from 'node:test';
import assert from 'node:assert/strict';
import { groups, selectPackages, workspaces } from '../release-packages.mjs';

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
