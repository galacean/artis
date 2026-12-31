import { createOfficialServerPlugins } from '@galacean/artis-plugins/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, readdir, rm, mkdir, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { CanvasCommandResult, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import type { RunSSEEvent, RunTask } from '@galacean/artis-app-protocol';
import { LocalWorkspaceProvider } from '@galacean/artis-workspace/node';
import { startAppServer } from '../src/server.js';
import type { AppServer } from '../src/server.js';
import { createTokenAccessPolicy } from '../src/http/token-access-policy.js';
import { createCanvasHostTools } from '../src/runtimes/canvas-host-tools.js';
import { createHostToolRegistry } from '../src/runtimes/host-tool-definitions.js';
import { resolveWorkspaceDirectory } from '../src/storage/project-directory.js';
import type { AgentRuntimeLaunchContext } from '../src/runtimes/types.js';
import type { AgentRuntimeEventSink } from '../src/runtimes/types.js';
import type { ToolTokenStore } from '../src/security/tool-token-store.js';
import type { RunService } from '../src/runs/run-service.js';

const secret = 'app-service-mcp-integration-secret-32-characters';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZxkAAAAASUVORK5CYII=', 'base64');
let server: AppServer | undefined;
let directory: string | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
  if (directory) {
    await rm(directory, { recursive: true, force: true });
  }
});

