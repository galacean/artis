import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFile, mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { archiveName, groups, registry, registryPackage, releasePlan, selectPackages, workspaces } from './release-packages.mjs';
import { verifyPackages } from './verify-connect-package.mjs';

const { GITHUB_ACTIONS, GITHUB_REF, GITHUB_SHA, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY, RUNNER_TEMP, RELEASE_MODE, RELEASE_SCOPE, DIST_TAG } = process.env;
const run = (cmd, args, env = process.env) => execFileSync(cmd, args, { stdio: 'inherit', env });
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const gitTag = pkg => pkg.name.slice('@galacean/'.length) + '@' + pkg.version;
const integrity = async file => 'sha512-' + createHash('sha512').update(await readFile(file)).digest('base64');

function npmPublish(file, tag, { dryRun = false } = {}) {
  const args = ['publish', file, '--access', 'public', '--ignore-scripts', '--registry', registry, '--tag', tag];
  if (dryRun) args.push('--dry-run');
  run('npm', args);
}

export function options([mode, ...args]) {
  const actions = mode === 'prepare' || mode === 'upload';
  if (actions && (GITHUB_ACTIONS !== 'true' || process.env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || !GITHUB_SHA)) {
    throw new Error('Use a manually dispatched GitHub workflow.');
  }
  if (!actions && !['list', 'preview', 'publish'].includes(mode)) throw new Error('Expected list, preview or publish.');
  const { values } = parseArgs({ args, options: {
    group: { type: 'string' }, filter: { type: 'string', multiple: true }, tag: { type: 'string' },
  } });
  const tag = actions ? DIST_TAG : values.tag ?? (mode === 'preview' ? 'beta' : undefined);
  if (mode !== 'list' && !['alpha', 'beta', 'latest'].includes(tag)) throw new Error('Choose --tag alpha, beta or latest.');
  return { mode, tag, actions, scope: actions ? RELEASE_SCOPE : undefined, group: values.group, filter: values.filter };
}

export async function buildRelease(packages, pending, directory) {
  // Include build dependencies such as the bundled daemon only in the build.
  const targets = [...pending.keys()];
  if (!targets.length) return [];
  run('pnpm', [...targets.flatMap(name => ['--filter', name + '...']), 'build']);
  const order = await verifyPackages(packages, targets, directory);
  return order.map(name => pending.get(name));
}

async function prepare(packages, names, { tag, sha, directory, publish, actions }) {
  const entries = await releasePlan(packages, names, tag);
  const first = entries.filter(pkg => pkg.firstPublish);
  if (actions && publish && first.length) {
    throw new Error('Use pnpm run publish locally for the first release of ' + first.map(pkg => pkg.name).join(', '));
  }
  const pending = new Map(entries.filter(pkg => !pkg.skip).map(pkg => [pkg.name, pkg]));
  const lines = [
    '## npm · ' + (publish ? 'Publish' : 'Dry Run') + ' · ' + tag, '', 'Commit ' + sha, '',
    '| Order | Package | Current ' + tag + ' | Version | Archive | Git tag | Status |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  const ordered = await buildRelease(packages, pending, directory);
  if (ordered.length) {
    const sdk = pending.get('@galacean/artis');
    if (sdk) {
      if (actions) run('pnpm', ['--filter', sdk.name, 'exec', 'playwright', 'install', '--with-deps', 'chromium']);
      run('pnpm', ['--filter', sdk.name, 'test']);
      run('pnpm', ['--filter', sdk.name, 'verify'], {
        ...process.env, ARTIS_SDK_TARBALL: path.join(directory, archiveName(sdk)),
      });
    }
    for (const [index, pkg] of ordered.entries()) {
      const file = path.join(directory, archiveName(pkg));
      npmPublish(file, tag, { dryRun: true });
      pkg.integrity = await integrity(file);
      const size = Math.ceil((await stat(file)).size / 1024) + ' KiB';
      const status = pkg.firstPublish ? 'First publish (local)' : 'Pending';
      lines.push('| ' + [index + 1, pkg.name, pkg.current ?? '—', pkg.version, size, gitTag(pkg), status].join(' | ') + ' |');
    }
    await writeFile(path.join(directory, 'release.json'), JSON.stringify({ sha, tag, packages: ordered }, null, 2) + '\n');
    if (actions) await appendFile(GITHUB_OUTPUT, 'ready=true\n');
  }
  for (const pkg of entries.filter(pkg => pkg.skip)) {
    lines.push('| ' + ['—', pkg.name, pkg.current ?? '—', pkg.version, '—', '—', 'Already published'].join(' | ') + ' |');
  }
  if (!pending.size) lines.push('', 'All selected versions are already on npm.');
  if (first.length) lines.push('', publish
    ? 'Confirm that your npm account can create the new packages listed above.'
    : 'For first releases, use pnpm run publish locally with the same tag and selection.');
  if (actions && publish && pending.size) lines.push('', 'Review deployments → npm to approve these archives and Git tags.');
  await writeFile(actions ? GITHUB_STEP_SUMMARY : path.join(directory, 'summary.md'), lines.join('\n') + '\n');
  console.info(lines.join('\n'), '\nOutput:', directory);
  return pending.size;
}

async function confirm(scope, tag) {
  const npm = (...args) => execFileSync('npm', args, { encoding: 'utf8' }).trim();
  if (npm('config', 'get', 'dry-run') !== 'false') throw new Error('npm dry-run is enabled. Use publish:dry-run.');
  const account = npm('whoami', '--registry', registry);
  const phrase = 'publish ' + scope + ' ' + tag;
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await terminal.question('Upload to public npm as ' + account + ' and push tags to origin. Type "' + phrase + '" to proceed: ');
    if (answer !== phrase) throw new Error('Cancelled. No uploads or tags.');
  } finally {
    terminal.close();
  }
}

