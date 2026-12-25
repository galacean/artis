import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connect } from 'node:net';
import { createHash } from 'node:crypto';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { InMemoryProviderProfileStore } from '@galacean/artis-app-server/providers/provider-profile-store';
import { RuntimeRegistry } from '@galacean/artis-app-server/runtimes/registry';
import { InMemoryRunStore } from '@galacean/artis-app-server/runs/run-store';
import { AgentDatabase } from '@galacean/artis-app-server/storage/database';
import { MediaTaskStore } from '@galacean/artis-app-server/storage/media-task-store';
import { MessageStore } from '@galacean/artis-app-server/storage/message-store';
import type { AgentRuntimeAdapter, AgentRuntimeEventSink } from '@galacean/artis-app-server/runtimes/types';
import { startDaemonServer } from '../src/server.js';
import type { DaemonServer } from '../src/server.js';
import { scriptedRuntime } from './scripted-runtime.js';

function createRunRequest (projectId = 'project-1', conversationId = 'conversation-1', canvasVersion = 1, canvasContentHash = 'a'.repeat(64)) {
  return {
    protocolVersion: PROTOCOL_VERSION,
    projectId,
    conversationId,
    clientRequestId: 'request-1',
    message: 'text',
    runtimeId: 'test',
    agentId: 'agent',
    task: { kind: 'agent' },
    canvasRevision: 2,
    canvasVersion,
    canvasContentHash,
    canvasSnapshot: {
      protocolVersion: PROTOCOL_VERSION, canvasRevision: 2, snapshotId: 'snapshot-2', capturedAt: '2026-08-27T00:00:00.000Z',
      document: { elements: [{ id: 'title', type: 'text', visible: true, locked: false, properties: { text: 'Hello' } }] },
      selection: { selectedIds: ['title'] }, viewport: { zoom: 1, x: 0, y: 0 },
      capabilities: { commands: [], readOnly: false, maxCommands: 1 },
    },
  };
}

async function createWorkspace (daemonURL: string): Promise<{ projectId: string; conversationId: string; canvasVersion: number; canvasContentHash: string }> {
  const projectResponse = await fetch(`${daemonURL}/v1/projects`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, titleSource: 'default', title: '' }) });
  const project = await projectResponse.json() as { project: { id: string } };
  const canvasResponse = await fetch(`${daemonURL}/v1/projects/${project.project.id}/canvas`, {
    method: 'PUT', headers: jsonHeaders, body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, mutationId: `seed-${project.project.id}`, expectedVersion: 0, expectedHash: null, items: [{ id: 'title', type: 'text', property: { text: 'Hello' } }] }),
  });
  const canvas = await canvasResponse.json() as { version: number; contentHash: string };
  const conversationResponse = await fetch(`${daemonURL}/v1/projects/${project.project.id}/conversations`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, titleSource: 'default', title: '' }) });
  const conversation = await conversationResponse.json() as { conversation: { id: string } };

  return { projectId: project.project.id, conversationId: conversation.conversation.id, canvasVersion: canvas.version, canvasContentHash: canvas.contentHash };
}

const jsonHeaders = {
  origin: 'http://localhost:3001',
  'content-type': 'application/json',
};

