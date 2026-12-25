import { prepareRegeneration } from '@galacean/artis-plugins/media-generation/server/index';
import express from 'express';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { ConversationStore } from '@galacean/artis-app-server/storage/conversation-store';
import { AgentDatabase } from '@galacean/artis-app-server/storage/database';
import { ProjectStore } from '@galacean/artis-app-server/storage/project-store';
import { CreativeSessionService } from '@galacean/artis-app-server/creative/creative-session-service';
import { createMediaRouter } from '@galacean/artis-app-server/http/media-routes';
import type { MediaService } from '@galacean/artis-app-server/media/media-service';
import type { RunService } from '@galacean/artis-app-server/runs/run-service';
import { createRunsRouter } from '@galacean/artis-app-server/routes/runs';
import type { CreateRunRequest, MediaTaskRecord } from '@galacean/artis-app-protocol';

describe('direct media generation', () => {
  let server: Server | undefined;
  let database: AgentDatabase | undefined;

  afterEach(async () => {
    if (server) {
      await new Promise<void>(resolve => server!.close(() => resolve()));
      server = undefined;
    }
    database?.close();
    database = undefined;
  });

  it('creates a direct media task without a generation authorization credential', async () => {
    database = new AgentDatabase(undefined, ':memory:');
    await database.initialize();
    const projects = new ProjectStore(database);
    const project = projects.create({ titleSource: 'user', title: 'Media authorization' });
    const create = vi.fn(() => ({
      protocolVersion: PROTOCOL_VERSION,
      created: true,
      task: {
        id: 'media-1', projectId: project.id, clientRequestId: 'request-1', status: 'queued', surface: 'image',
        providerId: 'custom-image', model: 'configured-image', request: { prompt: 'Expand the image' }, progress: [],
        startedAt: new Date().toISOString(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      },
    }));
    const media = { create } as unknown as MediaService;
    const app = express();

    app.use(express.json());
    app.use(createMediaRouter(media, projects, {} as RunService));
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server!.once('listening', () => resolve()));
    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Test HTTP server did not bind a TCP port.');
    }
    const baseURL = `http://127.0.0.1:${address.port}`;
    const request = {
      protocolVersion: PROTOCOL_VERSION,
      clientRequestId: 'request-1',
      surface: 'image',
      providerId: 'custom-image',
      model: 'configured-image',
      prompt: 'Expand the image',
      assetName: '原图扩展',
      inputAssetPaths: ['artis-resource:08538fa514697d29173eb7b7e9980939c4a4400d6707f6b646b2cfa93e2d949c.png'],
      maskAssetPath: 'artis-resource:30645e7f0f0b62d2b60e79b2e85077e45c41e256fdf73855f75b1c274a674ef9.png',
      options: { size: '1024x1024' },
    };
    const generateURL = `${baseURL}/v1/projects/${project.id}/media/generate`;
    const response = await fetch(generateURL, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request),
    });

    expect(response.status).toBe(202);
    expect(create).toHaveBeenCalledOnce();
  });

  it('stores canvas renders through the active run-scoped render endpoint', async () => {
    database = new AgentDatabase(undefined, ':memory:');
    await database.initialize();
    const projects = new ProjectStore(database);
    const project = projects.create({ titleSource: 'user', title: 'Canvas render storage' });
    const assetPath = `artis-preview:${'a'.repeat(64)}`;
    const uploadCanvasRender = vi.fn(async () => ({ path: assetPath, fileName: 'canvas-render.png', mimeType: 'image/png', size: 12 }));
    const assertCanvasRenderUploadAllowed = vi.fn(async () => {});
    const app = express();

    app.use(createMediaRouter(
      { uploadCanvasRender } as unknown as MediaService,
      projects,
      { assertCanvasRenderUploadAllowed } as unknown as RunService,
    ));
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server!.once('listening', () => resolve()));
    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Test HTTP server did not bind a TCP port.');
    }
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/projects/${project.id}/runs/run-1/canvas-renders`, {
      method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: Buffer.from('png'),
    });

    expect(response.status).toBe(201);
    expect(assertCanvasRenderUploadAllowed).toHaveBeenCalledExactlyOnceWith('run-1', project.id);
    await expect(response.json()).resolves.toMatchObject({ asset: { path: assetPath, mimeType: 'image/png' } });
    expect(uploadCanvasRender).toHaveBeenCalledOnce();
  });

  it('records regeneration against a new creative session and rejects tasks outside the project', async () => {
    database = new AgentDatabase(undefined, ':memory:');
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'user', title: 'Regeneration' });
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const sessions = new CreativeSessionService(database);
    const task: MediaTaskRecord = {
      id: 'media-source', projectId: project.id, clientRequestId: 'original-request', status: 'done',
      surface: 'image', providerId: 'custom-image', model: 'configured-image',
      request: { prompt: 'Original prompt', assetName: '海报', inputAssetPaths: ['artis-resource:0108a8a6f1579993e4df2e99cb407d929ce3711bd5947609489e9f983c1bd48a.png'], options: { size: '1024x1024' } },
      progress: [], file: { path: 'artis-resource:7d3ec5e5dec5cdd98ca75e97a807b1f2a0ae4f26e3688636936661a4d97d93ea.png', mimeType: 'image/png', size: 1 },
      startedAt: new Date().toISOString(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    const createRun = vi.fn(async (input: CreateRunRequest, internal: { creativeExecution: { sessionId: string; briefVersion: number }; hiddenInstruction: string }) => {
      expect(input.message).toBe('请重新生成“海报”。');
      expect(internal.hiddenInstruction).toContain('"prompt":"Original prompt"');
      expect(internal.hiddenInstruction).toContain('"inputAssetPaths":["artis-resource:0108a8a6f1579993e4df2e99cb407d929ce3711bd5947609489e9f983c1bd48a.png"]');
      expect(internal.creativeExecution).toMatchObject({ briefVersion: 1 });
      expect(sessions.listSessions(project.id, conversation.id)[0]).toMatchObject({ sessionId: internal.creativeExecution.sessionId, state: 'executing' });

      return { created: true, run: { runId: 'regenerated-run' } };
    });
    const app = express();

    app.use(express.json());
    app.use(createRunsRouter({
      createRun,
      preparePluginTask: (request: CreateRunRequest) => prepareRegeneration(request, {
        creative: sessions, media: { get: (id: string) => id === task.id ? task : undefined } as never,
      }),
    } as unknown as RunService, { get: () => ({}) } as unknown as ProjectStore));
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server!.once('listening', () => resolve()));
    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Test HTTP server did not bind a TCP port.');
    }
    const request: CreateRunRequest = {
      protocolVersion: PROTOCOL_VERSION, projectId: project.id, conversationId: conversation.id,
      clientRequestId: 'regenerate-request', message: '请重新生成“海报”。', runtimeId: 'openai', agentId: 'plugin',
      task: { kind: 'plugin', pluginId: 'media-generation', action: 'regenerate', input: { taskId: task.id } }, canvasRevision: 0, canvasVersion: 0, canvasContentHash: 'a'.repeat(64),
      canvasSnapshot: {
        protocolVersion: PROTOCOL_VERSION, canvasRevision: 0, snapshotId: 'snapshot-regenerate', capturedAt: new Date().toISOString(),
        document: { elements: [] }, selection: { selectedIds: [] }, viewport: { zoom: 1, x: 0, y: 0 },
        capabilities: { commands: [], readOnly: true, maxCommands: 0 },
      },
    };
    const post = (body: CreateRunRequest) => fetch(`http://127.0.0.1:${address.port}/v1/runs`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });

    expect((await post({ ...request, projectId: 'another-project' })).status).toBe(404);
    expect(createRun).not.toHaveBeenCalled();
    expect((await post(request)).status).toBe(201);
    expect(createRun).toHaveBeenCalledOnce();
    expect(task.request.prompt).toBe('Original prompt');
  });

  it('keeps export parameters out of the user message and forwards them as hidden task context', async () => {
    database = new AgentDatabase(undefined, ':memory:');
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'user', title: 'Export regeneration' });
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const createRun = vi.fn(async (_input: CreateRunRequest, internal?: { hiddenInstruction?: string }) => {
      expect(internal?.hiddenInstruction).toContain('"format":"psd"');
      expect(internal?.hiddenInstruction).toContain('"itemIds":["item-1"]');

      return { created: true, run: { runId: 'export-regenerated-run' } };
    });
    const app = express();

    app.use(express.json());
    app.use(createRunsRouter({ createRun } as unknown as RunService, { get: () => ({}) } as unknown as ProjectStore));
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server!.once('listening', () => resolve()));
    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Test HTTP server did not bind a TCP port.');
    }
    const message = '请重新导出“Layers.psd”。';
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/runs`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
        protocolVersion: PROTOCOL_VERSION, projectId: project.id, conversationId: conversation.id,
        clientRequestId: 'export-regenerate-request', message, runtimeId: 'openai', agentId: 'agent',
        task: { kind: 'agent', regenerateExport: { format: 'psd', itemIds: ['item-1'] } },
        canvasRevision: 0, canvasVersion: 0, canvasContentHash: 'a'.repeat(64),
        canvasSnapshot: {
          protocolVersion: PROTOCOL_VERSION, canvasRevision: 0, snapshotId: 'snapshot-export', capturedAt: new Date().toISOString(),
          document: { elements: [] }, selection: { selectedIds: [] }, viewport: { zoom: 1, x: 0, y: 0 },
          capabilities: { commands: [], readOnly: false, maxCommands: 0 },
        },
      }),
    });

    expect(response.status).toBe(201);
    expect(createRun.mock.calls[0][0].message).toBe(message);
    expect(createRun).toHaveBeenCalledOnce();
  });
});