function checkCommit(cwd, sha) {
  if (git(cwd, 'rev-parse', 'HEAD') !== sha || git(cwd, 'status', '--porcelain')) {
    throw new Error('Publish from a clean checkout of the release commit.');
  }
  if (git(cwd, 'ls-remote', '--exit-code', 'origin', 'refs/heads/main').split('\t')[0] !== sha) {
    throw new Error('Start a new release from the current origin/main.');
  }
}

// Check the entire approved batch before uploading. A retry can repair a tag
// only when the registry holds exactly the same tarball.
export async function publish(directory, sha, tag, { cwd = process.cwd(), lookup = registryPackage, upload = npmPublish, summary, allowFirstPublish = false } = {}) {
  const plan = JSON.parse(await readFile(path.join(directory, 'release.json'), 'utf8'));
  if (plan.sha !== sha || plan.tag !== tag) throw new Error('Unexpected release commit or tag.');
  const allowed = new Set(Object.values(groups).flat());
  const refs = new Map(git(cwd, 'ls-remote', '--refs', '--tags', 'origin').split('\n').map(line => line.split('\t').reverse()));
  const local = new Map(git(cwd, 'for-each-ref', '--format=%(refname)%09%(objectname)', 'refs/tags').split('\n').map(line => line.split('\t')));
  const queue = [];
  for (const pkg of plan.packages) {
    const label = gitTag(pkg);
    if (!allowed.delete(pkg.name) || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(pkg.version) || (tag === 'latest' && pkg.version.includes('-'))) {
      throw new Error('Invalid package in release: ' + label);
    }
    const file = path.join(directory, archiveName(pkg));
    if (await integrity(file) !== pkg.integrity) throw new Error('Archive changed: ' + label);
    const ref = 'refs/tags/' + label;
    if ([refs, local].some(map => map.has(ref) && map.get(ref) !== sha)) throw new Error('Conflicting Git tag: ' + label);
    const metadata = await lookup(pkg.name);
    // Only a confirmed local plan may create a package. Recheck the name after confirmation.
    if (pkg.firstPublish && !allowFirstPublish) throw new Error('First releases require local confirmation: ' + label);
    const isNew = metadata === undefined;
    if (isNew !== pkg.firstPublish) throw new Error('Package availability changed. Review a new plan for ' + label);
    const existing = metadata?.versions[pkg.version];
    if (existing && existing.dist?.integrity !== pkg.integrity) throw new Error('Different archive on npm: ' + label);
    queue.push({ file, label, existing, ref });
  }
  checkCommit(cwd, sha);
  for (const { file, label, existing, ref } of queue) {
    if (!existing) await upload(file, tag);
    if (!refs.has(ref)) {
      if (!local.has(ref)) git(cwd, 'tag', '--no-sign', label, sha);
      git(cwd, 'push', '--no-follow-tags', 'origin', sha + ':' + ref);
    }
    console.info('Released', label);
    if (summary) await appendFile(summary, '- Released ' + label + '\n');
  }
}

async function main() {
  if (process.argv.slice(3).includes('--help')) {
    console.info('pnpm run publish:list | publish:dry-run | publish [--group <group> | --filter <package>...] [--tag alpha|beta|latest]');
    console.info('Groups:', Object.keys(groups).join(', '), '\nDefault scope: all. Append ... to a package name to include runtime dependencies.');
    return;
  }
  const args = options(process.argv.slice(2));
  const { mode, tag, group, filter, actions } = args;
  if (mode === 'upload') {
    if (GITHUB_REF !== 'refs/heads/main' || !process.env.ACTIONS_ID_TOKEN_REQUEST_URL || !process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN) {
      throw new Error('Publishing requires a manual run on main with GitHub OIDC.');
    }
    return publish(path.join(RUNNER_TEMP, 'npm-release'), GITHUB_SHA, tag, { summary: GITHUB_STEP_SUMMARY });
  }

  if (mode === 'publish') {
    if (!process.stdin.isTTY || !process.stdout.isTTY || process.env.CI) throw new Error('Local publishing requires an interactive terminal.');
  }
  const packages = workspaces();
  const names = selectPackages(packages, args);
  if (mode === 'list') return console.info(names.join('\n'));

  const sha = actions ? GITHUB_SHA : git('.', 'rev-parse', 'HEAD');
  if (mode === 'publish') checkCommit('.', sha);
  const directory = actions ? path.join(RUNNER_TEMP, 'npm-release') : path.resolve('.artifacts');
  await mkdir(directory, { recursive: true });
  const output = actions ? directory : await mkdtemp(path.join(directory, 'npm-release-'));
  const count = await prepare(packages, names, {
    tag, sha, directory: output, actions, publish: mode === 'publish' || (actions && RELEASE_MODE === 'Publish'),
  });
  if (count && mode === 'publish') {
    await confirm(group ?? filter?.join(',') ?? 'all', tag);
    await publish(output, sha, tag, { allowFirstPublish: true });
  }
}

if (path.resolve(process.argv[1] ?? '') === import.meta.filename) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
