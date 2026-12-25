import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import { parseJSON } from '../json.js';
import { WorkspaceError } from '../protocol.js';
import type { WorkspaceConflict, WorkspaceConflictReview, WorkspaceResolution } from '../protocol.js';
import { atomicWrite, fileFingerprint, hash, relativePath, safePath, stableRead } from './files.js';

const maxTextBytes = 2 * 1024 * 1024;

type Review = { conflict: WorkspaceConflict; draftHash: string | null; expiresAt: number };

/** Called in the runtime serial queue. Reviews expire on restart and are never authority. */
export class WorkspaceConflicts {
  private readonly reviews = new Map<string, Review>();
  constructor(private readonly root: string) {}

  async list(): Promise<{ path: string }[]> {
    return (await this.conflicts()).map(({ path }) => ({ path }));
  }

  private async conflicts(): Promise<WorkspaceConflict[]> {
    return parseJSON(await readFile(path.join(this.root, '.artis/context/conflicts.json'), 'utf8').catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return '[]'; }
      throw error;
    }));
  }

  private async text(relative: string): Promise<{ content: string | null; hash: string | null }> {
    try {
      const bytes = await stableRead(this.root, relative, maxTextBytes);

      try { return { content: new TextDecoder('utf-8', { fatal: true }).decode(bytes), hash: hash(bytes) }; } catch { throw new WorkspaceError('CONFLICT_BINARY', '该文件需要下载后人工处理，文本合并工具不能修改二进制文件。'); }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return { content: null, hash: null }; }
      throw error;
    }
  }

  async review(input: string): Promise<WorkspaceConflictReview> {
    const selected = relativePath(input);
    const conflict = (await this.conflicts()).find(value => value.path === selected);

    if (!conflict) { throw new WorkspaceError('CONFLICT_MISSING', '文件没有待处理冲突。', 409); }
    if (!/^(?:works|output)\//.test(selected)) { throw new WorkspaceError('CONFLICT_PATH', '只能合并作品声明和输出文件。'); }
    if (conflict.acceptedHash !== null && conflict.upstreamPath !== `.artis/upstream/${conflict.revision}/${selected}`) { throw new WorkspaceError('CONFLICT_PATH', '冲突上游副本路径无效。'); }
    const draft = await this.text(selected);
    const upstream = conflict.upstreamPath ? await this.text(conflict.upstreamPath) : { content: null, hash: null };

    if (upstream.hash !== conflict.acceptedHash) { throw new WorkspaceError('CONFLICT_CHANGED', '上游副本已变化，请重新查看冲突。', 409); }
    for (const [id, review] of this.reviews) { if (review.expiresAt <= Date.now()) { this.reviews.delete(id); } }
    if (this.reviews.size >= 128) { this.reviews.delete(this.reviews.keys().next().value!); }
    const reviewId = randomUUID();

    this.reviews.set(reviewId, { conflict, draftHash: draft.hash, expiresAt: Date.now() + 15 * 60_000 });

    return { reviewId, path: selected, draft: draft.content, upstream: upstream.content };
  }

  async merge(reviewId: string, content: string | null): Promise<{ path: string; status: 'merged' }> {
    const review = this.reviews.get(reviewId);

    if (!review || review.expiresAt <= Date.now()) { throw new WorkspaceError('CONFLICT_REVIEW_EXPIRED', '冲突查看已失效，请重新查看后合并。', 409); }
    const selected = review.conflict.path;
    const current = (await this.conflicts()).find(value => value.path === selected);
    const draft = await fileFingerprint(this.root, selected).catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return { hash: null }; }
      throw error;
    });

    if (!current || current.acceptedHash !== review.conflict.acceptedHash || current.revision !== review.conflict.revision || draft.hash !== review.draftHash) {
      throw new WorkspaceError('CONFLICT_CHANGED', '草稿或上游在查看后已变化，保留现有文件，请重新查看冲突。', 409);
    }
    if (content !== null && Buffer.byteLength(content) > maxTextBytes) { throw new WorkspaceError('FILE_LIMIT', '合并文本超过 2 MiB。', 413); }
    const file = await safePath(this.root, selected);

    if (content === null) { await rm(file, { force: true }); } else { await atomicWrite(file, content); }
    const resolution: WorkspaceResolution = { path: selected, acceptedHash: current.acceptedHash, draftHash: content === null ? null : hash(content) };
    const resolutionsFile = path.join(this.root, '.artis/resolutions.json');
    const resolutions = parseJSON<WorkspaceResolution[]>(await readFile(resolutionsFile, 'utf8').catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return '[]'; }
      throw error;
    }));

    await atomicWrite(resolutionsFile, JSON.stringify([...resolutions.filter(value => value.path !== selected), resolution]));
    this.reviews.delete(reviewId);

    return { path: selected, status: 'merged' };
  }
}
