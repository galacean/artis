import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { lstat, readFile, readdir, rm } from 'node:fs/promises';
import { parseJSON } from '../json.js';
import { WorkspaceError } from '../protocol.js';
import type { Generation, WorkState, WorkspaceStorageStats } from '../protocol.js';
import { atomicWrite, hash, safePath } from './files.js';

/** Adjust the options for candidate versions and cache cleanup strategies. */
export type WorkspaceRetentionOptions = {
  keepRecentPerWork?: number;
  gracePeriodMs?: number;
  maintenanceIntervalMs?: number;
};
/** The default retention policy for candidate versions and cache. */
export const DEFAULT_WORKSPACE_RETENTION = {
  keepRecentPerWork: 3,
  gracePeriodMs: 24 * 60 * 60 * 1000,
  maintenanceIntervalMs: 60 * 1000,
};
const generationPattern = /^g-[a-f0-9]{32}$/;
const hashPattern = /^[a-f0-9]{64}$/;
const leaseDurationMs = 10 * 60 * 1000;

/** Manage candidate versions and cache under .artis. Operations must be executed in a serial queue during runtime. */
export class WorkspaceRetention {
  readonly policy: typeof DEFAULT_WORKSPACE_RETENTION;
  private leases = new Map<string, { generationId: string; expiresAt: number }>();
  private readers = new Map<string, number>();
  constructor(private readonly root: string, options: WorkspaceRetentionOptions = {}) {
    this.policy = { ...DEFAULT_WORKSPACE_RETENTION, ...options };
    if (!Number.isSafeInteger(this.policy.keepRecentPerWork) || this.policy.keepRecentPerWork < 1
      || !Number.isSafeInteger(this.policy.gracePeriodMs) || this.policy.gracePeriodMs < 0
      || !Number.isSafeInteger(this.policy.maintenanceIntervalMs) || this.policy.maintenanceIntervalMs < 1) {
      throw new WorkspaceError('RETENTION_INVALID', '候选保留数量、宽限期或维护间隔无效。');
    }
  }
  private async generation(id: string): Promise<Generation> {
    if (!generationPattern.test(id)) { throw new WorkspaceError('GENERATION_INVALID', '候选身份无效。'); }
    const file = await safePath(this.root, `.artis/generations/${id}/generation.json`);
    const generation = parseJSON<Generation>(await readFile(file, 'utf8'));

    if (generation.id !== id || typeof generation.workId !== 'string'
      || !Array.isArray(generation.sources) || !Array.isArray(generation.resources)
      || [...generation.sources, ...generation.resources].some(file => !file || !hashPattern.test(file.hash))
      || generation.resources.some(file => typeof file.mediaType !== 'string')) {
      throw new WorkspaceError('GENERATION_INVALID', '候选清单无效，停止回收。');
    }

    return generation;
  }
  async acquire(generationId: string): Promise<string> {
    await this.generation(generationId);
    const leaseId = randomUUID();

    this.leases.set(leaseId, { generationId, expiresAt: Date.now() + leaseDurationMs });

    return leaseId;
  }
  renew(leaseId: string): void {
    const lease = this.leases.get(leaseId);

    if (!lease || lease.expiresAt <= Date.now()) { throw new WorkspaceError('LEASE_EXPIRED', '候选传输租约已失效，请重新获取候选。', 409); }
    lease.expiresAt = Date.now() + leaseDurationMs;
  }
  release(leaseId: string): void { this.leases.delete(leaseId); }
  hold(key: string): () => void {
    this.readers.set(key, (this.readers.get(key) ?? 0) + 1);
    let released = false;

    return () => {
      if (released) { return; }
      released = true;
      const count = (this.readers.get(key) ?? 1) - 1;

      if (count) { this.readers.set(key, count); } else { this.readers.delete(key); }
    };
  }
  async synchronize(workId: string, generationId: string, status: 'saved' | 'conflict'): Promise<void> {
    const file = await safePath(this.root, '.artis/retention.json');
    const entries = parseJSON<{ workId: string; generationId: string }[]>(await readFile(file, 'utf8').catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return '[]'; }
      throw error;
    }));
    const generation = await this.generation(generationId);

    if (generation.workId !== workId) { throw new WorkspaceError('GENERATION_INVALID', '候选不属于这件作品。'); }
    const next = status === 'saved' ? entries.filter(entry => entry.workId !== workId) : entries;

    if (status === 'conflict' && !next.some(entry => entry.generationId === generationId)) { next.push({ workId, generationId }); }
    await atomicWrite(file, JSON.stringify(next));
  }
  async collect(works: WorkState[], now = Date.now()): Promise<WorkspaceStorageStats> {
    const protectedIds = new Set(works.flatMap(work => work.generation ? [work.generation.id] : []));
    const baselines = await readFile(await safePath(this.root, '.artis/context/works.json'), 'utf8').catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return '[]'; }
      throw error;
    });

    for (const entry of parseJSON<{ hash: string }[]>(baselines)) { protectedIds.add(entry.hash); }
    const conflicts = await readFile(await safePath(this.root, '.artis/retention.json'), 'utf8').catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return '[]'; }
      throw error;
    });

    for (const entry of parseJSON<{ generationId: string }[]>(conflicts)) { protectedIds.add(entry.generationId); }
    for (const [id, lease] of this.leases) {
      if (lease.expiresAt > now) { protectedIds.add(lease.generationId); } else { this.leases.delete(id); }
    }
    for (const key of this.readers.keys()) { if (generationPattern.test(key)) { protectedIds.add(key); } }
    const directory = await safePath(this.root, '.artis/generations');
    const entries = await readdir(directory, { withFileTypes: true }).catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return []; }
      throw error;
    });
    const candidates: { generation: Generation; modifiedAt: number }[] = [];

    // Read/validate the complete set before deleting anything; corrupt manifests fail closed.
    for (const entry of entries) {
      if (!entry.isDirectory() || !generationPattern.test(entry.name)) { continue; }
      const generation = await this.generation(entry.name);
      const info = await lstat(path.join(directory, entry.name));

      candidates.push({ generation, modifiedAt: info.mtimeMs });
    }
    candidates.sort((a, b) => b.modifiedAt - a.modifiedAt || b.generation.id.localeCompare(a.generation.id));
    const recent = new Map<string, number>();
    const hashes = new Set<string>([...this.readers.keys()].filter(key => hashPattern.test(key)));
    const posters = new Set<string>();
    let removedGenerations = 0;

    for (const { generation, modifiedAt } of candidates) {
      const count = (recent.get(generation.workId) ?? 0) + 1;

      recent.set(generation.workId, count);
      if (!protectedIds.has(generation.id) && count > this.policy.keepRecentPerWork && now - modifiedAt >= this.policy.gracePeriodMs) {
        await rm(path.join(directory, generation.id), { recursive: true });
        removedGenerations++;
        continue;
      }
      for (const file of [...generation.sources, ...generation.resources]) { hashes.add(file.hash); }
      for (const file of generation.resources) {
        if (file.mediaType.startsWith('video/')) { posters.add(hash(`${file.hash}:poster:v1`) + '.png'); }
      }
    }
    let cacheObjects = 0;
    let cacheBytes = 0;
    let removedCacheFiles = 0;

    for (const kind of ['objects', 'resources', 'posters']) {
      const cache = await safePath(this.root, `.artis/cache/${kind}`);
      const files = await readdir(cache, { withFileTypes: true }).catch(error => {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return []; }
        throw error;
      });

      for (const entry of files) {
        if (!entry.isFile()) { continue; }
        const identity = kind === 'objects' ? entry.name : kind === 'resources' ? entry.name.replace(/\.json$/, '') : entry.name.replace(/\.png$/, '');

        if (!hashPattern.test(identity)) { continue; }
        const file = path.join(cache, entry.name);
        const info = await lstat(file);
        const used = kind === 'posters' ? posters.has(entry.name) : hashes.has(identity);

        // Hard links may also belong to an in-progress standalone CLI snapshot.
        if (!used && info.nlink <= 1 && now - info.mtimeMs >= this.policy.gracePeriodMs) {
          await rm(file);
          removedCacheFiles++;
        } else if (kind === 'objects') {
          cacheObjects++;
          cacheBytes += info.size;
        }
      }
    }

    return { checkedAt: new Date(now).toISOString(), generations: candidates.length - removedGenerations, cacheObjects, cacheBytes, removedGenerations, removedCacheFiles };
  }
}
