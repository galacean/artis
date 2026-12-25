import { randomUUID, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const folder = root => path.join(root, '.aa', 'services');
export function directoryID(directory) {
  return createHash('sha256').update(realpathSync(directory)).digest('hex');
}

// Store only non-secret hints. A record never grants the right to signal a PID.
export function registerService(root, spec, owner) {
  const { label, port, fingerprint, targetPort, instanceId } = spec;
  const dataID = owner.dataDirectory ? directoryID(owner.dataDirectory) : undefined;
  const record = { label, port, requestedPort: spec.requestedPort, pid: owner.pid, started: owner.started, dataID, targetPort, fingerprint, instanceId };
  const directory = folder(root);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = path.join(directory, randomUUID());
  try {
    writeFileSync(temporary, JSON.stringify(record) + '\n', { mode: 0o600 });
    renameSync(temporary, path.join(directory, `${port}.json`));
  } finally { rmSync(temporary, { force: true }); }
}

export function registeredServices(root, processes, prune = false) {
  const directory = folder(root);
  const result = new Map();
  let names;
  try { names = readdirSync(directory); } catch (error) {
    if (error.code === 'ENOENT') return result;
    throw error;
  }
  const active = new Map(processes.map(entry => [entry.pid, entry.started]));
  for (const name of names) {
    if (!/^\d+\.json$/.test(name)) continue;
    const file = path.join(directory, name);
    let record;
    try { record = JSON.parse(readFileSync(file, 'utf8')); } catch { continue; }
    if (!record || name !== `${record.port}.json` || typeof record.label !== 'string' || !Number.isInteger(record.pid)
        || typeof record.started !== 'string') continue;
    if (active.get(record.pid) === record.started) result.set(record.port, record);
    else if (prune) rmSync(file, { force: true });
  }
  return result;
}
