import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

export const groups = {
  'canvas-sdk': ['@galacean/artis', '@galacean/artis-agent-sdk', '@galacean/export-media'],
  'design-sdk': ['@galacean/design-system', '@galacean/design-system-ui', '@galacean/ppt-editor'],
  'document-sdk': ['@galacean/artis-document-renderers'],
  'app-service-sdk': ['@galacean/artis-app-protocol', '@galacean/artis-app-client', '@galacean/artis-app-server', '@galacean/artis-workspace', '@galacean/artis-plugins'],
  cli: ['@galacean/artis-connect'],
};

export function archiveName({ name, version }) {
  return name.replace(/^@/, '').replace('/', '-') + '-' + version + '.tgz';
}

export function workspaces() {
  const list = execFileSync(pnpm, ['-r', 'list', '--depth', '-1', '--json'], { cwd: root, encoding: 'utf8' });

  return JSON.parse(list).map(({ path: directory }) => ({
    ...JSON.parse(readFileSync(path.join(directory, 'package.json'), 'utf8')), directory,
  }));
}

export function checkPackages(packages) {
  const allowed = Object.values(groups).flat();
  const names = new Set(allowed);
  const byName = new Map(packages.map(pkg => [pkg.name, pkg]));

  if (names.size !== allowed.length) throw new Error('Duplicate package in release groups.');
  for (const name of names) {
    if (!byName.has(name)) throw new Error('Missing release package ' + name);
  }
  for (const pkg of packages) {
    if (!names.has(pkg.name)) {
      if (pkg.private !== true) throw new Error('Unlisted package must be private: ' + pkg.name);
      continue;
    }
    if (pkg.private || !pkg.version || pkg.publishConfig?.access !== 'public') throw new Error('Invalid public package: ' + pkg.name);
    for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
      for (const [dep, spec] of Object.entries(pkg[field] ?? {})) {
        if ((byName.has(dep) || spec.startsWith('workspace:')) && !names.has(dep)) {
          throw new Error(pkg.name + ' requires an unpublished package: ' + dep);
        }
        if (/^(file|link):/.test(spec)) throw new Error(pkg.name + ' requires a local path: ' + dep);
      }
    }
  }
  return byName;
}

// Only public runtime dependencies belong in an expanded release scope.
export function selectPackages(packages, { group, filter = [], scope }) {
  if (scope !== undefined && scope !== 'all') {
    if (Object.hasOwn(groups, scope)) group = scope;
    else filter = scope.split(',').map(name => name.trim());
  }
  const byName = checkPackages(packages);
  const selected = new Set();
  const expanded = new Set();
  function add(name, includeDependencies) {
    const pkg = byName.get(name);

    if (!pkg || pkg.private) throw new Error('Unknown or private package: ' + name);
    selected.add(name);
    if (includeDependencies && !expanded.has(name)) {
      expanded.add(name);
      for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
        if (byName.has(dep)) add(dep, true);
      }
    }
  }
  if (group !== undefined && !Object.hasOwn(groups, group)) throw new Error('Unknown release group: ' + group);
  if (group && filter.length) throw new Error('Choose a release group or individual packages.');
  const selectors = group ? groups[group] : filter.length ? filter : Object.values(groups).flat();

  for (const selector of selectors) add(selector.replace(/\.\.\.$/, ''), selector.endsWith('...'));
  if (!selected.size) throw new Error('No packages selected.');

  return [...selected];
}

export const registry = 'https://registry.npmjs.org';

export async function registryPackage(name) {
  const response = await fetch(registry + '/' + name.replace('/', '%2f'), {
    headers: { Accept: 'application/vnd.npm.install-v1+json' },
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error('Cannot check ' + name + ' on npm (HTTP ' + response.status + ').');
  const data = await response.json();
  if (data.name !== name || !data.versions || !data['dist-tags']) throw new Error('Invalid npm metadata for ' + name);
  return data;
}

// pnpm pack supplies the order. Check only versions needed for this selection,
// including exact runtime dependencies that will not be part of the upload.
export async function releasePlan(packages, names, tag, lookup = registryPackage) {
  const local = new Map(packages.map(pkg => [pkg.name, pkg]));
  const metadata = new Map();
  const plan = [];
  async function get(name) {
    if (!metadata.has(name)) metadata.set(name, await lookup(name));
    return metadata.get(name);
  }

  for (const name of names) {
    const pkg = local.get(name);
    const data = await get(name);
    const version = pkg.version;
    const skip = !!data?.versions[version];
    plan.push({ name, version, current: data?.['dist-tags'][tag], firstPublish: !data, skip });
    if (skip) continue;
    if (tag === 'latest' && version.includes('-')) throw new Error('Cannot publish a prerelease to latest: ' + name);
    for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
      if (!local.has(dep) || names.includes(dep)) continue;
      const required = local.get(dep).version;
      if (!(await get(dep))?.versions[required]) {
        throw new Error(name + ' needs ' + dep + '@' + required + '. Include it with ' + name + '...');
      }
    }
  }
  return plan;
}
