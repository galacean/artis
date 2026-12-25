import { afterEach, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WORKSPACE_PROTOCOL_VERSION } from '@galacean/artis-workspace';
import type { Generation, WorkState } from '@galacean/artis-workspace';
import { parseAgentRunEventPayload } from '@galacean/artis-app-protocol';
import { AgentDatabase } from '../src/storage/database.js';
import { RunWorkResults } from '../src/workspaces/run-work-results.js';

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => { for (const cleanup of cleanups.splice(0)) { await cleanup(); } });
async function journal() {
  const directory = await mkdtemp(path.join(tmpdir(), 'work-result-journal-'));
  const database = new AgentDatabase(directory);

  await database.initialize();
  cleanups.push(async () => { database.close(); await rm(directory, { recursive: true, force: true }); });

  return { database, results: new RunWorkResults(database) };
}
const generation = (inputHash: string): Generation => ({
  protocolVersion: WORKSPACE_PROTOCOL_VERSION, workspaceId: 'workspace', workId: 'page', id: 'g-' + 'a'.repeat(32), inputHash,
  baseHash: null, operation: 'upsert', createdAt: 'now',
  items: [{ id: 'node-page', type: 'card', name: 'Activity page', property: {} }], resources: [], sources: [],
});
const state = (inputHash: string, status: WorkState['status'] = 'ready'): WorkState => ({
  workId: 'page', file: 'works/page.tsx', inputHash, status, generation: generation(inputHash),
  diagnostics: status === 'invalid' ? [{ code: 'DOCUMENT_DEPENDENCY', message: 'Missing scripts/main.js', file: 'output/page/index.html' }] : [],
});

it('never treats a valid candidate as a committed save, and preserves explicit receipts across restarts', async () => {
  const { results, database } = await journal();

  results.observe('run-1', state('first'), false);
  expect(results.summary('run-1', true).items[0].status).toBe('unsaved');
  const model = generation('first');

  results.saved('run-1', model, { generationId: model.id, revision: 2, itemIds: ['node-page'] });
  const recovered = new RunWorkResults(database).summary('run-1', true);

  expect(recovered.items).toMatchObject([{ status: 'saved', revision: 2, itemIds: ['node-page'] }]);
  expect(() => parseAgentRunEventPayload({ type: 'work_results', results: recovered })).not.toThrow();
  expect(results.summary('run-2', true).items).toEqual([]);
});

it('rolls back the receipt journal together with the host transaction', async () => {
  const { results, database } = await journal();
  const model = generation('rollback');

  expect(() => database.db.transaction(() => {
    results.saved('run', model, { generationId: model.id, revision: 5, itemIds: ['node-page'] });
    throw new Error('Transaction failed');
  })()).toThrow('Transaction failed');
  expect(results.summary('run', true).items).toEqual([]);
});

it('keeps journal failures separate from the host save and lease release', async () => {
  const { results, database } = await journal();
  const model = generation('reporting-error');

  database.db.exec('DROP TABLE code_run_work_results');
  expect(() => results.saved('run', model, { generationId: model.id, revision: 1, itemIds: ['node-page'] })).not.toThrow();
  expect(results.summary('run', true)).toEqual({ confirmed: false, items: [] });
  expect(() => results.clear('run')).not.toThrow();
});

it('shows a failed later edit while retaining the previous committed version', async () => {
  const { results } = await journal();
  const model = generation('first');

  results.saved('run', model, { generationId: model.id, revision: 1, itemIds: ['node-page'] });
  results.observe('run', state('second', 'invalid'), true);
  expect(results.summary('run', true).items).toMatchObject([{
    status: 'invalid', hasSavedVersion: true, itemIds: [], diagnostics: [{ code: 'DOCUMENT_DEPENDENCY' }],
  }]);
  results.observe('run', state('second'), true);
  expect(results.summary('run', true).items[0].status).toBe('unsaved');
  results.saved('run', generation('second'), { generationId: model.id, revision: 2, itemIds: ['node-page'] });
  expect(results.summary('run', true).items).toMatchObject([{ status: 'saved', revision: 2, diagnostics: [] }]);
});

it('keeps conflict and transport failure distinct and does not undo a saved receipt for a later refresh error', async () => {
  const { results } = await journal();
  const model = generation('first');

  results.failed('run', model, { code: 'SOURCE_CONFLICT' });
  expect(results.summary('run', true).items[0].status).toBe('conflict');
  results.failed('run', model, new Error('Connection reset'));
  expect(results.summary('run', true).items[0].status).toBe('failed');
  results.saved('run', model, { generationId: model.id, revision: 3, itemIds: ['node-page'] });
  results.failed('run', model, new Error('Could not refresh sibling workspace'));
  expect(results.summary('run', true).items[0].status).toBe('saved');
});

it('does not claim pending work is unsaved when the final state is unavailable, and records removal separately', async () => {
  const { results } = await journal();

  results.observe('run', state('pending'), false);
  expect(results.summary('run', false)).toMatchObject({ confirmed: false, items: [{ status: 'unknown' }] });
  const deletion = { ...generation('delete'), operation: 'delete' as const, items: [] };

  results.saved('run', deletion, { generationId: deletion.id, revision: 4, itemIds: [] });
  expect(results.summary('run', true).items).toMatchObject([{ status: 'removed', itemIds: [] }]);
  results.clear('run');
  expect(results.summary('run', true).items).toEqual([]);
});

it('reports a package only for its committed entry, preserving its exact hash after observation', async () => {
  const { results } = await journal();
  const model = generation('package');
  const source = 'output/addon.artis-plugin.json';
  const file = { path: source, hash: 'c'.repeat(64), size: 256, mediaType: 'application/json' };

  model.items[0].extension = { artisWorkspace: { source } };
  model.resources.push(file);
  results.saved('run', model, { generationId: model.id, revision: 5, itemIds: ['node-page'] });
  results.observe('run', state('package'), true);
  const saved = results.summary('run', true);

  expect(saved.items[0].pluginPackage).toEqual({ hash: file.hash, size: file.size });
  expect(JSON.stringify(saved)).not.toContain('script');
  results.observe('run', state('newer', 'invalid'), true);
  expect(results.summary('run', true).items[0].pluginPackage).toBeUndefined();
});
