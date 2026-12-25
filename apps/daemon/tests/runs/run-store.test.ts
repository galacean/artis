import { appendFile, mkdir, mkdtemp, readFile, readdir, rename, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import * as fileSystem from 'node:fs/promises';
import type { CreateStoredRun } from '@galacean/artis-app-server/runs/run-store';
import { InMemoryRunStore, RunDirectoryStore, RunRequestConflictError } from '@galacean/artis-app-server/runs/run-store';

vi.mock('node:fs/promises', async importOriginal => {
  const original = await importOriginal<typeof import('node:fs/promises')>();

  return { ...original, appendFile: vi.fn(original.appendFile) };
});

const createInput: CreateStoredRun = {
  runId: 'run-1',
  projectId: 'project-1',
  conversationId: 'session-1',
  runtimeId: 'test',
  agentId: 'agent',
  task: { kind: 'agent' },
  clientRequestId: 'request-1',
  requestMessage: 'Update the title.',
  requestHash: 'a'.repeat(64),
  snapshotId: 'snapshot-1',
};

describe('InMemoryRunStore', () => {
  it('reuses a client request run and replays only events after the supplied cursor', async () => {
    const store = new InMemoryRunStore();
    const first = await store.create(createInput);
    const duplicate = await store.create({ ...createInput, runId: 'run-2' });

    await store.appendEvent(first.run.runId, { type: 'start', payload: { conversationId: 'session-1', runtimeId: 'test' } });
    await store.appendEvent(first.run.runId, { type: 'end', payload: { reason: 'completed' } });

    expect(duplicate.run.runId).toBe('run-1');
    await expect(store.replayEvents('run-1', 1)).resolves.toMatchObject([{ eventId: 2, type: 'end' }]);
  });

  it('rejects a reused client request id when the request hash changes', async () => {
    const store = new InMemoryRunStore();

    await store.create(createInput);
    await expect(store.create({ ...createInput, runId: 'run-2', requestHash: 'b'.repeat(64) })).rejects.toBeInstanceOf(RunRequestConflictError);
  });

  it('deleteByProject removes that project\'s runs and leaves other projects untouched', async () => {
    const store = new InMemoryRunStore();

    await store.create(createInput);
    await store.create({ ...createInput, runId: 'run-2', conversationId: 'session-2', clientRequestId: 'request-2' });
    await store.create({ ...createInput, runId: 'run-3', projectId: 'project-2', conversationId: 'session-3', clientRequestId: 'request-3' });

    await store.deleteByProject('project-1');

    expect((await store.list()).map(run => run.runId)).toEqual(['run-3']);
    await expect(store.get('run-1')).resolves.toBeUndefined();
    await expect(store.get('run-2')).resolves.toBeUndefined();
    // The client-request index for the deleted project is cleared, so reusing it creates a fresh run.
    const recreated = await store.create({ ...createInput, runId: 'run-4' });

    expect(recreated.created).toBe(true);
    expect(recreated.run.runId).toBe('run-4');
  });
  it('deleteByConversation removes only the given conversation runs and leaves other conversations untouched', async () => {
    const store = new InMemoryRunStore();

    await store.create(createInput);
    await store.create({ ...createInput, runId: 'run-2', conversationId: 'session-2', clientRequestId: 'request-2' });
    await store.create({ ...createInput, runId: 'run-3', projectId: 'project-2', conversationId: 'session-3', clientRequestId: 'request-3' });

    await store.deleteByConversation('project-1', 'session-1');

    expect((await store.list()).map(run => run.runId)).toEqual(['run-2', 'run-3']);
    await expect(store.get('run-1')).resolves.toBeUndefined();
    // The deleted conversation's client-request index is cleared, so reusing it creates a fresh run.
    const recreated = await store.create({ ...createInput, runId: 'run-4' });

    expect(recreated.created).toBe(true);
    expect(recreated.run.runId).toBe('run-4');
  });
});

describe('RunDirectoryStore', () => {
  it('keeps disk writes isolated by Run and fences clear against in-flight and subsequent writes', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-agent-run-queues-'));
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const store = new RunDirectoryStore(directory, { maxCachedRuns: 1 });
    const originalAppend = (await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')).appendFile;
    const pending: Promise<unknown>[] = [];

    await store.initialize();
    await store.create(createInput);
    await store.create({ ...createInput, runId: 'run-2', clientRequestId: 'request-2' });
    const append = vi.mocked(fileSystem.appendFile).mockImplementation(async (...args) => {
      if (String(args[0]).includes('/run-1/')) {
        entered.resolve();
        await release.promise;
      }

      return originalAppend(...args);
    });

    try {
      pending.push(store.appendEvent('run-1', { type: 'agent', payload: { type: 'text_delta', delta: 'Slow' } }));
      await entered.promise;
      let fastFinished = false;

      pending.push(store.appendEvent('run-2', { type: 'agent', payload: { type: 'text_delta', delta: 'Fast' } }).then(() => {
        fastFinished = true;
      }));
      await vi.waitFor(() => expect(fastFinished).toBe(true));
      let cleared = false;
      let createdAfterClear = false;

      pending.push(store.clear().then(() => {
        cleared = true;
      }));
      pending.push(store.create({ ...createInput, runId: 'run-3', clientRequestId: 'request-3' }).then(() => {
        createdAfterClear = true;
      }));
      await Promise.resolve();
      expect(cleared).toBe(false);
      expect(createdAfterClear).toBe(false);
      release.resolve();
      await Promise.all(pending);
      expect((await store.list()).map(run => run.runId)).toEqual(['run-3']);
      expect(await readdir(path.join(directory, 'runs'))).toEqual(['run-3']);
    } finally {
      release.resolve();
      await Promise.allSettled(pending);
      append.mockImplementation(originalAppend);
      await rm(directory, { recursive: true, force: true });
    }
  });

  it.each([{ maxCachedRuns: 1 }, { maxCachedBytes: 1 }])('evicts event history within %j without losing persisted events or cursor order', async cache => {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-agent-event-cache-'));

    try {
      const store = new RunDirectoryStore(directory, cache);

      await store.initialize();
      await store.create(createInput);
      await store.appendEvent('run-1', { type: 'agent', payload: { type: 'text_delta', delta: 'First' } });
      await store.create({ ...createInput, runId: 'run-2', clientRequestId: 'request-2' });
      await store.appendEvent('run-2', { type: 'agent', payload: { type: 'text_delta', delta: 'Other' } });
      expect((await store.list()).find(run => run.runId === 'run-1')?.events).toEqual([]);
      await expect(store.replayEvents('run-1')).resolves.toMatchObject([{ eventId: 1 }]);
      await expect(store.appendEvent('run-1', { type: 'agent', payload: { type: 'text_delta', delta: 'Second' } })).resolves.toMatchObject({ eventId: 2 });
      await expect(store.readEventPage('run-1', 0, 10)).resolves.toMatchObject({ events: [{ eventId: 1 }, { eventId: 2 }] });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('reads bounded event pages without loading the full history into the run record', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-agent-event-pages-'));

    try {
      const store = new RunDirectoryStore(directory);

      await store.initialize();
      await store.create(createInput);
      for (let index = 0; index < 7; index += 1) {
        await store.appendEvent('run-1', { type: 'agent', payload: { type: 'text_delta', delta: String(index) } });
      }
      const restored = new RunDirectoryStore(directory);

      await restored.initialize();
      const first = await restored.readEventPage('run-1', 0, 3);
      const second = await restored.readEventPage('run-1', first.nextAfterEventId!, 3);
      const last = await restored.readEventPage('run-1', second.nextAfterEventId!, 3);

      expect(first.events.map(event => event.eventId)).toEqual([1, 2, 3]);
      expect(second.events.map(event => event.eventId)).toEqual([4, 5, 6]);
      expect(last.events.map(event => event.eventId)).toEqual([7]);
      expect(last.nextAfterEventId).toBeUndefined();
      expect((await restored.list())[0].events).toEqual([]);
      await expect(restored.readEventPage('missing', 0, 3)).resolves.toEqual({ events: [] });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('does not advance the event cursor when append fails and retries without a gap', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-agent-append-failure-'));

    try {
      const store = new RunDirectoryStore(directory);
      const eventsPath = path.join(directory, 'runs', 'run-1', 'events.jsonl');

      await store.initialize();
      await store.create(createInput);
      await mkdir(eventsPath);
      await expect(store.appendEvent('run-1', { type: 'agent', payload: { type: 'text_delta', delta: 'Answer' } })).rejects.toThrow();
      await expect(store.replayEvents('run-1')).resolves.toEqual([]);
      await expect(store.get('run-1')).resolves.toMatchObject({ latestEventId: 0 });
      await rm(eventsPath, { recursive: true });
      await expect(store.appendEvent('run-1', { type: 'agent', payload: { type: 'text_delta', delta: 'Answer' } })).resolves.toMatchObject({ eventId: 1 });
      const restored = new RunDirectoryStore(directory);

      await restored.initialize();
      await expect(restored.replayEvents('run-1')).resolves.toMatchObject([{ eventId: 1 }]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('keeps the previous in-memory status when a state replacement fails', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-agent-status-failure-'));

    try {
      const store = new RunDirectoryStore(directory);
      const statePath = path.join(directory, 'runs', 'run-1', 'state.json');

      await store.initialize();
      await store.create(createInput);
      await rename(statePath, `${statePath}.original`);
      await mkdir(statePath);
      await expect(store.setStatus('run-1', 'completed')).rejects.toThrow();
      await expect(store.get('run-1')).resolves.toMatchObject({ status: 'queued' });
      await rm(statePath, { recursive: true });
      await rename(`${statePath}.original`, statePath);
      await expect(store.setStatus('run-1', 'completed')).resolves.toMatchObject({ status: 'completed' });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('commits a durable event even when its redundant state checkpoint fails', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-agent-checkpoint-failure-'));

    try {
      const store = new RunDirectoryStore(directory);
      const statePath = path.join(directory, 'runs', 'run-1', 'state.json');

      await store.initialize();
      await store.create(createInput);
      await rename(statePath, `${statePath}.original`);
      await mkdir(statePath);
      await expect(store.appendEvent('run-1', { type: 'start', payload: { conversationId: 'session-1', runtimeId: 'test' } })).resolves.toMatchObject({ eventId: 1 });
      await expect(store.replayEvents('run-1')).resolves.toMatchObject([{ eventId: 1 }]);
      await rm(statePath, { recursive: true });
      await rename(`${statePath}.original`, statePath);
      const restored = new RunDirectoryStore(directory);

      await restored.initialize();
      await expect(restored.get('run-1')).resolves.toMatchObject({ latestEventId: 1 });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('persists the selected Agent and UI task for run recovery', async () => {
    const dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-agent-ui-run-'));
    const task = {
      kind: 'plugin' as const, pluginId: 'ui-design',
      action: 'create',
      input: { output: 'html' as const, device: 'mobile' as const },
    };

    try {
      const store = new RunDirectoryStore(dataDirectory);

      await store.initialize();
      const created = await store.create({
        ...createInput,
        agentId: 'plugin',
        task,
      });
      const state = JSON.parse(await readFile(path.join(dataDirectory, 'runs', 'run-1', 'state.json'), 'utf8')) as Record<string, unknown>;
      const restored = new RunDirectoryStore(dataDirectory);

      await restored.initialize();

      expect(state).toMatchObject({ agentId: 'plugin', task });
      await expect(restored.get(created.run.runId)).resolves.toMatchObject({ agentId: 'plugin', task });
    } finally {
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });

  it('persists and recovers one state snapshot and event log per run', async () => {
    const dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-agent-runs-'));

    try {
      const first = new RunDirectoryStore(dataDirectory);

      await first.initialize();
      const created = await first.create(createInput);

      await first.appendEvent(created.run.runId, { type: 'start', payload: { conversationId: 'session-1', runtimeId: 'test' } });
      await first.appendEvent(created.run.runId, { type: 'agent', payload: { type: 'text_delta', delta: 'Done.' } });
      await first.setStatus(created.run.runId, 'completed');
      await first.appendEvent(created.run.runId, { type: 'end', payload: { reason: 'completed' } });

      const runDirectory = path.join(dataDirectory, 'runs', 'run-1');
      const state = JSON.parse(await readFile(path.join(runDirectory, 'state.json'), 'utf8')) as Record<string, unknown>;
      const eventLines = (await readFile(path.join(runDirectory, 'events.jsonl'), 'utf8')).trim().split('\n');
      const restored = new RunDirectoryStore(dataDirectory);

      await restored.initialize();

      expect(state).toMatchObject({
        runId: 'run-1',
        projectId: 'project-1',
        status: 'completed',
        latestEventId: 3,
        snapshotId: 'snapshot-1',
      });
      expect(state).not.toHaveProperty('schemaVersion');
      expect(state).not.toHaveProperty('requestMessage');
      expect(state.requestHash).toMatch(/^[a-f0-9]{64}$/);
      expect(eventLines.map(line => JSON.parse(line))).toMatchObject([
        { eventId: 1, runId: 'run-1', type: 'start' },
        { eventId: 2, runId: 'run-1', type: 'agent' },
        { eventId: 3, runId: 'run-1', type: 'end' },
      ]);
      await expect(restored.get('run-1')).resolves.toMatchObject({
        projectId: 'project-1',
        status: 'completed',
        latestEventId: 3,
        snapshotId: 'snapshot-1',
      });
      await expect(restored.replayEvents('run-1', 1)).resolves.toMatchObject([
        { eventId: 2, type: 'agent' },
        { eventId: 3, type: 'end' },
      ]);
      expect((await stat(dataDirectory)).mode & 0o777).toBe(0o700);
      expect((await stat(path.join(dataDirectory, 'runs'))).mode & 0o777).toBe(0o700);
      expect((await stat(runDirectory)).mode & 0o777).toBe(0o700);
      expect((await stat(path.join(runDirectory, 'state.json'))).mode & 0o777).toBe(0o600);
      expect((await stat(path.join(runDirectory, 'events.jsonl'))).mode & 0o777).toBe(0o600);
    } finally {
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });

  it('isolates runs and ignores malformed or foreign event records during recovery', async () => {
    const dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-agent-runs-'));

    try {
      const first = new RunDirectoryStore(dataDirectory);

      await first.initialize();
      await first.create(createInput);
      await first.create({
        ...createInput,
        runId: 'run-2',
        clientRequestId: 'request-2',
        conversationId: 'session-2',
      });
      await first.appendEvent('run-1', { type: 'start', payload: { conversationId: 'session-1', runtimeId: 'test' } });
      await first.appendEvent('run-2', { type: 'start', payload: { conversationId: 'session-2', runtimeId: 'test' } });
      await appendFile(path.join(dataDirectory, 'runs', 'run-1', 'events.jsonl'), [
        '{"partial":',
        JSON.stringify({
          protocolVersion: 1,
          eventId: 2,
          occurredAt: '2026-08-27T00:00:00.000Z',
          runId: 'run-1',
          type: 'agent',
          payload: { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } },
        }),
        JSON.stringify({
          protocolVersion: 1,
          eventId: 3,
          occurredAt: '2026-08-27T00:00:00.000Z',
          runId: 'run-2',
          type: 'end',
          payload: { reason: 'completed' },
        }),
        '',
      ].join('\n'));

      const restored = new RunDirectoryStore(dataDirectory);

      await restored.initialize();

      await expect(restored.replayEvents('run-1')).resolves.toMatchObject([
        { eventId: 1, runId: 'run-1', type: 'start' },
        { eventId: 2, runId: 'run-1', type: 'agent', payload: { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } } },
      ]);
      await expect(restored.replayEvents('run-2')).resolves.toMatchObject([
        { eventId: 1, runId: 'run-2', type: 'start' },
      ]);
    } finally {
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });

  it('derives the latest event cursor from a run log when its state snapshot is older', async () => {
    const dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-agent-runs-'));

    try {
      const first = new RunDirectoryStore(dataDirectory);

      await first.initialize();
      await first.create(createInput);
      await first.appendEvent('run-1', { type: 'start', payload: { conversationId: 'session-1', runtimeId: 'test' } });
      await first.appendEvent('run-1', { type: 'agent', payload: { type: 'text_delta', delta: 'one' } });
      await first.appendEvent('run-1', { type: 'agent', payload: { type: 'text_delta', delta: 'two' } });

      const restored = new RunDirectoryStore(dataDirectory);

      await restored.initialize();

      await expect(restored.get('run-1')).resolves.toMatchObject({ latestEventId: 3 });
      await expect(restored.appendEvent('run-1', {
        type: 'agent',
        payload: { type: 'text_delta', delta: 'three' },
      })).resolves.toMatchObject({ eventId: 4 });
    } finally {
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });

  it('rejects unsafe run IDs and clears all per-run storage', async () => {
    const dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-agent-runs-'));

    try {
      const store = new RunDirectoryStore(dataDirectory);

      await store.initialize();
      await expect(store.create({ ...createInput, runId: '../escape' })).rejects.toThrow('safe path segment');
      await store.create(createInput);
      await store.clear();

      await expect(store.list()).resolves.toEqual([]);
      await expect(readdir(path.join(dataDirectory, 'runs'))).resolves.toEqual([]);
      expect((await stat(path.join(dataDirectory, 'runs'))).mode & 0o777).toBe(0o700);
    } finally {
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });

  it('deleteByProject removes that project\'s run directories from disk and keeps the rest', async () => {
    const dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-agent-runs-'));

    try {
      const store = new RunDirectoryStore(dataDirectory);

      await store.initialize();
      await store.create(createInput);
      await store.create({ ...createInput, runId: 'run-2', conversationId: 'session-2', clientRequestId: 'request-2' });
      await store.create({ ...createInput, runId: 'run-3', projectId: 'project-2', conversationId: 'session-3', clientRequestId: 'request-3' });
      await store.setStatus('run-1', 'completed');

      await store.deleteByProject('project-1');

      await expect(readdir(path.join(dataDirectory, 'runs'))).resolves.toEqual(['run-3']);
      await expect(store.list()).resolves.toMatchObject([{ runId: 'run-3', projectId: 'project-2' }]);
      await expect(store.get('run-1')).resolves.toBeUndefined();
      await expect(store.get('run-2')).resolves.toBeUndefined();
      await expect(store.get('run-3')).resolves.toMatchObject({ projectId: 'project-2', status: 'queued' });
      // A fresh run reusing the cleared project-1 client request no longer resolves to the deleted run.
      const recreated = await store.create({ ...createInput, runId: 'run-4' });

      expect(recreated.created).toBe(true);
      expect(recreated.run.runId).toBe('run-4');
    } finally {
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });
  it('deleteByConversation removes only the given conversation run directories from disk and keeps the rest', async () => {
    const dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-agent-runs-'));

    try {
      const store = new RunDirectoryStore(dataDirectory);

      await store.initialize();
      await store.create(createInput);
      await store.create({ ...createInput, runId: 'run-2', conversationId: 'session-2', clientRequestId: 'request-2' });
      await store.create({ ...createInput, runId: 'run-3', projectId: 'project-2', conversationId: 'session-3', clientRequestId: 'request-3' });
      await store.setStatus('run-1', 'completed');

      await store.deleteByConversation('project-1', 'session-1');

      expect((await readdir(path.join(dataDirectory, 'runs'))).sort()).toEqual(['run-2', 'run-3']);
      await expect(store.list()).resolves.toMatchObject([{ runId: 'run-2', conversationId: 'session-2' }, { runId: 'run-3', projectId: 'project-2' }]);
      await expect(store.get('run-1')).resolves.toBeUndefined();
      await expect(store.get('run-2')).resolves.toMatchObject({ conversationId: 'session-2', status: 'queued' });
      // A fresh run reusing the cleared session-1 client request no longer resolves to the deleted run.
      const recreated = await store.create({ ...createInput, runId: 'run-4' });

      expect(recreated.created).toBe(true);
      expect(recreated.run.runId).toBe('run-4');
    } finally {
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });
});
