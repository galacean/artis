import { createMediaTools } from '@galacean/artis-plugins/media-generation/server/tools';
import { describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { HostToolRegistry } from '@galacean/artis-app-server/runtimes/host-tool-registry';
import type { HostToolDefinition } from '@galacean/artis-app-server/runtimes/host-tool-registry';
import { createHostToolRegistry } from '@galacean/artis-app-server/runtimes/host-tool-definitions';

function tool(overrides: Partial<HostToolDefinition> = {}): HostToolDefinition {
  return {
    name: 'canvas_inspect',
    domain: 'canvas',
    requiredScopes: ['canvas:inspect'],
    sideEffectLevel: 'read',
    inputSchema: { type: 'object' },
    description: 'Inspect the canvas.',
    isAvailable: () => true,
    execute: vi.fn(async () => ({ ok: true })),
    ...overrides,
  };
}

describe('HostToolRegistry', () => {
  it('requires a separate Canvas proposal scope and resolves live availability', async () => {
    let available = true;
    const requestCanvasProposal = vi.fn(async () => ({ receipt: { status: 'applied' } }));
    const registry = createHostToolRegistry({
      runs: { getCanvasProposalSchema: () => available ? { type: 'object' } : undefined, requestCanvasProposal } as never,
      canvases: {} as never,
      creative: {} as never, skills: { skills: [], commands: [], contentHash: 'test', snapshotFiles: new Map() },
    });
    const context = { runId: 'run-1', projectId: 'project-1', scopes: ['canvas:propose'] as const };

    expect(registry.list({ ...context, scopes: ['canvas:inspect'] }).map(tool => tool.name)).not.toContain('canvas_command_proposal');
    expect(registry.list(context).map(tool => tool.name)).toContain('canvas_command_proposal');
    await expect(registry.execute(context, 'canvas_command_proposal', { intent: 'edit' })).resolves.toMatchObject({ receipt: { status: 'applied' } });
    expect(requestCanvasProposal).toHaveBeenCalledWith('run-1', 'project-1', { intent: 'edit' }, undefined);
    available = false;
    expect(registry.list(context).map(tool => tool.name)).not.toContain('canvas_command_proposal');
    await expect(registry.execute(context, 'canvas_command_proposal', {})).rejects.toThrow('not available');
  });

  it('filters unavailable tools and tools missing authorization', () => {
    const registry = new HostToolRegistry();

    registry.register(tool());

    expect(registry.list({ runId: 'run-1', projectId: 'project-1', scopes: [] })).toEqual([]);
    expect(registry.list({ runId: 'run-1', projectId: 'project-1', scopes: ['canvas:inspect'] })).toHaveLength(1);
  });

  it('sorts tools deterministically and executes only authorized tools', async () => {
    const registry = new HostToolRegistry();
    const execute = vi.fn(async () => ({ ok: true }));

    registry.register(tool({ name: 'z_tool', execute }));
    registry.register(tool({ name: 'a_tool', domain: 'media', requiredScopes: ['media:generate'] }));

    const context = { runId: 'run-1', projectId: 'project-1', scopes: ['canvas:inspect'] as const };

    expect(registry.list(context).map(definition => definition.name)).toEqual(['z_tool']);
    await expect(registry.execute(context, 'z_tool', {})).resolves.toEqual({ ok: true });
    expect(execute).toHaveBeenCalledWith(context, {});
  });

  it('registers core Canvas, Creative, and Skill domain tools deterministically', async () => {
    const registry = createHostToolRegistry({
      runs: {} as never,
      canvases: {} as never,
      creative: {} as never,
      skills: {
        skills: [{ id: 'artis-canvas', description: 'Canvas work', instructions: 'Canvas instructions', references: new Map(), contentHash: 'skill-hash' }],
        commands: [], contentHash: 'test', snapshotFiles: new Map(),
      },
    });
    const names = registry.list({
      runId: 'run-1', projectId: 'project-1', conversationId: 'conversation-1',
      scopes: ['canvas:inspect', 'canvas:render', 'canvas:export', 'ui:read', 'ui:write', 'creative:read', 'creative:write', 'interaction:request'],
    }).map(definition => definition.name);

    expect(names).not.toContain('ui_workflow_start');
    expect(registry.get('media_generate')).toBeUndefined();
    expect(registry.get('media_repoll')).toBeUndefined();
    expect(names).toEqual(expect.arrayContaining([
      'canvas_inspect', 'canvas_snapshot', 'canvas_layer_tree', 'canvas_geometry', 'canvas_render', 'canvas_export',
      'creative_read', 'creative_update_brief', 'interaction_request', 'skill_reference',
    ]));
    await expect(registry.execute(
      { runId: 'run-1', projectId: 'project-1', conversationId: 'conversation-1', scopes: [] },
      'skill_reference',
      { skillId: 'artis-canvas', reference: 'SKILL.md' },
    )).resolves.toMatchObject({ skillId: 'artis-canvas', reference: 'SKILL.md', content: 'Canvas instructions' });
  });

  it('rejects a scope-restricted tool at execution time', async () => {
    const registry = new HostToolRegistry();

    registry.register(tool({ name: 'media_generate', domain: 'media', requiredScopes: ['media:generate'] }));

    await expect(registry.execute({ runId: 'run-1', projectId: 'project-1', scopes: ['canvas:inspect'] }, 'media_generate', {}))
      .rejects.toThrow('missing required authorization scopes');
  });

  it('dynamically exposes media_generate and refreshes its schema when media models are configured at runtime', () => {
    let configured = false;
    const media = {
      configuration: () => ({
        providers: configured
          ? [{ providerId: 'custom-image', apiKeyConfigured: true, models: { image: 'flux-pro' } }]
          : [],
      }),
      models: () => ({
        providers: configured ? [{ id: 'custom-image', surfaces: ['image'] }] : [],
        models: configured ? [{ providerId: 'custom-image', id: 'flux-pro', surface: 'image', capabilities: ['t2i'] }] : [],
      }),
    };
    const registry = createRegistryWithMedia({
      runs: {} as never,
      canvases: {} as never,
      media: media as never,
      creative: {} as never,
      skills: { skills: [], commands: [], contentHash: 'test', snapshotFiles: new Map() },
    });
    const context = { runId: 'run-1', projectId: 'project-1', scopes: ['media:generate'] as const };

    expect(registry.list(context).map(definition => definition.name)).not.toContain('media_generate');

    configured = true;
    const listed = registry.list(context);
    const mediaTool = listed.find(definition => definition.name === 'media_generate');

    expect(mediaTool).toBeDefined();
    expect(JSON.stringify(mediaTool?.inputSchema)).toContain('flux-pro');
    expect(mediaTool?.description).toContain('custom-image: flux-pro [t2i]');
  });

  it('creates media request identity from the dynamic tool call context and waits for terminal completion', async () => {
    const queuedTask = { id: 'task-1', projectId: 'project-1', status: 'queued', progress: [] };
    const doneTask = {
      id: 'task-1',
      projectId: 'project-1',
      status: 'done',
      progress: [],
      file: { path: 'artis-resource:' + 'b'.repeat(64) + '.png', mimeType: 'image/png', size: 128 },
    };
    const media = {
      configuration: () => ({ providers: [{ providerId: 'custom-image', apiKeyConfigured: true, models: { image: 'flux-pro' } }] }),
      models: () => ({
        providers: [{ id: 'custom-image', surfaces: ['image'] }],
        models: [{ providerId: 'custom-image', id: 'flux-pro', surface: 'image', capabilities: ['t2i'] }],
      }),
      create: vi.fn(() => ({ task: queuedTask })),
      wait: vi.fn(async () => doneTask),
    };
    const runs = {
      assertToolRunActive: vi.fn(async () => {}),
      getCreativeExecutionContext: vi.fn(async () => undefined),
      deliverResource: vi.fn(async () => ({ workspacePath: 'references/picture.png' })),
      recordMediaTask: vi.fn(async () => {}),
    };
    const registry = createRegistryWithMedia({
      runs: runs as never,
      canvases: {} as never,
      media: media as never,
      creative: {} as never,
      skills: { skills: [], commands: [], contentHash: 'test', snapshotFiles: new Map() },
    });

    await expect(registry.execute({
      runId: 'run-1', projectId: 'project-1', scopes: ['media:generate'], toolCallId: 'call-1',
    }, 'media_generate', {
      surface: 'image', providerId: 'custom-image', model: 'flux-pro', prompt: 'A coffee icon', assetName: 'Coffee icon',
    })).resolves.toEqual({ task: doneTask, workspacePath: 'references/picture.png' });
    expect(runs.deliverResource).toHaveBeenCalledWith('run-1', 'project-1', doneTask.file.path);
    expect(media.create).toHaveBeenCalledWith('project-1', expect.objectContaining({
      protocolVersion: PROTOCOL_VERSION,
      clientRequestId: 'run-1-call-1',
      surface: 'image',
      prompt: 'A coffee icon',
    }), undefined);
    expect(media.wait).toHaveBeenCalledWith('task-1');
    expect(runs.recordMediaTask).toHaveBeenNthCalledWith(1, 'run-1', 'project-1', queuedTask);
    expect(runs.recordMediaTask).toHaveBeenNthCalledWith(2, 'run-1', 'project-1', doneTask);
  });

  it('repolls interrupted media tasks through executeMediaRepollTool and maps non-repollable conflicts', async () => {
    const interruptedTask = { id: 'task-2', projectId: 'project-1', status: 'interrupted', progress: [{ externalTaskId: 'ext-2', message: 'interrupted' }] };
    const doneTask = {
      id: 'task-2',
      projectId: 'project-1',
      status: 'done',
      progress: [{ externalTaskId: 'ext-2', message: 'done' }],
      file: { path: 'artis-resource:' + 'c'.repeat(64) + '.png', mimeType: 'image/png', size: 256 },
    };
    const media = {
      configuration: () => ({ providers: [{ providerId: 'custom-image', apiKeyConfigured: true, models: { image: 'flux-pro' } }] }),
      models: () => ({
        providers: [{ id: 'custom-image', surfaces: ['image'] }],
        models: [{ providerId: 'custom-image', id: 'flux-pro', surface: 'image', capabilities: ['t2i'] }],
      }),
      get: vi.fn((taskId: string) => taskId === 'task-2' ? interruptedTask : { id: taskId, projectId: 'project-1', status: 'running', progress: [] }),
      repoll: vi.fn(async () => doneTask),
    };
    const runs = {
      assertToolRunActive: vi.fn(async () => {}),
      deliverResource: vi.fn(async () => ({})),
      recordMediaTask: vi.fn(async () => {}),
    };
    const registry = createRegistryWithMedia({
      runs: runs as never,
      canvases: {} as never,
      media: media as never,
      creative: {} as never,
      skills: { skills: [], commands: [], contentHash: 'test', snapshotFiles: new Map() },
    });

    await expect(registry.execute({
      runId: 'run-1', projectId: 'project-1', scopes: ['media:repoll'], toolCallId: 'call-repoll',
    }, 'media_repoll', { taskId: 'task-2' })).resolves.toEqual({ task: doneTask });
    expect(runs.recordMediaTask).toHaveBeenNthCalledWith(1, 'run-1', 'project-1', interruptedTask);
    expect(runs.recordMediaTask).toHaveBeenNthCalledWith(2, 'run-1', 'project-1', doneTask);

    await expect(registry.execute({
      runId: 'run-1', projectId: 'project-1', scopes: ['media:repoll'], toolCallId: 'call-running',
    }, 'media_repoll', { taskId: 'task-running' })).rejects.toThrow('only interrupted or failed tasks can be resumed');
  });

  it('derives scenarioId and scenarioVersion from brief when executing creative_update_brief directly', async () => {
    const createSession = vi.fn(() => ({ sessionId: 'session-1', briefVersion: 1 }));
    const updateBrief = vi.fn(() => ({ sessionId: 'session-1', briefVersion: 2 }));
    const listSessions = vi.fn<() => unknown[]>(() => []);
    const registry = createHostToolRegistry({
      runs: {
        assertToolRunActive: vi.fn(async () => {}),
        getRun: vi.fn(async () => ({ projectId: 'project-1', conversationId: 'conversation-1' })),
        getRunContinuationContext: vi.fn(async () => ({})),
      } as never,
      canvases: {} as never,
      creative: { listSessions, createSession, updateBrief } as never,
      skills: { skills: [], commands: [], contentHash: 'test', snapshotFiles: new Map() },
    });
    const context = {
      runId: 'run-1',
      projectId: 'project-1',
      conversationId: 'conversation-1',
      scopes: ['creative:write'] as const,
    };
    const brief = {
      schemaVersion: 1,
      scenarioId: 'image',
      scenarioVersion: 1,
      facts: [{ key: 'goal', value: '设计一件 T 恤图案', source: 'user-explicit', needsConfirmation: false }],
    };

    await expect(registry.execute(context, 'creative_update_brief', { brief })).resolves.toMatchObject({
      sessionId: 'session-1',
      briefVersion: 1,
    });
    expect(createSession).toHaveBeenCalledWith(expect.objectContaining({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      scenarioId: 'image',
      scenarioVersion: 1,
      initialBrief: brief,
    }));

    listSessions.mockReturnValue([{ sessionId: 'session-1', scenarioId: 'image', state: 'discovering', briefVersion: 1 }]);
    await expect(registry.execute(context, 'creative_update_brief', {
      sessionId: 'session-1',
      expectedBriefVersion: 1,
      brief,
    })).resolves.toMatchObject({
      sessionId: 'session-1',
      briefVersion: 2,
    });
    expect(updateBrief).toHaveBeenCalledWith(expect.objectContaining({
      sessionId: 'session-1',
      expectedBriefVersion: 1,
      content: brief,
    }));
  });
});

function createRegistryWithMedia(services: Parameters<typeof createHostToolRegistry>[0] & Parameters<typeof createMediaTools>[0]) {
  const registry = createHostToolRegistry(services);

  for (const tool of createMediaTools(services)) { registry.register(tool); }

  return registry;
}