async function setup(readOnly = false, workspace = false, task: RunTask = { kind: 'agent' }, fullTools = workspace) {
  directory = await mkdtemp(path.join(tmpdir(), 'remote-canvas-mcp-'));
  let token = '';
  let tokens!: ToolTokenStore;
  let runs!: RunService;
  let sink!: AgentRuntimeEventSink;
  let active!: AgentRuntimeLaunchContext;
  let media!: import('../src/media/media-service.js').MediaService;

  server = await startAppServer({
    plugins: createOfficialServerPlugins(),
    dataDirectory: directory,
    accessPolicy: createTokenAccessPolicy(secret, []),
    configure: context => {
      tokens = context.toolTokens;
      media = context.mediaService;

      return { workspaceProviders: { local: new LocalWorkspaceProvider(identity => resolveWorkspaceDirectory(identity, directory)) }, runtimes: [{
        ...(workspace ? { preparation: { workspace: { provider: 'local', instructionFormat: 'AGENTS.md' as const } } } : {}),
        descriptor: { id: 'remote-fixture', displayName: 'Remote fixture', kind: 'remote-agent', protocolVersion: 1, capabilities: ['canvas-host-tools'] },
        detect: async () => ({ runtimeId: 'remote-fixture', available: true }),
        start: async (_input, output, launch) => {
          active = launch;
          token = launch.toolEnvironment!.ARTIS_TOOL_TOKEN!;
          sink = output;

          return {};
        },
        cancel: async () => {},
      }] };
    },
    configureHostTools: services => {
      runs = services.runs;

      return fullTools ? createHostToolRegistry(services) : createCanvasHostTools(services);
    },
  });
  const base = server.url;
  const headers = { authorization: `Bearer ${secret}`, 'content-type': 'application/json' };
  const call = async (route: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') => {
    const response = await fetch(base + route, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const result = await response.json();

    expect(response.ok, JSON.stringify(result)).toBe(true);

    return result;
  };
  const { project } = await call('/v1/projects', { protocolVersion: 1, titleSource: 'user', title: 'Remote MCP' });
  const items = [{ id: 'title', type: 'richtext', name: 'Title', property: { text: 'Hello', width: 300, height: 48, fontSize: 40 } }];
  const canvas = await call(`/v1/projects/${project.id}/canvas`, { protocolVersion: 1, mutationId: 'seed', expectedVersion: 0, expectedHash: null, items }, 'PUT');
  const { conversation } = await call(`/v1/projects/${project.id}/conversations`, { protocolVersion: 1, titleSource: 'user', title: 'Tools' });
  const snapshot: CanvasSnapshot = {
    protocolVersion: 1, canvasRevision: 1, snapshotId: 'snapshot-1', capturedAt: new Date().toISOString(),
    document: { elements: [{ id: 'title', type: 'richtext', visible: true, locked: false, properties: { text: 'Hello' } }] },
    selection: { selectedIds: ['title'] }, viewport: { x: 0, y: 0, zoom: 1 },
    capabilities: { commands: ['item.updateProperty'], readOnly, maxCommands: 1 },
  };
  const { run } = await call('/v1/runs', {
    protocolVersion: 1, projectId: project.id, conversationId: conversation.id, clientRequestId: 'fixture',
    runtimeId: 'remote-fixture', agentId: 'agent', task, message: '你好',
    canvasRevision: 1, canvasVersion: canvas.version, canvasContentHash: canvas.contentHash, canvasSnapshot: snapshot,
  });
  const mcp = (method: string, params?: unknown, accessToken = token) => fetch(base + '/v1/mcp', {
    method: 'POST', headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const events = async (): Promise<RunSSEEvent[]> => (await (await fetch(`${base}/v1/runs/${run.runId}/history?all=true`, {
    headers: { ...headers, 'x-artis-conversation-id': conversation.id },
  })).json()).events;
  const waitEvent = async (type: string) => {
    let found: Extract<RunSSEEvent, { type: 'agent' }> | undefined;

    await vi.waitFor(async () => {
      found = (await events()).find(event => event.type === 'agent' && event.payload.type === type) as typeof found;
      expect(found).toBeDefined();
    });

    return found!;
  };

  return { media, current: () => ({ active, sink, token }), base, call, headers, project, conversation, items, canvas, snapshot, run, token, tokens, runs, sink, mcp, events, waitEvent };
}

describe('remote Canvas MCP through the App Service access policy', () => {
  it('packages examples as inert attachments, verifies before install, and activates only reviewed skills', async () => {
    const app = await setup(false, true);
    const { project, conversation, snapshot } = app;
    const post = async (name: string, args: unknown) => {
      const response = await app.mcp('tools/call', { name, arguments: args }, app.current().token);

      return response.json();
    };
    const answered = new Set<string>();
    const check = async (ok: boolean) => {
      let requestId = '';

      await vi.waitFor(async () => {
        for (const event of await app.events()) {
          if (event.type === 'agent' && event.payload.type === 'plugin_check_request' && !answered.has(event.payload.requestId)) {
            requestId = event.payload.requestId;
          }
        }
        expect(requestId).toBeTruthy();
      });
      answered.add(requestId);
      const url = '/v1/projects/' + project.id + '/runs/' + app.run.runId + '/renderer-checks/' + requestId;
      const { renderers } = await app.call(url);

      expect(renderers[0].sample.name).toBeTruthy();
      await app.call(url, { ok, error: 'No visible output' });

      return url;
    };
    const pack = async (exampleName: string) => {
      const example = await post('skill_reference', { skillId: 'create-artis-plugin', reference: 'references/' + exampleName + '.json' });
      const input = JSON.parse(JSON.parse(example.result.content[0].text).content);
      const request = post('extension_package', { package: input });
      const url = input.contributes.renderers.length ? await check(true) : undefined;
      const created = await request;

      if (url) { expect((await fetch(app.base + url, { headers: app.headers })).status).toBe(404); }

      expect(created.result?.isError, JSON.stringify(created)).toBe(false);
      const receipt = JSON.parse(created.result.content[0].text);
      const saved = await app.call('/v1/projects/' + project.id + '/canvas');
      const artifact = saved.items.find((item: { id: string }) => item.id === receipt.itemIds[0]);
      const resource = artifact.extension.artisWorkspace.resources[0];

      expect(receipt.installed).toBe(false);
      expect(resource.path).toMatch(/\.artis-plugin\.json$/);
      const payload = await app.call('/v1/projects/' + project.id + '/resources/' + resource.hash);

      expect(payload).toEqual(input);

      return payload;
    };
    const viewer = await pack('renderer-only');

    const broken = structuredClone(viewer);

    broken.id = 'broken';
    broken.contributes.renderers[0].script = 'window.renderViewer = () => {};';
    const rejectedProbe = post('extension_package', { package: broken });

    await check(false);
    expect(JSON.stringify(await rejectedProbe)).toContain('No visible output');
    expect(JSON.stringify(await app.call('/v1/projects/' + project.id + '/canvas'))).not.toContain('plugin-broken');
    viewer.contributes.renderers[0].script = 'window.renderViewer = () => import("https://example.invalid/lib");';
    expect(JSON.stringify(await post('extension_package', { package: viewer }))).toContain('INVALID_ARGUMENTS');
    const rejected = await fetch(app.base + '/v1/plugins', { method: 'POST', headers: app.headers, body: JSON.stringify(viewer) });

    expect(rejected.status).toBe(400);
    await pack('skill-only');
    const plugin = await pack('combined');
    const id = 'user-' + plugin.id;
    const invalid = await fetch(app.base + '/v1/plugins', { method: 'POST', headers: app.headers, body: JSON.stringify({ ...plugin, tools: ['unauthorized'] }) });

    expect(invalid.status).toBe(400);
    expect((await app.call('/v1/plugins', plugin)).enabled.some((item: { id: string }) => item.id === id)).toBe(false);
    const stale = await fetch(app.base + '/v1/plugins/' + id, { method: 'PUT', headers: app.headers, body: JSON.stringify({
      enabled: true, expectedFingerprint: '0'.repeat(64),
    }) });

    expect(stale.status).toBe(409);
    expect((await app.call('/v1/plugins')).enabled.some((item: { id: string }) => item.id === id)).toBe(false);
    const fingerprint = (await app.call('/v1/plugins')).installed.find((item: { id: string }) => item.id === id).userPackage.fingerprint;

    await app.call('/v1/plugins/' + id, { enabled: true, expectedFingerprint: fingerprint }, 'PUT');
    expect(app.current().active.builtInSkills.skills.some(skill => skill.id === id + '--create')).toBe(false);
    await app.sink.end('completed');
    const canvas = await app.call('/v1/projects/' + project.id + '/canvas');
    const event = await app.waitEvent('work_results');

    expect(event.payload).toMatchObject({ results: { items: expect.arrayContaining([expect.objectContaining({
      workId: 'plugin-checklist', status: 'saved', pluginPackage: expect.objectContaining({ hash: fingerprint }),
    })]) } });

    await app.call('/v1/runs', {
      protocolVersion: 1, projectId: project.id, conversationId: conversation.id, clientRequestId: 'meeting',
      runtimeId: 'remote-fixture', agentId: 'agent', task: { kind: 'agent' }, message: 'Meeting actions',
      canvasRevision: 1, canvasVersion: canvas.version, canvasContentHash: canvas.contentHash, canvasSnapshot: snapshot,
    });
    const catalog = await app.call('/v1/plugins');
    const entry = catalog.enabled.find((item: { id: string }) => item.id === id);
    const url = '/v1/plugins/' + id + '/renderers/' + entry.userPackage.renderers[0].hash;

    expect(JSON.stringify(catalog)).not.toContain('window.renderViewer');
    expect((await app.call(url)).script).toBe(plugin.contributes.renderers[0].script);
    expect(entry.views[0].type).toBe('user-checklist.list');
    const skill = await post('skill_reference', { skillId: entry.skills[0], reference: 'SKILL.md' });

    expect(JSON.parse(skill.result.content[0].text).content).toContain(plugin.contributes.skills[0].instructions);
    await app.call('/v1/plugins/' + id, { enabled: false }, 'PUT');
    expect((await fetch(app.base + url, { headers: app.headers })).status).toBe(404);
    await app.current().sink.end('completed');
    await app.call('/v1/plugins/' + id, undefined, 'DELETE');
    expect((await app.call('/v1/plugins')).installed.some((item: { id: string }) => item.id === id)).toBe(false);
  });

  it('publishes after a 16-minute tool gap and can still query the work three hours into the run', async () => {
    const app = await setup(false, true);
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 969_066);

    try {
      const result = await app.mcp('tools/call', { name: 'slides_publish', arguments: {
        id: 'deck', title: 'Long generation',
        pages: ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><text>Page 1</text></svg>'],
      } });

      expect(result.status).toBe(200);
      expect(JSON.parse((await result.json()).result.content[0].text)).toMatchObject({ pageCount: 1, itemIds: ['node-deck'] });
      clock.mockReturnValue(now + 3 * 60 * 60_000);
      const list = await app.mcp('tools/call', { name: 'work_list', arguments: { query: 'deck' } });

      expect(list.status).toBe(200);
      expect(JSON.parse((await list.json()).result.content[0].text)).toMatchObject({ total: 1 });
    } finally {
      clock.mockRestore();
    }
    await app.sink.end('completed');
    expect(app.tokens.validateAny(app.token)).toBeUndefined();
  });

  it('issues independent credentials for successive runs in one conversation', async () => {
    const app = await setup();
    const { project, conversation, canvas, snapshot, token } = app;

    app.tokens.restrictRun(app.run.runId, ['project:read']);
    await app.sink.end('completed');
    const { run } = await app.call('/v1/runs', {
      protocolVersion: 1, projectId: project.id, conversationId: conversation.id, clientRequestId: 'second',
      runtimeId: 'remote-fixture', agentId: 'agent', task: { kind: 'agent' }, message: 'Continue',
      canvasRevision: 1, canvasVersion: canvas.version, canvasContentHash: canvas.contentHash, canvasSnapshot: snapshot,
    });
    const second = app.current();

    expect(second.token).not.toBe(token);
    expect(app.tokens.requireGrant(second.token)).toMatchObject({
      runId: run.runId, projectId: project.id, conversationId: conversation.id, scopes: expect.arrayContaining(['canvas:inspect']),
    });
    const stale = await app.mcp('tools/list', undefined, token);

    expect(stale.status).toBe(401);
    expect(await stale.json()).toMatchObject({ code: 'TOOL_TOKEN_INVALID' });
    expect((await app.mcp('tools/list')).status).toBe(200);
    await second.sink.fail('RUNTIME_FAILED', 'Execution stopped');
    expect((await app.mcp('tools/list')).status).toBe(401);
  });

  it('publishes SVG pages as one work, refuses invalid edits, and revises the existing card', async () => {
    const app = await setup(false, true);
    const publish = async (input: unknown) => {
      const response = await app.mcp('tools/call', { name: 'slides_publish', arguments: input });

      return response.json();
    };
    const page = (label: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><text x="80" y="160">${label}</text></svg>`;
    const original = { id: 'pitch', title: 'Artis "Roadmap"', pages: [page('One'), page('Two')] };
    const get = async (input: unknown) => {
      const result = await publish(input);

      expect(result.result?.isError, JSON.stringify(result)).toBe(false);

      return JSON.parse(result.result.content[0].text);
    };

    const local = path.join(app.current().active.projectCwd, 'output', 'taken');

    await mkdir(local, { recursive: true });
    await writeFile(path.join(local, 'keep.txt'), 'draft');
    expect(JSON.stringify(await publish({ ...original, id: 'taken' }))).toContain('FILE_CONFLICT');
    expect(await readFile(path.join(local, 'keep.txt'), 'utf8')).toBe('draft');
    expect(app.current().active.builtInSkills.skills.map(skill => skill.id)).toContain('slides');
    const saved = await get(original);

    expect(saved).toMatchObject({ pageCount: 2, unchanged: false });
    expect(saved.itemIds).toHaveLength(1);
    expect(await get(original)).toMatchObject({ version: saved.version, unchanged: true });
    const invalid = await publish({ ...original, pages: [page('One'), '<svg>'], expectedVersion: saved.version });

    expect(JSON.stringify(invalid)).toContain('Page 2');
    const revised = await get({ ...original, pages: [page('Edited')], expectedVersion: saved.version });

    expect(revised).toMatchObject({ pageCount: 1, itemIds: saved.itemIds });
    expect(revised.version).not.toBe(saved.version);
    expect(JSON.stringify(await publish({ ...original, expectedVersion: saved.version }))).toContain('SOURCE_CONFLICT');
    const canvas = await app.call('/v1/projects/' + app.project.id + '/canvas');
    const item = canvas.items.find((entry: { id: string }) => entry.id === saved.itemIds[0]);

    expect(item.name).toBe(original.title);
    expect(item.extension.artisWorkspace.viewType).toBe('slides.deck');
    expect(item.extension.artisWorkspace.resources).toHaveLength(2);
    await app.sink.end('completed');
  });

  it('imports svg_final numerically without changing the originals or reading links', async () => {
    const app = await setup(false, true);
    const folder = 'scratch/talk/svg_final';
    const base = app.current().active.projectCwd;
    const publish = async (directory: string) => (await app.mcp('tools/call', {
      name: 'slides_publish', arguments: { id: 'talk', title: 'Talk', directory },
    })).json();

    await mkdir(path.join(base, folder), { recursive: true });
    for (const value of ['10', '02', '01']) {
      await writeFile(path.join(base, folder, value + '.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900"><text>${value}</text></svg>`);
    }
    expect(JSON.stringify(await publish('scratch/../works'))).toContain('PATH_INVALID');
    await symlink(path.join(base, folder, '01.svg'), path.join(base, folder, '03.svg'));
    expect(JSON.stringify(await publish(folder))).toContain('SYMLINK_REJECTED');
    await rm(path.join(base, folder, '03.svg'));
    const result = await publish(folder);

    expect(result.result?.isError, JSON.stringify(result)).toBe(false);
    expect(JSON.parse(await readFile(path.join(base, 'output/talk/deck.json'), 'utf8')).slides).toEqual([
      { src: 'svg_final/01.svg' }, { src: 'svg_final/02.svg' }, { src: 'svg_final/10.svg' },
    ]);
    expect((await readdir(path.join(base, folder))).sort()).toEqual(['01.svg', '02.svg', '10.svg']);
    await app.sink.end('completed');
  });

  it('removes standalone media tools and skills on the next run while UI Design can still publish a generated image', async () => {
    const app = await setup(false, true);
    const { project, conversation, canvas, snapshot } = app;
    const mediaPlugin = '/v1/plugins/media-generation';
    const tools = async () => (await (await app.mcp('tools/list', {}, app.current().token)).json()).result.tools.map((tool: { name: string }) => tool.name);
    const start = async (clientRequestId: string) => app.call('/v1/runs', {
      protocolVersion: 1, projectId: project.id, conversationId: conversation.id, clientRequestId,
      runtimeId: 'remote-fixture', agentId: 'agent', task: { kind: 'agent' }, message: 'Create a visual',
      canvasRevision: 1, canvasVersion: canvas.version, canvasContentHash: canvas.contentHash, canvasSnapshot: snapshot,
    });
    const skillNames = () => app.current().active.builtInSkills.skills.map(skill => skill.id);

    vi.spyOn(app.media, 'configuration').mockReturnValue({
      protocolVersion: 1, providers: [{ providerId: 'custom-image', credentialSource: 'file', apiKeyConfigured: true, baseUrl: 'https://images.example/v1', models: { image: 'mock' } }],
    });
    vi.spyOn(app.media, 'models').mockReturnValue({
      protocolVersion: 1, providers: [{ id: 'custom-image', label: 'Custom', surfaces: ['image'], hint: '', defaultBaseUrl: '', docsUrl: '' }],
      models: [{ id: 'mock', label: 'Mock', hint: '', providerId: 'custom-image', surface: 'image', capabilities: ['t2i'] }],
    });
    const mediaSettings = await app.call('/v1/media/config');

    expect(await tools()).toEqual(expect.arrayContaining(['media_generate', 'media_repoll', 'ui_workflow_start']));
    await app.call(mediaPlugin, { enabled: false }, 'PUT');
    expect(await tools()).toContain('media_generate');
    expect(skillNames()).toContain('media-generation');
    await app.sink.end('completed');
    await start('without-media-plugin');
    expect(await tools()).not.toContain('media_generate');
    expect(await tools()).not.toContain('media_repoll');
    expect(skillNames()).not.toContain('media-generation');
    expect(skillNames()).toContain('ui-design');
    expect(await app.call('/v1/media/config')).toEqual(mediaSettings);
    expect(app.tokens.validate(app.current().token, 'media:generate')).toBeUndefined();
    const call = async (name: string, args: unknown) => {
      const json = await (await app.mcp('tools/call', { name, arguments: args }, app.current().token)).json();

      expect(json.result?.isError, JSON.stringify(json)).toBe(false);

      return JSON.parse(json.result.content[0].text);
    };
    const task = {
      id: 'generated-banner', projectId: project.id, clientRequestId: 'ui-request', surface: 'image' as const,
      providerId: 'custom-image' as const, model: 'mock', status: 'done' as const, request: { prompt: 'Banner' }, progress: [],
      file: { path: 'artis-resource:' + 'a'.repeat(64) + '.png', size: png.length, mimeType: 'image/png' },
      startedAt: new Date().toISOString(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    const generate = vi.spyOn(app.media, 'create').mockReturnValue({ protocolVersion: 1, task, created: true });

    vi.spyOn(app.media, 'get').mockReturnValue(task);
    vi.spyOn(app.media, 'wait').mockResolvedValue(task);
    vi.spyOn(app.media, 'readProjectImage').mockResolvedValue({ bytes: png, mimeType: 'image/png' });
    let step = await call('ui_workflow_start', { message: 'Make a banner', request: { output: 'image', device: 'desktop' } });

    for (const response of [{ decision: 'ready', summary: 'Banner' }, { prompt: 'Banner' }]) {
      step = await call('ui_workflow_agent_response', { workflowId: step.workflow.workflowId, actionId: step.action.actionId, stateVersion: step.action.stateVersion, response });
    }
    expect(generate).toHaveBeenCalledOnce();
    expect(generate.mock.calls[0]).toMatchObject([project.id, expect.objectContaining({ model: 'mock', prompt: 'Banner' }), undefined]);
    await app.current().sink.end('completed');
    await app.call(mediaPlugin, { enabled: true }, 'PUT');
    await start('with-media-plugin');
    const artifacts = (await call('ui_workflow_read', {})).recentArtifacts;

    expect(artifacts).toContainEqual(expect.objectContaining({ kind: 'image' }));
    expect(skillNames()).toContain('media-generation');
    expect(await tools()).toContain('media_generate');
    expect(generate).toHaveBeenCalledOnce();
    await app.current().sink.end('completed');
  });

  it('pins the MCP and Skill catalog for active runs and refreshes the idle workspace', async () => {
    const app = await setup(false, true);
    const enabled = (await app.call('/v1/plugins')).enabled.map((plugin: { id: string }) => plugin.id);

    expect(enabled).toEqual(['ui-design', 'slides', 'media-generation']);
    const instructions = path.join(app.current().active.projectCwd, 'AGENTS.md');
    const tools = async () => (await (await app.mcp('tools/list')).json()).result.tools.map((tool: { name: string }) => tool.name);

    expect(await tools()).toContain('ui_workflow_start');
    expect(await readFile(instructions, 'utf8')).toContain('ui_workflow_start');
    const disabled = await app.call('/v1/plugins/ui-design', { enabled: false }, 'PUT');

    expect(disabled.enabled.map((plugin: { id: string }) => plugin.id)).toEqual(['slides', 'media-generation']);
    expect(await tools()).toContain('ui_workflow_start');
    expect(await readFile(instructions, 'utf8')).toContain('ui_workflow_start');
    await app.sink.end('completed');
    await vi.waitFor(async () => expect(await readFile(instructions, 'utf8')).not.toContain('ui_workflow_start'));
    await app.call('/v1/plugins/ui-design', { enabled: true }, 'PUT');
    expect(await readFile(instructions, 'utf8')).toContain('ui_workflow_start');
  });

  it.each([true, false])('delivers only authorized files, text or image payloads (workspace=%s)', async workspace => {
    const app = await setup(false, workspace, { kind: 'agent' }, true);
    const upload = async (name: string, bytes: Uint8Array) => {
      const response = await fetch(`${app.base}/v1/projects/${app.project.id}/files?name=${name}`, {
        method: 'POST', headers: { ...app.headers, 'content-type': 'application/octet-stream' }, body: Buffer.from(bytes),
      });

      return (await response.json()).asset.path;
    };
    const get = async (reference: string, mode?: string) =>
      (await (await app.mcp('tools/call', { name: 'resource_fetch', arguments: { reference, mode } })).json()).result;
    const note = await upload('note.txt', Buffer.from('coffee brand'));
    const picture = await upload('photo.png', png);
    const image = await get(picture, 'image');

    expect(image.content[1]).toMatchObject({ type: 'image', data: png.toString('base64'), mimeType: 'image/png' });
    expect(JSON.parse((await get(note, 'text')).content[0].text).untrustedText).toBe('coffee brand');
    expect((await get(note, 'image')).isError).toBe(true);
    const file = await get(note, 'file');

    if (workspace) {
      const { workspacePath } = JSON.parse(file.content[0].text);

      expect(await readFile(path.join(app.current().active.projectCwd, workspacePath), 'utf8')).toBe('coffee brand');
      expect(await get(note)).toEqual(file);
    } else {
      expect(file.isError).toBe(true);
      expect(JSON.stringify(file)).not.toContain('workspacePath');
    }
    expect(JSON.stringify(await app.events())).not.toContain('coffee brand');
    app.tokens.restrictRun(app.run.runId, ['project:read']);
    expect((await app.mcp('tools/call', { name: 'resource_fetch', arguments: { reference: picture } })).status).toBe(403);
  });

  it('discovers only current project inputs, retains aliases and honors a live scope reduction', async () => {
    const app = await setup(false, true);
    const upload = async (name: string, bytes: string, project = app.project.id) => {
      const response = await fetch(`${app.base}/v1/projects/${project}/files?name=${encodeURIComponent(name)}`, {
        method: 'POST', headers: { ...app.headers, 'content-type': 'application/octet-stream' }, body: bytes,
      });

      expect(response.status).toBe(201);

      return (await response.json()).asset.path;
    };
    const query = async (name: string, args: object) => JSON.parse((await (await app.mcp('tools/call', { name, arguments: args })).json()).result.content[0].text);
    const { project } = await app.call('/v1/projects', { protocolVersion: 1, titleSource: 'user', title: 'Other' });
    const foreign = await upload('private.txt', 'private', project.id);
    const first = await upload('Logo.txt', 'first');

    expect(await upload('品牌标志.txt', 'first')).toBe(first);
    await upload('Logo.txt', 'second');
    expect(await query('resource_list', { query: 'logo', type: 'text', limit: 1 })).toMatchObject({ total: 2, nextOffset: 1 });
    expect(await query('resource_list', { query: '品牌' })).toMatchObject({ total: 1, items: [{ reference: first, origins: ['file-upload'] }] });
    expect(await query('resource_inspect', { reference: first })).toMatchObject({ names: { total: 2 } });
    expect(await query('resource_inspect', { reference: foreign })).toMatchObject({ errorCode: 'RESOURCE_NOT_FOUND' });
    expect(await query('resource_list', { projectId: project.id })).toMatchObject({ errorCode: 'INVALID_CATALOG_QUERY' });
    expect(await query('work_list', {})).toMatchObject({ total: 0 });
    app.tokens.restrictRun(app.run.runId, ['canvas:inspect']);
    expect((await app.mcp('tools/call', { name: 'resource_list', arguments: {} })).status).toBe(403);
  });

  it('reads restored canvas content and the restore reason through existing MCP tools without a browser update', async () => {
    const app = await setup();
    const checkpoints = `/v1/projects/${app.project.id}/code-checkpoints`;
    const saved = await app.call(checkpoints, { name: '活动初稿' });

    await app.call(`/v1/projects/${app.project.id}/canvas`, {
      protocolVersion: 1, mutationId: 'after-checkpoint', expectedVersion: app.canvas.version,
      expectedHash: app.canvas.contentHash,
      items: app.items.map(item => ({ ...item, property: { ...item.property, text: 'Newer' } })),
    }, 'PUT');
    expect(await app.call(`${checkpoints}/${saved.id}/restore`, {})).toEqual({ status: 'restored' });
    const response = await app.mcp('tools/call', { name: 'canvas_snapshot', arguments: {} });
    const body = await response.json();

    expect(response.ok).toBe(true);
    expect(body.result.isError).toBe(false);
    expect(JSON.parse(body.result.content[0].text)).toMatchObject({
      document: { elements: [{ id: 'title', properties: { text: 'Hello' } }] },
      projectRestoration: { epoch: 1, checkpointName: '活动初稿' },
      restorationInstruction: expect.stringContaining('name is only a label'),
    });
    const inspected = await (await app.mcp('tools/call', { name: 'canvas_inspect', arguments: { elementIds: ['title'] } })).json();

    expect(JSON.parse(inspected.result.content[0].text)).toMatchObject({ document: { elements: [{ properties: { text: 'Hello' } }] } });
    expect(await app.call(`${checkpoints}/${saved.id}/restore`, {})).toEqual({ status: 'unchanged' });
  });

  it('keeps a greeting with UI preferences free of workflows and draft previews', async () => {
    const app = await setup(false, true, { kind: 'agent', pluginPreferences: { 'ui-design': { output: 'html', device: 'mobile' } } });

    await app.current().sink.emit({ type: 'text_delta', delta: '你好，有什么可以帮你？' });
    await app.current().sink.end('completed');
    expect((await app.events()).some(event => event.type === 'agent' && event.payload.type === 'plugin' && ['ui_workflow', 'ui_draft'].includes(event.payload.name))).toBe(false);
    const recovery = await app.call(`/v1/projects/${app.project.id}/conversations/${app.conversation.id}/ui/workflows/recoverable`);

    expect(recovery.workflows).toEqual([]);
  });

  it.each(['mobile', 'desktop'])('starts UI work through the tool and respects %s device defaults', async device => {
    const app = await setup(false, true, { kind: 'agent', pluginPreferences: { 'ui-design': {
      output: 'html', device: 'mobile', viewport: { width: 390, height: 844 },
    } } });
    const tool = async (name: string, args: unknown) => {
      const response = await app.mcp('tools/call', { name, arguments: args });
      const body = await response.json();

      expect(body.result.isError, JSON.stringify(body)).toBe(false);

      return JSON.parse(body.result.content[0].text);
    };

    expect((await app.events()).some(event => event.type === 'agent' && event.payload.type === 'plugin' && event.payload.name === 'ui_workflow')).toBe(false);
    let result = await tool('ui_workflow_start', { message: 'Create a login page', request: { output: 'html', device } });

    expect(result.workflow.request.viewport).toEqual(device === 'mobile' ? { width: 390, height: 844 } : undefined);
    expect((await app.events()).some(event => event.type === 'agent' && event.payload.type === 'plugin' && event.payload.name === 'ui_draft')).toBe(false);
    const workflowId = result.workflow.workflowId;

    for (const response of [
      { decision: 'ready', summary: 'A mobile login page' },
      { title: 'Login', summary: 'A mobile login page', sections: [{ id: 'main', title: 'Login', description: 'Login form' }], imageNeeds: [] },
      { content: '<main><h1>Login</h1></main>', done: false },
    ]) {
      result = await tool('ui_workflow_agent_response', {
        workflowId, actionId: result.action.actionId, stateVersion: result.action.stateVersion, response,
      });
    }
    await app.current().sink.end('completed');
    const drafts = (await app.events()).filter(event => event.type === 'agent' && event.payload.type === 'plugin' && event.payload.name === 'ui_draft');

    expect(drafts.at(-1)).toMatchObject({ payload: { data: { phase: 'paused', lastChunkIndex: 0 } } });
    const recovery = await app.call(`/v1/projects/${app.project.id}/conversations/${app.conversation.id}/ui/workflows/recoverable`);

    expect(recovery.workflows).toContainEqual(expect.objectContaining({ workflowId, draftCursor: 0 }));
  });
  it('uses the same workspace for UI and file runs, stages previews and exports, and reads a published version in another conversation', async () => {
    const app = await setup(false, true);
    const { active, sink } = app.current();
    const project = '/v1/projects/' + app.project.id;
    const upload = async (route: string) => {
      const response = await fetch(app.base + project + route, {
        method: 'POST', headers: { authorization: 'Bearer ' + secret, 'content-type': 'application/octet-stream' }, body: png,
      });

      expect(response.status).toBe(201);

      return (await response.json()).asset;
    };
    const tool = async (name: string, args = {}) => {
      const response = await app.mcp('tools/call', { name, arguments: args });
      const body = await response.json();

      expect(response.ok, JSON.stringify(body)).toBe(true);
      expect(body.result.isError).toBe(false);

      return JSON.parse(body.result.content[0].text);
    };
    const preview = tool('canvas_render', { workspaceFile: true });
    const renderEvent = await app.waitEvent('canvas_render_request');

    if (renderEvent.payload.type !== 'canvas_render_request') { throw new Error('Missing render'); }
    const image = await upload('/runs/' + app.run.runId + '/canvas-renders');
    const result = { canvasRevision: 1, snapshotId: 'snapshot-1', requestId: renderEvent.payload.request.requestId };

    await app.call('/v1/runs/' + app.run.runId + '/canvas-render/' + result.requestId + '/result', {
      protocolVersion: 1, conversationId: app.conversation.id, result: { ...result, assetPath: image.path },
    });
    const captured = await preview;
    const temp = path.join(active.projectCwd, captured.workspacePath);

    expect(await readFile(temp)).toEqual(png);
    expect(await readdir(path.join(active.projectCwd, 'references'))).toEqual([]);
    const exporting = tool('canvas_export', { itemIds: ['title'], format: 'png' });
    const exportEvent = await app.waitEvent('canvas_export_request');

    if (exportEvent.payload.type !== 'canvas_export_request') { throw new Error('Missing export'); }
    const asset = await upload('/exports/binary?name=poster.png');
    const exportId = exportEvent.payload.request.requestId;

    await app.call('/v1/runs/' + app.run.runId + '/canvas-export/' + exportId + '/result', {
      protocolVersion: 1, conversationId: app.conversation.id, result: { ...result, requestId: exportId, asset },
    });
    const exported = await exporting;

    expect(exported.workspacePath).toMatch(/^references\//);
    expect(await readFile(path.join(active.projectCwd, exported.workspacePath))).toEqual(png);
    await sink.end('completed');
    await expect(readFile(temp)).rejects.toMatchObject({ code: 'ENOENT' });

    const create = async (conversationId: string, ui: boolean) => {
      const { run } = await app.call('/v1/runs', {
        protocolVersion: 1, projectId: app.project.id, conversationId, clientRequestId: 'next-' + conversationId,
        runtimeId: 'remote-fixture', agentId: ui ? 'plugin' : 'agent', message: 'Build a simple page',
        task: ui ? { kind: 'plugin', pluginId: 'ui-design', action: 'create', input: { output: 'html', device: 'desktop' } } : { kind: 'agent' },
        canvasRevision: 1, canvasVersion: app.canvas.version, canvasContentHash: app.canvas.contentHash, canvasSnapshot: app.snapshot,
      });

      expect(run.status).toBe('running');

      return run;
    };
    const uiRun = await create(app.conversation.id, true);

    expect(app.current().active.projectCwd).toBe(active.projectCwd);
    const history = await fetch(app.base + '/v1/runs/' + uiRun.runId + '/history?all=true', {
      headers: { ...app.headers, 'x-artis-conversation-id': app.conversation.id },
    });
    const workflowId = (await history.json()).events.find((e: RunSSEEvent) => e.type === 'agent' && e.payload.type === 'plugin' && e.payload.name === 'ui_workflow').payload.data.workflowId;
    let action = (await tool('ui_workflow_read', { workflowId })).workflow.pendingAction;
    let artifact;

    for (const response of [
      { decision: 'ready', summary: 'North page' },
      { title: 'North', summary: 'North page', sections: [{ id: 'main', title: 'Welcome', description: 'Hello' }], imageNeeds: [] },
      { content: '<main>North 42</main>', done: true }, {},
    ]) {
      const step = await tool('ui_workflow_agent_response', { workflowId, actionId: action.actionId, stateVersion: action.stateVersion, response });

      action = step.action;
      artifact = step.artifact;
    }
    expect(artifact.revision).toBe(1);
    await app.current().sink.end('completed');
    const { conversation } = await app.call(project + '/conversations', { protocolVersion: 1, titleSource: 'user', title: 'Other' });

    await create(conversation.id, false);
    expect(app.current().active.projectCwd).not.toBe(active.projectCwd);
    const copy = await tool('ui_workflow_read', { artifactId: artifact.id, revision: 1 });

    expect(copy.workspacePath).toBe('references/ui/' + artifact.id + '/r1/index.html');
    const local = path.join(app.current().active.projectCwd, copy.workspacePath);

    expect(await readFile(local, 'utf8')).toContain('North 42');
    expect(await readFile(path.join(path.dirname(local), 'styles/tokens.css'), 'utf8')).toContain('--ui-color-primary');
    expect(await readdir(path.join(directory!, 'projects', app.project.id))).toEqual(['workspaces']);
    await app.current().sink.end('completed');

    const route = project + '/views/' + artifact.id + '/revisions/1?contentHash=' + artifact.contentHash;
    const view = await app.call(route);

    expect(view).toMatchObject({ type: 'ui-design.prototype', formatVersion: 1, entry: 'index.html' });
    await app.call('/v1/plugins/ui-design', { enabled: false }, 'PUT');
    const read = async (base: string) => {
      const result = await fetch(base + route + '&file=index.html', { headers: app.headers });

      expect(result.status).toBe(200);
      expect(await result.text()).toContain('North 42');
    };

    await read(app.base);
    expect((await fetch(app.base + route + '&file=../secret', { headers: app.headers })).status).toBe(404);
    await server!.close();
    server = await startAppServer({ dataDirectory: directory, accessPolicy: createTokenAccessPolicy(secret, []), plugins: [] });
    await read(server.url);
    expect(await (await fetch(server.url + '/v1/plugins', { headers: app.headers })).json()).toMatchObject({ installed: [], enabled: [] });
    await server.close();
    server = await startAppServer({ dataDirectory: directory, accessPolicy: createTokenAccessPolicy(secret, []), plugins: createOfficialServerPlugins(), configureHostTools: createHostToolRegistry });
    const catalog = await (await fetch(server.url + '/v1/plugins', { headers: app.headers })).json();

    expect(catalog.enabled.map((plugin: { id: string }) => plugin.id)).toEqual(['slides', 'media-generation']);
    const enable = await fetch(server.url + '/v1/plugins/ui-design', { headers: app.headers, method: 'PUT', body: JSON.stringify({ enabled: true }) });

    expect(enable.ok).toBe(true);
    await read(server.url);
  }, 30000);

  it('uses Run tokens without granting service-wide access and applies scope changes immediately', async () => {
    const app = await setup();

    expect((await app.mcp('initialize')).status).toBe(200);
    expect((await app.mcp('tools/list')).status).toBe(200);
    expect((await app.mcp('tools/list', undefined, 'invalid')).status).toBe(401);
    for (const route of ['/v1/projects', '/v1/media/config', '/v1/media/models']) {
      expect((await fetch(app.base + route, { headers: { authorization: `Bearer ${app.token}` } })).status).toBe(401);
    }
    const result = await app.mcp('tools/call', { name: 'canvas_snapshot', arguments: {} });

    expect(JSON.parse((await result.json()).result.content[0].text)).toMatchObject({ snapshotId: 'snapshot-1' });
    app.tokens.restrictRun(app.run.runId, []);
    expect((await app.mcp('tools/call', { name: 'canvas_snapshot', arguments: {} })).status).toBe(403);
    app.tokens.revokeRun(app.run.runId);
    expect((await app.mcp('tools/list')).status).toBe(401);
  });

  it('passes inline markup through item.updateProperty and persists the browser receipt once', async () => {
    const app = await setup();
    const tools = (await (await app.mcp('tools/list')).json()).result.tools;
    const text = '<b>He</b>llo';
    const command = { commandId: 'item.updateProperty', args: { itemId: 'title', property: { text } } };

    expect(JSON.stringify(tools.find((tool: { name: string }) => tool.name === 'canvas_command_proposal').inputSchema)).toContain(command.commandId);
    const pending = app.mcp('tools/call', { name: 'canvas_command_proposal', arguments: {
      intent: 'Bold the first two letters', risk: 'low', requiresConfirmation: false, commands: [command],
    } });
    const event = await app.waitEvent('canvas_command_proposal');

    if (event.payload.type !== 'canvas_command_proposal') {throw new Error('Expected proposal');}
    expect(event.payload.proposal.commands).toMatchObject([command]);
    const result: CanvasCommandResult = {
      proposalId: event.payload.proposal.proposalId, status: 'applied', previousCanvasRevision: 1, canvasRevision: 2,
      commands: [], affectedElementIds: ['title'], snapshot: {
        ...app.snapshot, canvasRevision: 2, snapshotId: 'snapshot-2',
        document: { elements: [{ ...app.snapshot.document.elements[0], properties: { text } }] },
      },
    };
    const route = `/v1/runs/${app.run.runId}/command-proposals/${result.proposalId}/result`;
    const body = { protocolVersion: 1, conversationId: app.conversation.id, result, canvasCommit: {
      protocolVersion: 1, mutationId: 'apply', expectedVersion: app.canvas.version, expectedHash: app.canvas.contentHash,
      items: [{ ...app.items[0], property: { ...app.items[0].property, text } }],
    } };

    await app.call(route, body);
    const response = await pending;

    expect(response.status).toBe(200);
    const output = JSON.parse((await response.json()).result.content[0].text);

    expect(output.receipt).toMatchObject({ status: 'applied', canvasRevision: 2 });
    expect(JSON.parse(output.canvasContextUpdate)).toMatchObject({
      persistedCanvas: { version: app.canvas.version + 1 }, canvas: { canvasRevision: 2, snapshotId: 'snapshot-2' },
    });
    expect(output.canvasContextUpdate).not.toMatch(/Conversation language|capabilities|item\.updateProperty/);
    await app.call(route, body);
    const saved = await app.call(`/v1/projects/${app.project.id}/canvas`);

    expect(saved.version).toBe(app.canvas.version + 1);
    expect(saved.items[0].property.text).toBe(text);
    expect((await app.events()).filter(event => event.type === 'agent' && event.payload.type === 'tool_result')).toHaveLength(1);
    await app.sink.end('completed');
    expect((await app.mcp('tools/list')).status).toBe(401);
  });

  it('omits mutation tools for read-only runs', async () => {
    const app = await setup(true);
    const tools = (await (await app.mcp('tools/list')).json()).result.tools;

    expect(tools.some((tool: { name: string }) => tool.name === 'canvas_command_proposal')).toBe(false);
    await expect(app.runs.requestCanvasProposal(app.run.runId, app.project.id, {})).rejects.toMatchObject({ statusCode: 403 });
    expect((await app.events()).some(event => event.type === 'agent' && event.payload.type === 'canvas_command_proposal')).toBe(false);
  });

  it('returns malformed command arguments as a recoverable MCP tool error', async () => {
    const app = await setup();
    const response = await app.mcp('tools/call', { name: 'canvas_command_proposal', arguments: {
      intent: 'Bold title', risk: 'low', requiresConfirmation: false,
      commands: [{ type: 'item.updateProperty', itemId: 'title', property: { text: '<b>Hello</b>' } }],
    } });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.result.isError).toBe(true);
    expect(JSON.parse(body.result.content[0].text)).toMatchObject({ code: 'INVALID_PROTOCOL_PAYLOAD' });
    expect(body.result.content[0].text).toContain('CanvasCommandProposal');
    expect((await app.events()).some(event => event.type === 'agent' && event.payload.type === 'canvas_command_proposal')).toBe(false);
    const run = await (await fetch(`${app.base}/v1/runs/${app.run.runId}`, {
      headers: { ...app.headers, 'x-artis-conversation-id': app.conversation.id },
    })).json();

    expect(run.run.status).toBe('running');
    expect((await app.mcp('tools/call', { name: 'canvas_snapshot', arguments: {} })).status).toBe(200);
  });

  it('returns the uploaded render pixels as MCP image content', async () => {
    const app = await setup();
    const pending = app.mcp('tools/call', { name: 'canvas_render', arguments: { itemIds: ['title'] } });
    const event = await app.waitEvent('canvas_render_request');

    if (event.payload.type !== 'canvas_render_request') {throw new Error('Expected render');}
    const request = event.payload.request;
    const uploaded = await fetch(`${app.base}/v1/projects/${app.project.id}/runs/${app.run.runId}/canvas-renders`, {
      method: 'POST', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/octet-stream' }, body: png,
    });

    expect(uploaded.status).toBe(201);
    const { asset } = await uploaded.json();

    await app.call(`/v1/runs/${app.run.runId}/canvas-render/${request.requestId}/result`, {
      protocolVersion: 1, conversationId: app.conversation.id,
      result: { requestId: request.requestId, canvasRevision: request.canvasRevision, snapshotId: request.snapshotId, assetPath: asset.path },
    });
    const result = await pending;

    expect(result.status).toBe(200);
    expect((await result.json()).result.content).toContainEqual({ type: 'image', mimeType: 'image/png', data: png.toString('base64') });
  });

  it('cancels pending proposals and rejects late commits without modifying the Canvas', async () => {
    const app = await setup();
    const controller = new AbortController();
    const pending = app.runs.requestCanvasProposal(app.run.runId, app.project.id, {
      intent: 'Bold title', risk: 'low', requiresConfirmation: false,
      commands: [{ commandId: 'item.updateProperty', args: { itemId: 'title', property: { text: '<b>Hello</b>' } } }],
    }, controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({ statusCode: 499 });
    const event = await app.waitEvent('canvas_command_proposal');

    if (event.payload.type !== 'canvas_command_proposal') {throw new Error('Expected proposal');}
    controller.abort();
    await rejected;
    await expect(app.runs.submitProposalResult(app.run.runId, app.conversation.id, {
      proposalId: event.payload.proposal.proposalId, status: 'applied', previousCanvasRevision: 1, canvasRevision: 2,
      commands: [], affectedElementIds: ['title'], snapshot: { ...app.snapshot, canvasRevision: 2 },
    })).rejects.toMatchObject({ statusCode: 409 });
    expect((await app.call(`/v1/projects/${app.project.id}/canvas`)).version).toBe(app.canvas.version);
  });
});
