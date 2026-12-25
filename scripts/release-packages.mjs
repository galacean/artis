import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

export const groups = {
  'canvas-sdk': ['@galacean/artis', '@galacean/artis-agent-sdk', '@galacean/export-media'],
  'design-sdk': ['@galacean/design-system', '@galacean/design-system-ui', '@galacean/ppt-editor'],
  'document-sdk': ['@galacean/artis-document-renderers'],
  'app-service-sdk': ['@galacean/artis-app-protocol', '@galacean/artis-app-client', '@galacean/artis-app-server', '@galacean/artis-workspace', '@galacean/artis-plugins'],
  cli: ['@galacean/artis-connect'],
};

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

// Resolve selectors to literal names so pnpm never publishes a private build dependency.
export function selectPackages(packages, { group, filter = [] }) {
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
  if (group && filter.length) throw new Error('Use either --group or --filter.');
  const selectors = group ? groups[group] : filter.length ? filter : Object.values(groups).flat();

  for (const selector of selectors) add(selector.replace(/\.\.\.$/, ''), selector.endsWith('...'));
  if (!selected.size) throw new Error('No packages selected.');

  return [...selected];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    group: { type: 'string' }, filter: { type: 'string', multiple: true }, tag: { type: 'string' },
    publish: { type: 'boolean' }, list: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, 'no-git-checks': { type: 'boolean' },
  } });
  const names = selectPackages(workspaces(), values);

  console.info(names.join('\n'));
  if (!values.list && (values.publish || values['dry-run'])) {
    execFileSync(pnpm, [
      '-r', ...names.flatMap(name => ['--filter', name]), 'publish',
      ...(values.tag ? ['--tag', values.tag] : []),
      ...(values['dry-run'] ? ['--dry-run', '--report-summary'] : []),
      ...(values['no-git-checks'] ? ['--no-git-checks'] : []),
    ], { cwd: root, stdio: 'inherit' });
  }
}
