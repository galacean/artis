import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { scaffoldWorkspace, startWorkspaceRuntime } from '../src/node/index.js';
import { WorkspaceClient } from '../src/client.js';
import { hash } from '../src/node/files.js';

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => { for (const cleanup of cleanups.splice(0)) { await cleanup(); } });

async function fixture(draft: string | Uint8Array = 'draft', upstream: string | null = 'upstream') {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-conflict-'));

  await scaffoldWorkspace(root);
  await writeFile(path.join(root, 'output/note.txt'), draft);
  await mkdir(path.join(root, '.artis/upstream/2/output'), { recursive: true });
  if (upstream !== null) { await writeFile(path.join(root, '.artis/upstream/2/output/note.txt'), upstream); }
  const runtime = await startWorkspaceRuntime({ root, workspaceId: 'conflict-test' });

  cleanups.push(async () => { await runtime.close(); await rm(root, { recursive: true, force: true }); });
  const client = new WorkspaceClient({ baseUrl: runtime.url, token: runtime.token });
  const conflict = { path: 'output/note.txt', revision: 2, acceptedHash: upstream === null ? null : hash(upstream), ...(upstream === null ? {} : { upstreamPath: '.artis/upstream/2/output/note.txt' }) };

  await client.updateContext({ conflicts: [conflict], resources: [{ path: 'references/input.txt', privateMetadata: 'hidden' }], works: [{ workId: 'note', deleted: false }] });

  return { root, client, conflict, runtime };
}

describe('workspace conflict review over HTTP', () => {
  it('returns authoring context and merges only the draft/upstream versions actually reviewed', async () => {
    const { root, client } = await fixture();

    expect(await client.authoringContext()).toMatchObject({ inputs: [{ path: 'references/input.txt' }], conflicts: [{ path: 'output/note.txt' }] });
    const review = await client.reviewConflict('output/note.txt');

    expect(review).toMatchObject({ draft: 'draft', upstream: 'upstream' });
    await expect(client.mergeConflict(review.reviewId, 'merged')).resolves.toMatchObject({ status: 'merged' });
    expect(await readFile(path.join(root, 'output/note.txt'), 'utf8')).toBe('merged');
    expect(JSON.parse(await readFile(path.join(root, '.artis/resolutions.json'), 'utf8'))).toEqual([{ path: 'output/note.txt', acceptedHash: hash('upstream'), draftHash: hash('merged') }]);
    await expect(client.mergeConflict(review.reviewId, 'replayed')).rejects.toMatchObject({ code: 'CONFLICT_REVIEW_EXPIRED' });
  });

  it('preserves a draft changed after review and rejects a new upstream revision', async () => {
    const { root, client, conflict } = await fixture();
    const staleDraft = await client.reviewConflict('output/note.txt');

    await writeFile(path.join(root, 'output/note.txt'), 'new draft');
    await expect(client.mergeConflict(staleDraft.reviewId, 'must not overwrite')).rejects.toMatchObject({ code: 'CONFLICT_CHANGED' });
    expect(await readFile(path.join(root, 'output/note.txt'), 'utf8')).toBe('new draft');
    const staleUpstream = await client.reviewConflict('output/note.txt');

    await client.updateContext({ conflicts: [{ ...conflict, revision: 3 }] });
    await expect(client.mergeConflict(staleUpstream.reviewId, 'must not overwrite')).rejects.toMatchObject({ code: 'CONFLICT_CHANGED' });
    expect(await readFile(path.join(root, 'output/note.txt'), 'utf8')).toBe('new draft');
  });

  it('supports an upstream deletion and an explicitly accepted file deletion', async () => {
    const { root, client } = await fixture('draft', null);
    const review = await client.reviewConflict('output/note.txt');

    expect(review.upstream).toBeNull();
    await client.mergeConflict(review.reviewId, null);
    await expect(readFile(path.join(root, 'output/note.txt'))).rejects.toMatchObject({ code: 'ENOENT' });
    expect(JSON.parse(await readFile(path.join(root, '.artis/resolutions.json'), 'utf8'))).toEqual([{ path: 'output/note.txt', acceptedHash: null, draftHash: null }]);
  });

  it('rejects binary data and unknown reviews', async () => {
    const { client } = await fixture(Uint8Array.from([0xff, 0xfe, 0xfd]));

    await expect(client.reviewConflict('output/note.txt')).rejects.toMatchObject({ code: 'CONFLICT_BINARY' });
    await expect(client.mergeConflict('unknown-review', 'text')).rejects.toMatchObject({ code: 'CONFLICT_REVIEW_EXPIRED' });
  });

  it('invalidates outstanding reviews when the workspace runtime restarts', async () => {
    const { root, client, runtime } = await fixture();
    const review = await client.reviewConflict('output/note.txt');

    await runtime.close();
    const restarted = await startWorkspaceRuntime({ root, workspaceId: 'conflict-test' });

    cleanups.unshift(async () => restarted.close());
    const next = new WorkspaceClient({ baseUrl: restarted.url, token: restarted.token });

    await expect(next.mergeConflict(review.reviewId, 'lost review')).rejects.toMatchObject({ code: 'CONFLICT_REVIEW_EXPIRED' });
    expect(await readFile(path.join(root, 'output/note.txt'), 'utf8')).toBe('draft');
  });
});