describe('daemon server', () => {
  let daemon: DaemonServer | undefined;

  let dataDirectory: string;

  beforeEach(async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-server-test-'));
  });

  afterEach(async () => {
    await daemon?.close();
    daemon = undefined;
    await rm(dataDirectory, { recursive: true, force: true });
  });

  it('allows only one daemon writer per data directory and releases the lock on close', async () => {
    daemon = await startDaemonServer({ dataDirectory, runStore: new InMemoryRunStore() });

    await expect(startDaemonServer({ dataDirectory, runStore: new InMemoryRunStore() })).rejects.toThrow('Another daemon already owns this data directory.');

    await daemon.close();
    daemon = await startDaemonServer({ dataDirectory, runStore: new InMemoryRunStore() });
  });

  it('closes active HTTP connections during shutdown', async () => {
    daemon = await startDaemonServer({ dataDirectory, runStore: new InMemoryRunStore() });
    const daemonURL = new URL(daemon.url);
    const socket = connect(Number(daemonURL.port), daemonURL.hostname);

    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('error', reject);
    });
    socket.write(`GET /health HTTP/1.1\r\nHost: ${daemonURL.host}\r\n`);

    const closePromise = daemon.close();

    daemon = undefined;
    try {
      const closedPromptly = await Promise.race([
        closePromise.then(() => true),
        new Promise<false>(resolve => setTimeout(() => resolve(false), 250)),
      ]);

      expect(closedPromptly).toBe(true);
    } finally {
      socket.destroy();
      await closePromise;
    }
  });

  it('pages message summaries and authorizes bounded event history reads', async () => {
    const database = new AgentDatabase(dataDirectory);
    const runs = new InMemoryRunStore();

    daemon = await startDaemonServer({ dataDirectory, database, runStore: runs });
    const workspace = await createWorkspace(daemon.url);
    const messages = new MessageStore(database);

    for (let index = 0; index < 4; index += 1) {
      messages.createTurn({ projectId: workspace.projectId, conversationId: workspace.conversationId, clientRequestId: `page-${index}`, message: `Question ${index}`, runId: `page-run-${index}`, runtimeId: 'test' });
    }
    const endpoint = `${daemon.url}/v1/projects/${workspace.projectId}/conversations/${workspace.conversationId}/messages`;
    const latest = await (await fetch(`${endpoint}?limit=3`)).json() as { messages: { position: number; events: unknown[] }[]; nextBeforePosition?: number };

    expect(latest.messages.map(message => message.position)).toEqual([5, 6, 7]);
    expect(latest.messages.every(message => message.events.length === 0)).toBe(true);
    expect(latest.nextBeforePosition).toBe(5);
    const older = await (await fetch(`${endpoint}?limit=3&before=5`)).json() as typeof latest;

    expect(older.messages.map(message => message.position)).toEqual([2, 3, 4]);
    for (const query of ['limit=0', 'limit=101', 'before=-1', 'before=1.5', 'limit=1&limit=2']) {
      expect((await fetch(`${endpoint}?${query}`)).status).toBe(400);
    }
    await runs.create({
      runId: 'page-run-3', projectId: workspace.projectId, conversationId: workspace.conversationId, runtimeId: 'test',
      agentId: 'agent', task: { kind: 'agent' }, clientRequestId: 'page-3', requestMessage: 'Question 3', requestHash: 'hash', snapshotId: 'snapshot-1',
    });
    for (let index = 0; index < 3; index += 1) {
      await runs.appendEvent('page-run-3', { type: 'agent', payload: { type: 'text_delta', delta: String(index) } });
    }
    await runs.setStatus('page-run-3', 'completed');
    const historyURL = `${daemon.url}/v1/runs/page-run-3/history`;
    const headers = { 'x-artis-conversation-id': workspace.conversationId };
    const first = await (await fetch(`${historyURL}?limit=2`, { headers })).json() as { events: { eventId: number }[]; nextAfterEventId?: number };
    const last = await (await fetch(`${historyURL}?limit=2&after=${first.nextAfterEventId}`, { headers })).json() as typeof first;
    const all = await (await fetch(`${historyURL}?all=true`, { headers })).json() as typeof first;

    expect(first.events.map(event => event.eventId)).toEqual([1, 2]);
    expect(last.events.map(event => event.eventId)).toEqual([3]);
    expect(last.nextAfterEventId).toBeUndefined();
    expect(all.events.map(event => event.eventId)).toEqual([1, 2, 3]);
    expect(all.nextAfterEventId).toBeUndefined();
    expect((await fetch(historyURL)).status).toBe(400);
    expect((await fetch(historyURL, { headers: { 'x-artis-conversation-id': 'another-conversation' } })).status).toBe(404);
    expect((await fetch(`${historyURL}?limit=501`, { headers })).status).toBe(400);
    expect((await fetch(`${historyURL}?after=9007199254740992`, { headers })).status).toBe(400);
  });

  it('serves health and runtime discovery only to allowed local origins', async () => {
    daemon = await startDaemonServer({ dataDirectory, runStore: new InMemoryRunStore() });
    const healthResponse = await fetch(`${daemon.url}/health`, {
      headers: { origin: 'http://localhost:3001' },
    });
    const health = await healthResponse.json() as { protocolVersion: number; runtimes: { runtimeId: string; available: boolean }[]; environment: { dataDirectory: string; platform: string; arch: string; nodeVersion: string } };
    const rejectedResponse = await fetch(`${daemon.url}/health`, {
      headers: { origin: 'https://example.com' },
    });

    expect(healthResponse.status).toBe(200);
    expect(health.protocolVersion).toBe(1);
    expect(health.runtimes.map(runtime => runtime.runtimeId)).toEqual(['openai', 'codex', 'agy']);
    expect(health.environment).toMatchObject({ dataDirectory, platform: process.platform, arch: process.arch, nodeVersion: process.version });
    expect(healthResponse.headers.get('access-control-allow-origin')).toBe('http://localhost:3001');
    expect(healthResponse.headers.get('access-control-allow-credentials')).toBe('true');
    expect(healthResponse.headers.get('access-control-allow-headers')).toContain('Authorization');
    expect(healthResponse.headers.get('access-control-allow-headers')).toContain('X-Expected-Hash');
    expect(rejectedResponse.status).toBe(403);
    await expect(rejectedResponse.json()).resolves.toMatchObject({ code: 'INVALID_ORIGIN' });
  });

  it('rejects project writes before recreating a deleted project directory', async () => {
    daemon = await startDaemonServer({ dataDirectory, runStore: new InMemoryRunStore() });
    const projectId = 'deleted-project';
    const projectURL = `${daemon.url}/v1/projects/${projectId}`;
    const results = await Promise.all([
      fetch(`${projectURL}/canvas`, {
        method: 'PUT', headers: jsonHeaders,
        body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, mutationId: 'deleted-write', expectedVersion: 0, expectedHash: null, items: [] }),
      }),
      fetch(`${projectURL}/conversations`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, titleSource: 'default', title: '' }) }),
      fetch(`${projectURL}/assets`, {
        method: 'POST', headers: jsonHeaders,
        body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, fileName: 'a.png', mimeType: 'image/png', dataBase64: 'aW1hZ2U=' }),
      }),
      fetch(`${projectURL}/assets/binary?name=a.png`, { method: 'POST', headers: { ...jsonHeaders, 'content-type': 'application/octet-stream' }, body: new Uint8Array([1, 2, 3]) }),
      fetch(`${projectURL}/exports/binary?name=a.png`, { method: 'POST', headers: { ...jsonHeaders, 'content-type': 'application/octet-stream' }, body: new Uint8Array([1, 2, 3]) }),
      fetch(`${projectURL}/runs/run-1/canvas-renders`, { method: 'POST', headers: { ...jsonHeaders, 'content-type': 'application/octet-stream' }, body: new Uint8Array([1, 2, 3]) }),
      fetch(`${daemon.url}/v1/runs`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify(createRunRequest(projectId)) }),
      fetch(`${daemon.url}/v1/runs/run-1/events?after=0`, { headers: { ...jsonHeaders, 'x-artis-conversation-id': 'conversation-1', 'x-artis-project-id': projectId } }),
      fetch(`${daemon.url}/v1/runs/run-1`, { headers: { ...jsonHeaders, 'x-artis-conversation-id': 'conversation-1', 'x-artis-project-id': projectId } }),
      fetch(`${projectURL}/media/generate`, {
        method: 'POST', headers: jsonHeaders,
        body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, clientRequestId: 'deleted-media', surface: 'image', providerId: 'custom-image', model: 'configured', prompt: 'Generate an image' }),
      }),
    ]);

    expect(results.map(response => response.status)).toEqual(Array(10).fill(404));
    for (const response of results) {
      await expect(response.json()).resolves.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
    }
    await expect(stat(path.join(dataDirectory, 'projects', projectId))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('handles allowed CORS preflight before routing', async () => {
    daemon = await startDaemonServer({ dataDirectory, runStore: new InMemoryRunStore() });
    const response = await fetch(`${daemon.url}/v1/runs`, {
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:3001' },
    });

    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-methods')).toContain('POST');
    expect(response.headers.get('access-control-allow-headers')).toContain('X-Artis-Conversation-Id');
    expect(response.headers.get('access-control-allow-headers')).toContain('X-Artis-Project-Id');
    expect(response.headers.get('access-control-allow-methods')).toContain('PUT');
    expect(response.headers.get('access-control-allow-methods')).toContain('DELETE');
  });

  it('writes, masks, lists, and deletes daemon-owned provider profiles', async () => {
    daemon = await startDaemonServer({
      dataDirectory,
      providerProfileStore: new InMemoryProviderProfileStore(),
      runStore: new InMemoryRunStore(),
    });
    const profile = {
      id: 'openai-default',
      displayName: 'OpenAI default',
      protocol: 'openai-compatible',
      baseUrl: 'https://api.openai.com/v1',
      maxTokens: 16_384,
      model: 'gpt-4.1-mini',
      presetId: 'openai',
      apiKey: 'sk-must-not-reach-the-browser',
    };
    const written = await fetch(`${daemon.url}/v1/provider-profiles/${profile.id}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, profile }),
    });
    const listed = await fetch(`${daemon.url}/v1/provider-profiles`, { headers: { origin: 'http://localhost:3001' } });
    const deleted = await fetch(`${daemon.url}/v1/provider-profiles/${profile.id}`, {
      method: 'DELETE',
      headers: { origin: 'http://localhost:3001' },
    });

    expect(written.status).toBe(200);
    await expect(written.json()).resolves.toMatchObject({
      profile: { id: profile.id, apiKeyConfigured: true, apiKeyTail: 'wser', maxTokens: 16_384, presetId: 'openai' },
    });
    expect(JSON.stringify(await listed.json())).not.toContain(profile.apiKey);
    expect(deleted.status).toBe(204);
  });

  it('returns protocol errors for oversized and malformed JSON requests', async () => {
    daemon = await startDaemonServer({ dataDirectory, maxRequestBodyBytes: 8, runStore: new InMemoryRunStore() });
    const oversized = await fetch(`${daemon.url}/v1/runs`, {
      method: 'POST',
      headers: { origin: 'http://localhost:3001', 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'too long' }),
    });
    const malformed = await fetch(`${daemon.url}/v1/runs`, {
      method: 'POST',
      headers: { origin: 'http://localhost:3001', 'content-type': 'application/json' },
      body: '{',
    });

    expect(oversized.status).toBe(413);
    await expect(oversized.json()).resolves.toMatchObject({ code: 'REQUEST_TOO_LARGE' });
    expect(malformed.status).toBe(400);
    await expect(malformed.json()).resolves.toMatchObject({ code: 'INVALID_JSON' });
  });

  it('does not expose the former per-tool HTTP endpoints', async () => {
    daemon = await startDaemonServer({ dataDirectory, runStore: new InMemoryRunStore() });
    const tools = [
      'canvas/inspect', 'canvas/read', 'canvas/render', 'canvas/export',
      'media/generate', 'media/tasks/task/wait', 'media/tasks/task/repoll',
      'ui/start', 'ui/read', 'ui/agent_response', 'ui/resume',
      'creative/read', 'creative/update-brief', 'interaction/request',
    ];

    for (const tool of tools) {
      const response = await fetch(daemon.url + '/v1/tools/' + tool, { method: 'POST' });

      expect(response.status, tool).toBe(404);
    }
  });

  it('serves immutable resources only within the project that registered them', async () => {
    daemon = await startDaemonServer({ dataDirectory, runStore: new InMemoryRunStore() });
    const workspace = await createWorkspace(daemon.url);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const uploaded = await fetch(`${daemon.url}/v1/projects/${workspace.projectId}/assets`, {
      method: 'POST', headers: jsonHeaders, body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, fileName: 'reference.png', mimeType: 'image/png', dataBase64: png.toString('base64') }),
    });

    expect(uploaded.status, JSON.stringify(await uploaded.clone().json())).toBe(201);
    const body = await uploaded.json() as { asset: { path: string } };
    const resourceHash = /^artis-resource:([a-f0-9]{64})/.exec(body.asset.path)![1];
    const asset = await fetch(`${daemon.url}/v1/projects/${workspace.projectId}/resources/${resourceHash}`, { headers: { origin: 'http://localhost:3001' } });
    const other = await createWorkspace(daemon.url);

    expect((await fetch(`${daemon.url}/v1/projects/${other.projectId}/resources/${resourceHash}`)).status).toBe(404);
    const traversal = await fetch(`${daemon.url}/v1/projects/${workspace.projectId}/assets/generated/%2e%2e`, { headers: { origin: 'http://localhost:3001' } });

    expect(asset.status).toBe(200);
    expect(asset.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await asset.arrayBuffer())).toEqual(png);
    expect(traversal.status).toBe(404);
  });

  it('replays multiple history pages and joins concurrently arriving live events exactly once', async () => {
    let sink!: AgentRuntimeEventSink;
    const store = new InMemoryRunStore();
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'test', displayName: 'Test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'test', available: true }),
      start: async (_input, output) => {
        sink = output;

        return {};
      },
      cancel: async () => {},
    };

    daemon = await startDaemonServer({
      dataDirectory, runStore: store, runtimeRegistry: new RuntimeRegistry([runtime]),
      runServiceOptions: {
        prepareProjectDirectory: async () => {},
        resolveProjectDirectory: ({ projectId }) => `/test-projects/${projectId}`,
        stageBuiltInSkills: async () => {},
      },
    });
    const workspace = await createWorkspace(daemon.url);
    const created = await (await fetch(`${daemon.url}/v1/runs`, {
      method: 'POST', headers: jsonHeaders,
      body: JSON.stringify(createRunRequest(workspace.projectId, workspace.conversationId, workspace.canvasVersion, workspace.canvasContentHash)),
    })).json() as { run: { runId: string } };

    for (let index = 0; index < 405; index += 1) {
      await sink.emit({ type: 'text_delta', delta: String(index) });
    }
    const readPage = store.readEventPage.bind(store);
    let emittedLive = false;
    const history = vi.spyOn(store, 'readEventPage').mockImplementation(async (...args) => {
      const page = await readPage(...args);

      if (page.nextAfterEventId === undefined && !emittedLive) {
        emittedLive = true;
        await sink.emit({ type: 'text_delta', delta: 'Live tail' });
        await sink.end('completed');
      }

      return page;
    });
    const response = await fetch(`${daemon.url}/v1/runs/${created.run.runId}/events`, {
      headers: { 'x-artis-conversation-id': workspace.conversationId }, signal: AbortSignal.timeout(5000),
    });
    const body = await response.text();
    const ids = [...body.matchAll(/^id: (\d+)$/gm)].map(match => Number(match[1]));

    expect(ids).toEqual(Array.from({ length: 408 }, (_, index) => index + 1));
    expect((body.match(/event: end/g) ?? [])).toHaveLength(1);
    expect(history).toHaveBeenCalledTimes(3);
    history.mockRestore();
  });

  it('creates idempotent conversation-bound runs and replays terminal SSE events', async () => {
    daemon = await startDaemonServer({
      dataDirectory,
      runStore: new InMemoryRunStore(),
      runtimeRegistry: new RuntimeRegistry([scriptedRuntime]),
      runServiceOptions: {
        prepareProjectDirectory: async () => { },
        resolveProjectDirectory: ({ projectId }) => `/test-projects/${projectId}`,
        stageBuiltInSkills: async () => { },
      },
    });
    const workspace = await createWorkspace(daemon.url);
    const request = createRunRequest(workspace.projectId, workspace.conversationId, workspace.canvasVersion, workspace.canvasContentHash);
    const createdResponse = await fetch(`${daemon.url}/v1/runs`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify(request),
    });

    expect(createdResponse.status, JSON.stringify(await createdResponse.clone().json())).toBe(201);
    const created = await createdResponse.json() as { created: boolean; run: { projectId: string; runId: string } };
    const duplicateResponse = await fetch(`${daemon.url}/v1/runs`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify(request),
    });
    const duplicate = await duplicateResponse.json() as { created: boolean; run: { runId: string } };
    const eventsResponse = await fetch(`${daemon.url}/v1/runs/${created.run.runId}/events`, {
      headers: { origin: 'http://localhost:3001', 'x-artis-conversation-id': workspace.conversationId },
    });
    const events = await eventsResponse.text();
    const foreignConversation = await fetch(`${daemon.url}/v1/runs/${created.run.runId}`, {
      headers: { origin: 'http://localhost:3001', 'x-artis-conversation-id': 'conversation-2' },
    });

    expect(created.run.projectId).toBe(workspace.projectId);
    expect(duplicateResponse.status).toBe(200);
    expect(duplicate).toMatchObject({ created: false, run: { runId: created.run.runId } });
    expect(eventsResponse.headers.get('content-type')).toContain('text/event-stream');
    expect(events).toContain('event: start');
    expect(events).toContain('event: agent');
    expect(events).toContain('event: end');
    expect(foreignConversation.status).toBe(404);
  });

  it('deduplicates direct UI execution sessions across repeated run requests', async () => {
    const database = new AgentDatabase(dataDirectory);
    const runStore = new InMemoryRunStore();
    let runtimeStartCount = 0;
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'ui-shortcut-test', displayName: 'UI shortcut test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'ui-shortcut-test', available: true }),
      start: async (_input, sink) => {
        runtimeStartCount += 1;
        await sink.end('completed');

        return {};
      },
      cancel: async () => {},
    };

    daemon = await startDaemonServer({
      dataDirectory, database, runStore, runtimeRegistry: new RuntimeRegistry([runtime]),
      runServiceOptions: {
        prepareProjectDirectory: async () => {},
        resolveProjectDirectory: ({ projectId }) => `/test-projects/${projectId}`,
        stageBuiltInSkills: async () => {},
      },
    });
    const workspace = await createWorkspace(daemon.url);
    const request = {
      ...createRunRequest(workspace.projectId, workspace.conversationId, workspace.canvasVersion, workspace.canvasContentHash),
      clientRequestId: 'ui-shortcut-repeat-1',
      message: 'Build a mobile storefront.',
      runtimeId: 'ui-shortcut-test',
      agentId: 'plugin',
      task: { kind: 'plugin', pluginId: 'ui-design', action: 'create', input: { output: 'html', device: 'mobile', viewport: { width: 390, height: 844 } } },
    };
    const submit = (): Promise<Response> => fetch(`${daemon!.url}/v1/runs`, {
      method: 'POST', headers: jsonHeaders, body: JSON.stringify(request),
    });
    const firstResponse = await submit();
    const first = await firstResponse.json() as { created: boolean; run: { runId: string } };
    const replayResponse = await submit();
    const replay = await replayResponse.json() as { created: boolean; run: { runId: string } };
    const conflictingResponse = await fetch(`${daemon.url}/v1/runs`, {
      method: 'POST', headers: jsonHeaders, body: JSON.stringify({
        ...request,
        task: { kind: 'plugin', pluginId: 'ui-design', action: 'create', input: { output: 'image', device: 'mobile', viewport: { width: 390, height: 844 } } },
      }),
    });
    const conflicting = await conflictingResponse.json() as { code: string };

    expect(firstResponse.status).toBe(201);
    expect(replayResponse.status).toBe(200);
    expect(first.created).toBe(true);
    expect(replay).toMatchObject({ protocolVersion: PROTOCOL_VERSION, created: false, run: { runId: first.run.runId } });
    expect(conflictingResponse.status).toBe(409);
    expect(conflicting.code).toBe('REQUEST_ID_CONFLICT');
    expect(runtimeStartCount).toBe(1);
    expect(await runStore.list()).toHaveLength(1);
    expect(database.db.prepare('SELECT COUNT(*) AS count FROM creative_sessions').get()).toEqual({ count: 1 });
  });

  it('rejects run requests without a valid project identity', async () => {
    daemon = await startDaemonServer({
      dataDirectory,
      runStore: new InMemoryRunStore(),
      runtimeRegistry: new RuntimeRegistry([scriptedRuntime]),
    });
    const response = await fetch(`${daemon.url}/v1/runs`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ ...createRunRequest(), projectId: '../escape' }),
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ code: 'INVALID_PROJECT_ID' });
  });

  it('removes every run for a project when the project is deleted', async () => {
    const runStore = new InMemoryRunStore();

    daemon = await startDaemonServer({ dataDirectory, runStore });
    const daemonURL = new URL(daemon.url).origin;
    const workspace = await createWorkspace(daemonURL);
    const other = await createWorkspace(daemonURL);

    // Seed one active run, one already-terminal run for the doomed project, and a
    // run from an unrelated project that must survive the deletion.
    await runStore.create({ runId: 'run-active', projectId: workspace.projectId, conversationId: workspace.conversationId, runtimeId: 'test', agentId: 'agent', task: { kind: 'agent' }, clientRequestId: 'req-active', requestMessage: 'x', requestHash: 'a'.repeat(64), snapshotId: workspace.canvasContentHash });
    await runStore.setStatus('run-active', 'running');
    await runStore.create({ runId: 'run-terminal', projectId: workspace.projectId, conversationId: workspace.conversationId, runtimeId: 'test', agentId: 'agent', task: { kind: 'agent' }, clientRequestId: 'req-terminal', requestMessage: 'y', requestHash: 'b'.repeat(64), snapshotId: workspace.canvasContentHash });
    await runStore.setStatus('run-terminal', 'completed');
    await runStore.create({ runId: 'run-other', projectId: other.projectId, conversationId: other.conversationId, runtimeId: 'test', agentId: 'agent', task: { kind: 'agent' }, clientRequestId: 'req-other', requestMessage: 'z', requestHash: 'c'.repeat(64), snapshotId: other.canvasContentHash });
    await runStore.setStatus('run-other', 'running');

    const deleted = await fetch(`${daemonURL}/v1/projects/${workspace.projectId}`, { method: 'DELETE' });

    expect(deleted.status).toBe(204);

    expect((await runStore.list()).map(run => run.runId).sort()).toEqual(['run-other']);
    await expect(runStore.get('run-active')).resolves.toBeUndefined();
    await expect(runStore.get('run-terminal')).resolves.toBeUndefined();
    await expect(runStore.get('run-other')).resolves.toMatchObject({ projectId: other.projectId });

    // The deleted project's client-request index is cleared, so reusing it creates a fresh run.
    const recreated = await runStore.create({ runId: 'run-recreated', projectId: workspace.projectId, conversationId: workspace.conversationId, runtimeId: 'test', agentId: 'agent', task: { kind: 'agent' }, clientRequestId: 'req-active', requestMessage: 'x', requestHash: 'a'.repeat(64), snapshotId: workspace.canvasContentHash });

    expect(recreated.created).toBe(true);
    expect(recreated.run.runId).toBe('run-recreated');
  });

  it('removes only the deleted project media progress directories', async () => {
    const database = new AgentDatabase(dataDirectory);

    daemon = await startDaemonServer({ dataDirectory, database, runStore: new InMemoryRunStore() });
    const first = await createWorkspace(daemon.url);
    const second = await createWorkspace(daemon.url);
    const tasks = new MediaTaskStore(database, dataDirectory);
    const createTask = (projectId: string) => tasks.create(projectId, {
      protocolVersion: PROTOCOL_VERSION, clientRequestId: 'media-request', surface: 'video', providerId: 'custom-gateway', model: 'model', prompt: 'test',
    })!.task;
    const removed = createTask(first.projectId);
    const retained = createTask(second.projectId);

    tasks.appendProgress(removed.id, 'Submitted', 5, 'upstream-1');
    tasks.appendProgress(retained.id, 'Submitted', 5, 'upstream-2');

    expect((await fetch(`${daemon.url}/v1/projects/${first.projectId}`, { method: 'DELETE' })).status).toBe(204);
    await expect(stat(path.join(dataDirectory, 'media', removed.id))).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(stat(path.join(dataDirectory, 'media', retained.id, 'progress.jsonl'))).resolves.toBeDefined();
  });
  it('streams a video larger than the JSON request limit into project assets', async () => {
    daemon = await startDaemonServer({ dataDirectory, runStore: new InMemoryRunStore() });
    const workspace = await createWorkspace(daemon.url);
    const video = Buffer.alloc(33 * 1024 * 1024);

    video.write('ftypisom', 4);
    const uploaded = await fetch(`${daemon.url}/v1/projects/${workspace.projectId}/assets/binary?name=large.mp4`, {
      method: 'POST', headers: { ...jsonHeaders, 'content-type': 'application/octet-stream' }, body: video, signal: AbortSignal.timeout(20_000),
    });

    expect(uploaded.status).toBe(201);
    const result = await uploaded.json() as { asset: { path: string; size: number; mimeType: string } };

    expect(result.asset).toMatchObject({ size: video.length, mimeType: 'video/mp4' });
    const resourceHash = /^artis-resource:([a-f0-9]{64})/.exec(result.asset.path)![1];
    const response = await fetch(`${daemon.url}/v1/projects/${workspace.projectId}/resources/${resourceHash}`, { headers: { origin: jsonHeaders.origin }, signal: AbortSignal.timeout(20_000) });

    expect(response.status).toBe(200);
    expect(response.headers.get('content-length')).toBe(String(video.length));
    expect(createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex')).toBe(createHash('sha256').update(video).digest('hex'));
  });
  it('removes every run for a conversation when the conversation is deleted', async () => {
    const runStore = new InMemoryRunStore();

    daemon = await startDaemonServer({ dataDirectory, runStore });
    const daemonURL = new URL(daemon.url).origin;
    const workspace = await createWorkspace(daemonURL);
    const otherConversation = await fetch(`${daemonURL}/v1/projects/${workspace.projectId}/conversations`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, titleSource: 'default', title: '' }) });
    const otherConversationId = (await otherConversation.json() as { conversation: { id: string } }).conversation.id;
    const other = await createWorkspace(daemonURL);

    // Seed one active run and one terminal run for the doomed conversation, a run
    // for a sibling conversation in the same project, and a run from another project.
    await runStore.create({ runId: 'run-active', projectId: workspace.projectId, conversationId: workspace.conversationId, runtimeId: 'test', agentId: 'agent', task: { kind: 'agent' }, clientRequestId: 'req-active', requestMessage: 'x', requestHash: 'a'.repeat(64), snapshotId: workspace.canvasContentHash });
    await runStore.setStatus('run-active', 'running');
    await runStore.create({ runId: 'run-terminal', projectId: workspace.projectId, conversationId: workspace.conversationId, runtimeId: 'test', agentId: 'agent', task: { kind: 'agent' }, clientRequestId: 'req-terminal', requestMessage: 'y', requestHash: 'b'.repeat(64), snapshotId: workspace.canvasContentHash });
    await runStore.setStatus('run-terminal', 'completed');
    await runStore.create({ runId: 'run-sibling', projectId: workspace.projectId, conversationId: otherConversationId, runtimeId: 'test', agentId: 'agent', task: { kind: 'agent' }, clientRequestId: 'req-sibling', requestMessage: 'z', requestHash: 'c'.repeat(64), snapshotId: workspace.canvasContentHash });
    await runStore.setStatus('run-sibling', 'running');
    await runStore.create({ runId: 'run-other', projectId: other.projectId, conversationId: other.conversationId, runtimeId: 'test', agentId: 'agent', task: { kind: 'agent' }, clientRequestId: 'req-other', requestMessage: 'w', requestHash: 'd'.repeat(64), snapshotId: other.canvasContentHash });

    const deleted = await fetch(`${daemonURL}/v1/projects/${workspace.projectId}/conversations/${workspace.conversationId}`, { method: 'DELETE', headers: jsonHeaders });

    expect(deleted.status).toBe(204);

    expect((await runStore.list()).map(run => run.runId).sort()).toEqual(['run-other', 'run-sibling']);
    await expect(runStore.get('run-active')).resolves.toBeUndefined();
    await expect(runStore.get('run-terminal')).resolves.toBeUndefined();
    await expect(runStore.get('run-sibling')).resolves.toMatchObject({ conversationId: otherConversationId });
    await expect(runStore.get('run-other')).resolves.toMatchObject({ projectId: other.projectId });

    // The deleted conversation's client-request index is cleared, so reusing it creates a fresh run.
    const recreated = await runStore.create({ runId: 'run-recreated', projectId: workspace.projectId, conversationId: workspace.conversationId, runtimeId: 'test', agentId: 'agent', task: { kind: 'agent' }, clientRequestId: 'req-active', requestMessage: 'x', requestHash: 'a'.repeat(64), snapshotId: workspace.canvasContentHash });

    expect(recreated.created).toBe(true);
    expect(recreated.run.runId).toBe('run-recreated');
  });

  it('exposes a non-loopback agent-facing URL for sandboxed runtimes', async () => {
    // The codex runtime's Seatbelt sandbox blocks 127.0.0.1 even with network
    // enabled, so the daemon must report a non-loopback URL to its run children.
    // Here the agent host is pinned deterministically (no LAN auto-detection).
    daemon = await startDaemonServer({
      dataDirectory,
      host: '0.0.0.0',
      agentHost: '198.51.100.10',
      runStore: new InMemoryRunStore(),
    });
    expect(daemon.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(daemon.agentUrl).toBe(`http://198.51.100.10:${new URL(daemon.url).port}`);
  });
});
