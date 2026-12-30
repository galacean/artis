import { execFileSync } from 'node:child_process';
import { readlinkSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { registeredServices } from './instance-registry.mjs';

export const repository = process.cwd();
const inside = (directory, root) => directory === root || directory.startsWith(root + path.sep);
const canonical = directory => { try { return realpathSync(directory); } catch { return path.resolve(directory); } };

export function processes() {
  // ps localizes lstart. LC_ALL overrides LC_TIME, so preserve its character encoding for command paths separately.
  const { LC_ALL, ...env } = process.env;
  if (LC_ALL) env.LC_CTYPE = LC_ALL;
  env.LC_TIME = 'C';
  const output = execFileSync('ps', ['-axo', 'pid=,ppid=,stat=,lstart=,command='], { env, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });

  return output.split('\n').flatMap(line => {
    const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\w+\s+\w+\s+\d+\s+[\d:]+\s+\d+)\s+(.+)$/.exec(line);

    return match && !match[3].includes('Z') ? [{ pid: Number(match[1]), parent: Number(match[2]), started: match[4], command: match[5] }] : [];
  });
}

function workingDirectories(candidates) {
  const directories = new Map();

  if (process.platform === 'linux') {
    for (const entry of candidates) {
      try { directories.set(entry.pid, canonical(readlinkSync(`/proc/${entry.pid}/cwd`))); } catch { /* Process exited. */ }
    }
  } else if (candidates.length) {
    let output;

    try {
      output = execFileSync('lsof', ['-a', '-p', candidates.map(entry => entry.pid).join(','), '-d', 'cwd', '-Fn'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    } catch (error) {
      if (error.code === 'ENOENT') throw new Error('需要 lsof 才能核对服务所属目录。', { cause: error });
      if (error.status !== 1) throw error;
      output = String(error.stdout ?? '');
    }
    let pid;

    for (const line of output.split('\n')) {
      if (line.startsWith('p')) pid = Number(line.slice(1));
      if (line.startsWith('n') && pid) directories.set(pid, canonical(line.slice(1)));
    }
  }

  return directories;
}

function dataDirectoryHolders(candidates) {
  if (!candidates.length) return new Map();
  let output;

  try {
    output = execFileSync('lsof', ['-a', '-p', candidates.map(entry => entry.pid).join(','), '-Fn'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (error) {
    if (error.status !== 1) throw error;
    output = String(error.stdout ?? '');
  }
  const holders = new Map();
  let pid;

  for (const line of output.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    if (!line.startsWith('n') || !pid) continue;
    const file = line.slice(1);

    if (path.basename(file) !== '.daemon-lock.sqlite') continue;
    const directory = canonical(path.dirname(file));

    holders.set(pid, directory);
  }

  return holders;
}

// Match the entrypoint, not an arbitrary argument or script text in "node -e".
export function runsFile({ command }, directory, file) {
  const args = command.replace(/^\S+\s+/, '');
  const relative = path.relative(canonical(directory), canonical(file));
  return [file, canonical(file), relative, './' + relative].some(value =>
    args === value || args.startsWith(value + ' '));
}

/** Match this checkout's services by cwd and command, then include their children. */
export function discoverAppProcesses(root = repository, identify = () => undefined) {
  const entries = processes();
  const candidates = entries.filter(entry => /^\S*(?:node|pnpm|tsx)(?:\s|$)/.test(entry.command));
  const directories = workingDirectories(candidates);
  const checkout = canonical(root);
  const holders = dataDirectoryHolders(candidates.filter(entry => {
    const directory = directories.get(entry.pid);

    return directory && inside(directory, checkout);
  }));
  const byPid = new Map(entries.map(entry => [entry.pid, entry]));
  const selected = new Map();
  const excluded = new Set([process.pid]);
  let ancestor = entries.find(entry => entry.pid === process.ppid);

  while (ancestor) { excluded.add(ancestor.pid); ancestor = entries.find(entry => entry.pid === ancestor.parent); }
  for (const entry of candidates) {
    const directory = directories.get(entry.pid);
    if (!directory || !inside(directory, checkout)) continue;
    const holder = holders.get(entry.pid);
    const label = identify({ ...entry, parentCommand: byPid.get(entry.parent)?.command }, directory, checkout) ?? (holder && inside(holder, checkout) ? 'App Service（持有数据目录）' : undefined);

    if (label && !excluded.has(entry.pid)) selected.set(entry.pid, { ...entry, label, dataDirectory: holders.get(entry.pid) });
  }
  let expanded;

  do {
    expanded = false;
    for (const entry of entries) {
      if (!excluded.has(entry.pid) && !selected.has(entry.pid) && selected.has(entry.parent)) {
        const parent = selected.get(entry.parent);
        selected.set(entry.pid, { ...entry, label: '服务子进程', parentLabel: parent.parentLabel ?? parent.label, dataDirectory: holders.get(entry.pid) });
        expanded = true;
      }
    }
  } while (expanded);

  return [...selected.values()];
}

/** Use the same process ownership as shutdown; an occupied port alone is not an App. */
export function appServiceStatus({ root = repository, identify, ports = [] } = {}) {
  let output;

  try {
    output = execFileSync('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (error) {
    if (error.status !== 1) throw error;
    output = String(error.stdout ?? '');
  }
  const listeners = [];
  let pid;

  for (const line of output.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    const match = line.startsWith('n') ? /:(\d+)$/.exec(line) : undefined;

    if (match && pid) listeners.push({ pid, port: Number(match[1]) });
  }
  const owned = discoverAppProcesses(root, identify);
  const byPid = new Map(owned.map(entry => [entry.pid, entry]));
  const registered = registeredServices(root, owned);
  const directories = workingDirectories(listeners);
  const requested = new Map(ports);
  const result = [];
  for (const { pid, port } of listeners) {
    const owner = byPid.get(pid);
    if (!owner || requested.has(port)) continue;
    const actual = registered.get(port);
    const label = actual?.pid === pid ? actual.label : owner.parentLabel ?? owner.label;
    requested.set(port, label);
  }
  for (const [port, label] of requested) {
    const owners = [...new Set(listeners.filter(listener => listener.port === port).map(listener => listener.pid))]
      .map(pid => {
        const entry = byPid.get(pid);
        return {
          pid, directory: directories.get(pid), owned: Boolean(entry), started: entry?.started,
          role: entry?.parentLabel ?? entry?.label, dataDirectory: entry?.dataDirectory,
        };
      });
    const record = registered.get(port);
    const instance = record && owners.some(item => item.owned && item.pid === record.pid) ? record : undefined;
    const status = !owners.length ? 'stopped' : owners.every(item => item.owned) ? 'running' : 'foreign';
    result.push({ label, port, status, owners, instance });
  }
  for (const entry of owned) {
    if (listeners.some(listener => listener.pid === entry.pid)) continue;
    if (!entry.dataDirectory) continue;
    result.push({ label: entry.label, port: '尚未监听端口', status: 'starting', owners: [{ pid: entry.pid, owned: true }] });
  }
  return result;
}
