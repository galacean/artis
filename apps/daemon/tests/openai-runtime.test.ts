import { createMediaTools } from '@galacean/artis-plugins/media-generation/server/tools';
import { ToolTokenStore } from '@galacean/artis-app-server/security/tool-token-store';
import { describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasCommandResult, CanvasContextUpdate, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import type { AgentRunEventPayload } from '@galacean/artis-app-protocol';
import { MAX_UI_REFERENCE_ARTIFACTS, parseUIDesignRequest } from '@galacean/artis-plugins/ui-design/protocol';
import { Ajv } from 'ajv';
import { InMemoryProviderProfileStore } from '@galacean/artis-app-server/providers/provider-profile-store';
import { createOpenAIRuntime } from '@galacean/artis-app-server/runtimes/openai-runtime';
import { uiDesign } from '@galacean/artis-plugins/ui-design/manifest';
import { createUIWorkflowTools } from '@galacean/artis-plugins/ui-design/server/ui-workflow-tools';
import { createCreativeTools } from '@galacean/artis-app-server/runtimes/creative-tools';
import { createSkillReferenceTool, readSkillReference } from '@galacean/artis-app-server/runtimes/canvas-prompt';
import { HostToolError, HostToolRegistry } from '@galacean/artis-app-server/runtimes/host-tool-registry';
import { createUIAgentAction } from '@galacean/artis-plugins/ui-design/server/action-registry';
import type { AgentRuntimeEventSink } from '@galacean/artis-app-server/runtimes/types';
import type { OpenAICompatibleTransport, ProviderRequest } from '@galacean/artis-app-server/providers/openai-compatible-client';
import type { MediaService } from '@galacean/artis-app-server/media/media-service';
import type { BuiltInSkillCatalog } from '@galacean/artis-app-server/skills/built-in-skills';
import { createTestLaunchContext } from './built-in-skills-fixture.js';

function mediaFixture(media: MediaService, emit?: (event: AgentRunEventPayload) => void, reference?: string) {
  const registry = new HostToolRegistry();
  const toolTokens = new ToolTokenStore();
  const { token } = toolTokens.mint('run-1', 'project-1', 60_000, undefined, ['media:generate', 'media:repoll']);
  const runs = {
    assertToolRunActive: async () => {},
    getCreativeExecutionContext: async () => reference ? { sessionId: 'session-1', briefVersion: 2, requiredInputAssetPaths: [reference] } : undefined,
    recordMediaTask: async (_runId: string, _projectId: string, task: import('@galacean/artis-app-protocol').MediaTaskRecord) => emit?.({ type: 'media_task', task }),
    deliverResource: async () => ({}),
  };

  for (const tool of createMediaTools({ media, runs: runs as never })) { registry.register(tool); }

  return {
    options: { mediaService: media, hostTools: () => registry, toolTokens },
    context: async () => ({ ...await createTestLaunchContext(), toolEnvironment: { ARTIS_TOOL_TOKEN: token } }),
  };
}

const snapshot: CanvasSnapshot = {
  protocolVersion: PROTOCOL_VERSION,
  canvasRevision: 2,
  snapshotId: 'snapshot-2',
  capturedAt: '2026-08-27T00:00:00.000Z',
  document: { elements: [{ id: 'title', type: 'text', visible: true, locked: false, properties: { text: 'Hello' } }] },
  selection: { selectedIds: ['title'] },
  viewport: { zoom: 1, x: 0, y: 0 },
  capabilities: { commands: ['item.updateProperty'], readOnly: false, maxCommands: 1 },
};

function createInput (modelConfigRef = 'openai-default') {
  return {
    runId: 'run-1',
    projectId: 'project-1',
    conversationId: 'session-1',
    agentId: 'agent' as const,
    task: { kind: 'agent' as const },
    message: 'Make the title blue.',
    initialCanvasSnapshot: snapshot,
    commandCapabilities: snapshot.capabilities.commands,
    canvasVersion: 1,
    canvasContentHash: 'a'.repeat(64),
    transcript: [{ role: 'user' as const, content: 'Make the title blue.' }],
    modelConfigRef,
  };
}

async function createProfileStore (): Promise<InMemoryProviderProfileStore> {
  const store = new InMemoryProviderProfileStore();

  await store.upsert({
    id: 'openai-default',
    displayName: 'OpenAI default',
    protocol: 'openai-compatible',
    baseUrl: 'https://openai-compatible.example/v1',
    maxTokens: 32_768,
    model: 'gpt-4.1-mini',
    apiKey: 'byok-test-key',
  });

  return store;
}

function sse (chunks: unknown[]): Response {
  return new Response(chunks.map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n', {
    headers: { 'content-type': 'text/event-stream' },
  });
}

function discoverSSE (domain: 'canvas' | 'media' | 'ui' | 'creative' | 'project', id = `discover-${domain}`): Response {
  return sse([{
    choices: [{
      delta: {
        tool_calls: [{
          index: 0,
          id,
          type: 'function',
          function: { name: 'agent_tools_discover', arguments: JSON.stringify({ domain }) },
        }],
      },
      finish_reason: 'tool_calls',
    }],
  }]);
}

function createTestHostTools (
  skills: BuiltInSkillCatalog,
  handlers: {
    ui?: (name: string, input: unknown) => Promise<unknown>;
    creative?: (name: string, input: unknown) => Promise<unknown>;
  } = {},
): HostToolRegistry {
  const registry = new HostToolRegistry();
  const skillFn = createSkillReferenceTool(skills).function as Record<string, unknown>;

  registry.register({
    name: String(skillFn.name),
    domain: 'skill',
    requiredScopes: [],
    sideEffectLevel: 'read',
    description: String(skillFn.description ?? ''),
    inputSchema: skillFn.parameters as Record<string, unknown>,
    isAvailable: () => true,
    execute: async (_context, input) => readSkillReference(skills, input),
  });
  if (handlers.ui) {
    for (const tool of createUIWorkflowTools()) {
      const fn = tool.function as Record<string, unknown>;
      const name = String(fn.name);

      registry.register({
        name,
        domain: 'ui',
        requiredScopes: [],
        sideEffectLevel: name === 'ui_workflow_read' ? 'read' : 'confirmable',
        description: String(fn.description ?? ''),
        inputSchema: fn.parameters as Record<string, unknown>,
        isAvailable: () => true,
        execute: async (_context, input) => handlers.ui!(name, input),
      });
    }
  }
  if (handlers.creative) {
    for (const tool of createCreativeTools()) {
      const fn = tool.function as Record<string, unknown>;
      const name = String(fn.name);

      registry.register({
        name,
        domain: 'creative',
        requiredScopes: [],
        sideEffectLevel: name === 'creative_read' ? 'read' : 'confirmable',
        description: String(fn.description ?? ''),
        inputSchema: fn.parameters as Record<string, unknown>,
        isAvailable: () => true,
        execute: async (_context, input) => handlers.creative!(name, input),
      });
    }
  }

  return registry;
}

async function waitFor (predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (predicate()) {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  throw new Error('Timed out waiting for OpenAI runtime output.');
}

describe('UI workflow tool definitions', () => {
  it('keeps advertised tools aligned with the endpoint action mapping', () => {
    expect(createUIWorkflowTools().map(tool => (tool.function as { name: string }).name)).toEqual(uiDesign.tools?.map(tool => tool.name));
  });

  it('directs page revisions to conversation-scoped published artifacts', () => {
    const tools = createUIWorkflowTools();
    const start = tools.find(tool => (tool.function as { name: string }).name === 'ui_workflow_start')!.function as { description: string };
    const read = tools.find(tool => (tool.function as { name: string }).name === 'ui_workflow_read')!.function as { description: string };

    expect(start.description).toContain('For a revision, first call ui_workflow_read without workflowId');
    expect(read.description).toContain('recent published UI artifacts in this project');
    expect(read.description).toContain('owner workflowId');
  });

  it('advertises only the workflow ID accepted by the resume endpoint', () => {
    const resumeTool = createUIWorkflowTools().find(tool => (tool.function as { name: string }).name === 'ui_workflow_resume')!.function as {
      parameters: Record<string, unknown>;
    };
    const validate = new Ajv().compile(resumeTool.parameters);

    expect(validate({ workflowId: 'workflow-1' })).toBe(true);
    expect(validate({ workflowId: 'workflow-1', message: 'Update the page.' })).toBe(false);
  });

  it.each([
    ['minimal', { output: 'html', device: 'desktop' }, true],
    ['reference limit', { output: 'html', device: 'desktop', referenceArtifactIds: Array.from({ length: MAX_UI_REFERENCE_ARTIFACTS }, (_, index) => `artifact-${index}`) }, true],
    ['too many references', { output: 'html', device: 'desktop', referenceArtifactIds: Array.from({ length: MAX_UI_REFERENCE_ARTIFACTS + 1 }, (_, index) => `artifact-${index}`) }, false],
    ['duplicate references', { output: 'html', device: 'desktop', referenceArtifactIds: ['same', 'same'] }, false],
    ['unsafe reference', { output: 'html', device: 'desktop', referenceArtifactIds: ['../outside'] }, false],
    ['unsafe target', { output: 'html', device: 'desktop', targetArtifact: { id: '../outside', revision: 1 } }, false],
    ['invalid design system', { output: 'html', device: 'desktop', designSystem: { id: 'invented', revision: 1, contentHash: 'a'.repeat(64) } }, false],
    ['maximum viewport', { output: 'html', device: 'mobile', viewport: { width: 8192, height: 8192 } }, true],
    ['oversized viewport', { output: 'html', device: 'mobile', viewport: { width: 8193, height: 844 } }, false],
    ['fractional viewport', { output: 'html', device: 'mobile', viewport: { width: 390.5, height: 844 } }, false],
    ['unknown field', { output: 'html', device: 'desktop', unknown: true }, false],
  ] as const)('keeps the generated UI schema and parser aligned for %s', (_name, request, valid) => {
    const tool = createUIWorkflowTools()[0].function as { parameters: { properties: { request: Record<string, unknown> } } };
    const validate = new Ajv().compile(tool.parameters.properties.request);

    expect(validate(request)).toBe(valid);
    if (valid) {
      expect(parseUIDesignRequest(request)).toEqual(request);
    } else {
      expect(() => parseUIDesignRequest(request)).toThrow();
    }
  });
});

describe('OpenAI-compatible runtime', () => {
  it('reports unavailable until daemon has a configured provider profile', async () => {
    const runtime = createOpenAIRuntime({ providerProfileStore: new InMemoryProviderProfileStore() });

    await expect(runtime.detect()).resolves.toMatchObject({
      available: false,
      reason: expect.stringContaining('provider profile'),
    });
  });

  it('executes a discovered project tool through the shared registry', async () => {
    const tools = new HostToolRegistry();
    const execute = vi.fn(async () => ({ items: [{ name: 'Logo.png' }] }));

    tools.register({ name: 'resource_list', domain: 'project', requiredScopes: ['project:read'], sideEffectLevel: 'read',
      inputSchema: { type: 'object' }, description: 'Find inputs', isAvailable: () => true, execute });
    const responses = [
      discoverSSE('project'),
      sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'list-call', type: 'function', function: { name: 'resource_list', arguments: '{}' } }] }, finish_reason: 'tool_calls' }] }]),
      sse([{ choices: [{ delta: { content: 'Done' }, finish_reason: 'stop' }] }]),
    ];
    const requests: string[] = [];
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(), hostTools: () => tools,
      fetch: async (_input, init) => {
 requests.push(String(init?.body));

 return responses.shift()!;
},
    });
    const done = Promise.withResolvers<string>();

    await runtime.start(createInput(), { emit: async () => {}, end: async reason => done.resolve(reason), fail: async code => done.resolve(code) }, await createTestLaunchContext());
    expect(await done.promise).toBe('completed');
    expect(execute).toHaveBeenCalledOnce();
    expect(requests[2]).toContain('Logo.png');
  });

  it('keeps a stable system/tool prefix and orders tool turns before dynamic context', async () => {
    const requests: { url: URL; request: ProviderRequest; body: Record<string, unknown> }[] = [];
    const transport: OpenAICompatibleTransport = {
      async fetch (url, request) {
        requests.push({ url, request, body: JSON.parse(String(request.body)) as Record<string, unknown> });

        return {
          response: requests.length === 1
            ? sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'snapshot-call', type: 'function', function: { name: 'canvas_snapshot', arguments: '{}' } }] }, finish_reason: 'tool_calls' }] }])
            : sse([{ choices: [{ delta: { content: 'Done.' }, finish_reason: 'stop' }] }]),
          close: async () => {},
        };
      },
    };
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), transport });
    const endings: string[] = [];

    await runtime.start(createInput(), {
      emit: async () => {}, end: async reason => { endings.push(reason); }, fail: async code => { throw new Error(code); },
    }, await createTestLaunchContext());
    await waitFor(() => endings.length === 1);

    expect(requests).toHaveLength(2);
    expect(requests.map(({ url }) => url.pathname)).toEqual(['/v1/chat/completions', '/v1/chat/completions']);

    const firstMessages = requests[0].body.messages as { role: string; content: unknown }[];
    const secondMessages = requests[1].body.messages as { role: string; content: unknown; tool_call_id?: string }[];

    expect(firstMessages[0].role).toBe('system');
    expect(firstMessages.at(-1)?.role).toBe('user');
    expect(String(firstMessages.at(-1)?.content)).toContain('Make the title blue.');
    expect(requests[1].body.messages).toBeDefined();
    expect(secondMessages[0]).toEqual(firstMessages[0]);

    const toolCallIndex = secondMessages.findIndex(message => Array.isArray((message as { tool_calls?: unknown }).tool_calls));
    const toolResultIndex = secondMessages.findIndex(message => message.role === 'tool' && message.tool_call_id === 'snapshot-call');

    expect(toolCallIndex).toBeGreaterThan(0);
    expect(toolResultIndex).toBe(toolCallIndex + 1);

    const toolNames = (body: Record<string, unknown>): string[] => ((body.tools as { function: { name: string } }[] | undefined) ?? [])
      .map(tool => tool.function.name);

    expect(toolNames(requests[1].body)).toEqual(toolNames(requests[0].body));
    for (const { body } of requests) {
      const serialized = JSON.stringify(body);

      expect(serialized).not.toContain('cache_control');
      expect(serialized).not.toContain('prompt_cache');
      expect(serialized).not.toContain('anthropic');
      expect(serialized).not.toContain('gemini');
    }
  });

  it('stays unavailable while a provider profile is waiting for model discovery', async () => {
    const store = new InMemoryProviderProfileStore();

    await store.upsert({
      id: 'kimi-default',
      displayName: 'Kimi',
      protocol: 'openai-compatible',
      baseUrl: 'https://api.moonshot.cn/v1',
      model: '',
      apiKey: 'byok-test-key',
    });
    const runtime = createOpenAIRuntime({ providerProfileStore: store });

    await expect(runtime.detect()).resolves.toMatchObject({
      available: false,
      reason: expect.stringContaining('model'),
    });
  });

  it('loads API tool schemas only after the model discovers a task domain', async () => {
    const requests: Record<string, unknown>[] = [];
    const fetch = vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;

      requests.push(body);
      if (requests.length === 1) {
        return sse([{ choices: [{ delta: { tool_calls: [{
          index: 0, id: 'discover-ui', type: 'function', function: { name: 'agent_tools_discover', arguments: '{"domain":"ui"}' },
        }] }, finish_reason: 'tool_calls' }] }]);
      }

      return sse([{ choices: [{ delta: { content: 'Ready for UI work.' }, finish_reason: 'stop' }] }]);
    });
    const registry = createTestHostTools((await createTestLaunchContext()).builtInSkills, { ui: async () => ({}) });
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), fetch, hostTools: () => registry });
    const endings: string[] = [];

    await runtime.start(createInput(), {
      emit: async () => {}, end: async reason => { endings.push(reason); }, fail: async code => { throw new Error(code); },
    }, {
      ...await createTestLaunchContext(),
      toolEnvironment: { ARTIS_TOOL_TOKEN: 'test-token', ARTIS_DAEMON_URL: 'http://127.0.0.1:4000' },
    });
    await waitFor(() => endings.length === 1);

    const firstTools = requests[0].tools as { function: { name: string } }[];
    const secondTools = requests[1].tools as { function: { name: string } }[];

    expect(firstTools.map(tool => tool.function.name)).toEqual(['skill_reference', 'agent_tools_discover']);
    expect(secondTools.map(tool => tool.function.name)).toContain('ui_workflow_start');
    expect(JSON.stringify(requests[0])).not.toContain('createUIDesignRequest');
    expect(endings).toEqual(['completed']);
  });

  it('does not duplicate canvas_command_proposal when hostTools already registers it', async () => {
    const requests: Record<string, unknown>[] = [];
    const fetch = vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (requests.length === 1) {
        return discoverSSE('canvas');
      }

      return sse([{ choices: [{ delta: { content: 'Canvas tools ready.' }, finish_reason: 'stop' }] }]);
    });
    const context = await createTestLaunchContext();
    const registry = createTestHostTools(context.builtInSkills);

    registry.register({
      name: 'canvas_command_proposal',
      domain: 'canvas',
      requiredScopes: [],
      sideEffectLevel: 'confirmable',
      description: 'Host-managed canvas proposal tool.',
      inputSchema: { type: 'object' },
      isAvailable: () => true,
      execute: async () => ({}),
    });
    registry.register({
      name: 'canvas_inspect',
      domain: 'canvas',
      requiredScopes: [],
      sideEffectLevel: 'read',
      description: 'Host-managed canvas inspect tool.',
      inputSchema: { type: 'object' },
      isAvailable: () => true,
      execute: async () => ({}),
    });

    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), fetch, hostTools: () => registry });
    const endings: string[] = [];
    const toolResults: unknown[] = [];

    await runtime.start(createInput(), {
      emit: async event => {
        if (event.type === 'tool_result') {
          toolResults.push(event.content);
        }
      },
      end: async reason => { endings.push(reason); },
      fail: async code => { throw new Error(code); },
    }, context);
    await waitFor(() => endings.length === 1);

    const secondTools = (requests[1].tools as { function: { name: string } }[]).map(tool => tool.function.name);

    expect(secondTools.filter(name => name === 'canvas_command_proposal')).toEqual(['canvas_command_proposal']);
    expect(new Set(secondTools).size).toBe(secondTools.length);
    expect(toolResults).toContainEqual({
      domain: 'canvas',
      tools: ['canvas_command_proposal', 'canvas_inspect'],
      schemasAddedOnNextRequest: true,
    });
    expect(endings).toEqual(['completed']);
  });

  it('respects hostTools unavailability for canvas_command_proposal instead of injecting a fallback copy', async () => {
    const requests: Record<string, unknown>[] = [];
    const fetch = vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (requests.length === 1) {
        return discoverSSE('canvas');
      }

      return sse([{ choices: [{ delta: { content: 'Read-only canvas.' }, finish_reason: 'stop' }] }]);
    });
    const context = await createTestLaunchContext();
    const registry = createTestHostTools(context.builtInSkills);

    registry.register({
      name: 'canvas_command_proposal',
      domain: 'canvas',
      requiredScopes: [],
      sideEffectLevel: 'confirmable',
      description: 'Host-managed canvas proposal tool.',
      inputSchema: { type: 'object' },
      isAvailable: () => false,
      execute: async () => ({}),
    });
    registry.register({
      name: 'canvas_inspect',
      domain: 'canvas',
      requiredScopes: [],
      sideEffectLevel: 'read',
      description: 'Host-managed canvas inspect tool.',
      inputSchema: { type: 'object' },
      isAvailable: () => true,
      execute: async () => ({}),
    });

    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), fetch, hostTools: () => registry });
    const endings: string[] = [];

    await runtime.start(createInput(), {
      emit: async () => {},
      end: async reason => { endings.push(reason); },
      fail: async code => { throw new Error(code); },
    }, context);
    await waitFor(() => endings.length === 1);

    const secondTools = (requests[1].tools as { function: { name: string } }[]).map(tool => tool.function.name);

    expect(secondTools).not.toContain('canvas_command_proposal');
    expect(secondTools).toContain('canvas_inspect');
    expect(endings).toEqual(['completed']);
  });

  it('normalizes a streamed tool call and continues only after a canvas receipt', async () => {
    const toolArguments = {
      intent: 'Set the title color to blue.',
      risk: 'low',
      requiresConfirmation: false,
      commands: [{
        commandId: 'item.updateProperty',
        args: { itemId: 'title', property: { color: '#1677ff' } },
        targetIds: ['title'],
      }],
    };
    const responses = [
      discoverSSE('canvas'),
      sse([
        { choices: [{ delta: { content: 'I can update the title. ', reasoning_content: 'Internal deliberation must stay private.' }, finish_reason: null }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call-1', type: 'function', function: { name: 'canvas_command_proposal', arguments: JSON.stringify(toolArguments) } }] }, finish_reason: 'tool_calls' }] },
        { choices: [], usage: { prompt_tokens: 10, completion_tokens: 4 } },
      ]),
      sse([
        { choices: [{ delta: { content: 'The title is now blue.' }, finish_reason: 'stop' }] },
        { choices: [], usage: { prompt_tokens: 20, completion_tokens: 6 } },
      ]),
    ];
    const requests: RequestInit[] = [];
    const fetch: typeof globalThis.fetch = async (_input, init) => {
      requests.push(init ?? {});

      return responses.shift()!;
    };
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), fetch });
    const events: AgentRunEventPayload[] = [];
    const endings: string[] = [];
    const failures: string[] = [];
    const sink: AgentRuntimeEventSink = {
      emit: async event => {
        events.push(event);
      },
      end: async reason => {
        endings.push(reason);
      },
      fail: async code => {
        failures.push(code);
      },
    };

    const handle = await runtime.start(createInput(), sink, await createTestLaunchContext());

    await waitFor(() => events.some(event => event.type === 'canvas_command_proposal'));
    const proposal = events.find(event => event.type === 'canvas_command_proposal');

    if (proposal?.type !== 'canvas_command_proposal') {
      throw new Error('Expected a canvas proposal.');
    }
    const receipt: CanvasCommandResult = {
      proposalId: proposal.proposal.proposalId,
      status: 'applied',
      previousCanvasRevision: 2,
      canvasRevision: 3,
      commands: [{ commandInstanceId: proposal.proposal.commands[0].commandInstanceId, status: 'applied', affectedElementIds: ['title'] }],
      affectedElementIds: ['title'],
      snapshot: { ...snapshot, canvasRevision: 3, snapshotId: 'snapshot-3' },
    };

    await handle.receiveCommandResult?.(receipt);
    await waitFor(() => endings.length === 1);

    const firstBody = requests[0].body as string;
    const secondBody = requests[1].body as string;
    const thirdBody = requests[2].body as string;

    expect(requests).toHaveLength(3);
    expect(firstBody).not.toContain('byok-test-key');
    expect(JSON.parse(firstBody)).toMatchObject({ max_tokens: 32_768 });
    expect(secondBody).toContain('canvas_command_proposal');
    expect(firstBody).toContain('skill_reference');
    expect(firstBody).toContain('references/commands.json');
    expect(firstBody).not.toContain('<skill-reference');
    expect(secondBody).toContain('"commandId":{"const":"item.updateProperty"');
    expect(thirdBody).toContain('"role":"tool"');
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'text_delta', delta: 'I can update the title. ' }),
      expect.objectContaining({ type: 'tool_use', toolUseId: proposal.proposal.proposalId }),
      expect.objectContaining({ type: 'usage', usage: expect.objectContaining({ unit: 'tokens', inputTokens: 10, outputTokens: 4, totalTokens: 14, source: 'provider-reported' }) }),
      expect.objectContaining({ type: 'text_delta', delta: 'The title is now blue.' }),
    ]));
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'thinking_delta', delta: 'Internal deliberation must stay private.' }),
    ]));
    expect(proposal.proposal).toMatchObject({
      runId: 'run-1',
      baseCanvasRevision: 2,
      commands: [{ commandId: 'item.updateProperty', commandInstanceId: `${proposal.proposal.proposalId}:command:1` }],
    });
    expect(endings).toEqual(['completed']);
    expect(failures).toEqual([]);
  });

  it('includes a live Canvas delta in the next provider request', async () => {
    const proposalArguments = {
      intent: 'Set the title color to blue.',
      risk: 'low',
      requiresConfirmation: false,
      commands: [{ commandId: 'item.updateProperty', args: { itemId: 'title', property: { color: '#1677ff' } }, targetIds: ['title'] }],
    };
    const responses = [
      discoverSSE('canvas'),
      sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call-1', type: 'function', function: { name: 'canvas_command_proposal', arguments: JSON.stringify(proposalArguments) } }] }, finish_reason: 'tool_calls' }] }]),
      sse([{ choices: [{ delta: { content: 'The title is now blue.' }, finish_reason: 'stop' }] }]),
    ];
    const requests: Record<string, unknown>[] = [];
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      fetch: async (_input, init) => {
        requests.push(JSON.parse(init?.body as string) as Record<string, unknown>);

        return responses.shift()!;
      },
    });
    const events: AgentRunEventPayload[] = [];
    const endings: string[] = [];
    const sink: AgentRuntimeEventSink = {
      emit: async event => {
        events.push(event);
      },
      end: async reason => {
        endings.push(reason);
      },
      fail: async code => {
        throw new Error(code);
      },
    };
    const handle = await runtime.start(createInput(), sink, await createTestLaunchContext());

    await waitFor(() => events.some(event => event.type === 'canvas_command_proposal'));
    const proposal = events.find(event => event.type === 'canvas_command_proposal');

    if (proposal?.type !== 'canvas_command_proposal') {
      throw new Error('Expected a canvas proposal.');
    }
    await handle.receiveCanvasContext?.({
      protocolVersion: PROTOCOL_VERSION,
      runId: 'run-1',
      conversationId: 'session-1',
      canvasRevision: 3,
      kind: 'delta',
      delta: { kind: 'document.changed', canvasRevision: 3, snapshotId: 'snapshot-3', affectedElementIds: ['title'], summary: 'The title changed.', origin: 'user' },
    });
    await handle.receiveCommandResult?.({
      proposalId: proposal.proposal.proposalId,
      status: 'stale',
      previousCanvasRevision: 2,
      canvasRevision: 3,
      commands: [{ commandInstanceId: proposal.proposal.commands[0].commandInstanceId, status: 'stale', affectedElementIds: [] }],
      affectedElementIds: [],
      snapshot: { ...snapshot, canvasRevision: 3, snapshotId: 'snapshot-3' },
    });
    await waitFor(() => endings.length === 1);

    expect(requests[2].messages).toEqual(expect.arrayContaining([
      expect.objectContaining({ role: 'user', content: expect.stringContaining('"canvasRevision":3') }),
      expect.objectContaining({ role: 'tool' }),
    ]));
    expect((requests[2].messages as { content?: unknown }[]).find(message => typeof message.content === 'string' && message.content.includes('Current Canvas context update'))).toBeDefined();
  });

  it('appends a real Canvas change only once while the scene clock keeps advancing', async () => {
    const proposalArguments = {
      intent: 'Set the title color to blue.', risk: 'low', requiresConfirmation: false,
      commands: [{ commandId: 'item.updateProperty', args: { itemId: 'title', property: { color: '#1677ff' } }, targetIds: ['title'] }],
    };
    const responses = [
      discoverSSE('canvas'),
      ...[1, 2].map(index => sse([{ choices: [{ delta: { tool_calls: [{
        index: 0, id: `call-${index}`, type: 'function', function: { name: 'canvas_command_proposal', arguments: JSON.stringify(proposalArguments) },
      }] }, finish_reason: 'tool_calls' }] }])),
      sse([{ choices: [{ delta: { content: 'Done.' }, finish_reason: 'stop' }] }]),
    ];
    const requests: Record<string, unknown>[] = [];
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      fetch: async (_input, init) => {
        requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);

        return responses.shift()!;
      },
    });
    const events: AgentRunEventPayload[] = [];
    const endings: string[] = [];
    const sink: AgentRuntimeEventSink = {
      emit: async event => { events.push(event); },
      end: async reason => { endings.push(reason); },
      fail: async code => { throw new Error(code); },
    };
    const handle = await runtime.start(createInput(), sink, await createTestLaunchContext());

    await waitFor(() => events.filter(event => event.type === 'canvas_command_proposal').length === 1);
    const firstProposal = events.find(event => event.type === 'canvas_command_proposal');

    if (firstProposal?.type !== 'canvas_command_proposal') {throw new Error('Expected the first canvas proposal.');}
    const currentSnapshot = {
      ...snapshot, canvasRevision: 3, snapshotId: 'snapshot-3', canvas: { readOnly: false, playing: true, currentTime: 1 },
    };
    const update: CanvasContextUpdate = {
      protocolVersion: PROTOCOL_VERSION, runId: 'run-1', conversationId: 'session-1', canvasRevision: 3,
      sequence: 1, kind: 'snapshot', snapshot: currentSnapshot,
    };

    await handle.receiveCanvasContext?.(update);
    await handle.receiveCommandResult?.({
      proposalId: firstProposal.proposal.proposalId, status: 'stale', previousCanvasRevision: 2, canvasRevision: 3,
      commands: [{ commandInstanceId: firstProposal.proposal.commands[0].commandInstanceId, status: 'stale', affectedElementIds: [] }],
      affectedElementIds: [], snapshot: currentSnapshot,
    });
    await waitFor(() => events.filter(event => event.type === 'canvas_command_proposal').length === 2);
    const secondProposal = events.filter(event => event.type === 'canvas_command_proposal')[1];

    if (secondProposal?.type !== 'canvas_command_proposal') {throw new Error('Expected the second canvas proposal.');}
    const later = { ...currentSnapshot, canvas: { ...currentSnapshot.canvas, currentTime: 2 } };

    await handle.receiveCanvasContext?.({ ...update, sequence: 2, snapshot: later });
    await handle.receiveCommandResult?.({
      proposalId: secondProposal.proposal.proposalId, status: 'stale', previousCanvasRevision: 3, canvasRevision: 3,
      commands: [{ commandInstanceId: secondProposal.proposal.commands[0].commandInstanceId, status: 'stale', affectedElementIds: [] }],
      affectedElementIds: [], snapshot: later,
    });
    await waitFor(() => endings.length === 1);

    const contextUpdates = (requests[3].messages as { content?: unknown }[]).filter(message =>
      typeof message.content === 'string' && message.content.includes('Current Canvas context update'));

    expect(contextUpdates).toHaveLength(1);
    expect(contextUpdates[0].content).toContain('snapshot-3');
    expect(contextUpdates[0].content).toContain('"playing":true');
    expect(contextUpdates[0].content).not.toMatch(/Conversation language|capabilities|persistedCanvas|currentTime/);
  });

  it('handles providers that stream empty id and name fragments after the initial tool call chunk', async () => {
    const toolArguments = {
      intent: 'Set the title color to blue.',
      risk: 'low',
      requiresConfirmation: false,
      commands: [{
        commandId: 'item.updateProperty',
        args: { itemId: 'title', property: { color: '#1677ff' } },
        targetIds: ['title'],
      }],
    };
    const argsJSON = JSON.stringify(toolArguments);
    const half = argsJSON.slice(0, Math.ceil(argsJSON.length / 2));
    const rest = argsJSON.slice(Math.ceil(argsJSON.length / 2));
    const responses = [
      discoverSSE('canvas'),
      sse([
        { choices: [{ delta: { content: 'I can update the title. ' }, finish_reason: null }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call-1', type: 'function', function: { name: 'canvas_command_proposal', arguments: '' } }] }, finish_reason: null }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, id: '', function: { arguments: half, name: '' } }] }, finish_reason: null }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, id: '', function: { arguments: rest, name: '' } }] }, finish_reason: null }] },
        { choices: [{ delta: { content: '' }, finish_reason: 'tool_calls' }] },
        { choices: [], usage: { prompt_tokens: 10, completion_tokens: 4 } },
      ]),
      sse([
        { choices: [{ delta: { content: 'The title is now blue.' }, finish_reason: 'stop' }] },
        { choices: [], usage: { prompt_tokens: 20, completion_tokens: 6 } },
      ]),
    ];
    const requests: RequestInit[] = [];
    const fetch: typeof globalThis.fetch = async (_input, init) => {
      requests.push(init ?? {});

      return responses.shift()!;
    };
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), fetch });
    const events: AgentRunEventPayload[] = [];
    const endings: string[] = [];
    const failures: string[] = [];
    const sink: AgentRuntimeEventSink = {
      emit: async event => {
        events.push(event);
      },
      end: async reason => {
        endings.push(reason);
      },
      fail: async code => {
        failures.push(code);
      },
    };
    const handle = await runtime.start(createInput(), sink, await createTestLaunchContext());

    await waitFor(() => events.some(event => event.type === 'canvas_command_proposal'));
    const proposal = events.find(event => event.type === 'canvas_command_proposal');

    if (proposal?.type !== 'canvas_command_proposal') {
      throw new Error('Expected a canvas proposal.');
    }
    const receipt: CanvasCommandResult = {
      proposalId: proposal.proposal.proposalId,
      status: 'applied',
      previousCanvasRevision: 2,
      canvasRevision: 3,
      commands: [{ commandInstanceId: proposal.proposal.commands[0].commandInstanceId, status: 'applied', affectedElementIds: ['title'] }],
      affectedElementIds: ['title'],
      snapshot: { ...snapshot, canvasRevision: 3, snapshotId: 'snapshot-3' },
    };

    await handle.receiveCommandResult?.(receipt);
    await waitFor(() => endings.length === 1);
    expect(failures).toEqual([]);
    expect(endings).toEqual(['completed']);
  });

  it.each([
    [{ maxInputTokens: 1 }, 'OPENAI_CONTEXT_BUDGET_EXCEEDED'],
    [{ maxRequestBytes: 1 }, 'OPENAI_REQUEST_SIZE_LIMIT'],
  ] as const)('rejects an oversized input before sending a request: %j', async (budget, code) => {
    const fetchImplementation = vi.fn<typeof fetch>();
    const failures: string[] = [];
    const runtime = createOpenAIRuntime({ budget, providerProfileStore: await createProfileStore(), fetch: fetchImplementation });

    await runtime.start(createInput(), {
      emit: async () => {}, end: async () => {}, fail: async failure => { failures.push(failure); },
    }, await createTestLaunchContext());
    await waitFor(() => failures.length === 1);
    expect(failures).toEqual([code]);
    expect(fetchImplementation).not.toHaveBeenCalled();
  });

  it('rejects unsupported provider tools without executing them and lets the model recover', async () => {
    const failures: { code: string; message: string }[] = [];
    const endings: string[] = [];
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(sse([{ choices: [{ delta: { tool_calls: [{
        index: 0, id: 'call-unknown', function: { name: 'unknown_tool', arguments: '{"unsafe":"ignored"}' },
      }] }, finish_reason: 'tool_calls' }] }]))
      .mockResolvedValueOnce(sse([{ choices: [{ delta: { content: 'Recovered.' }, finish_reason: 'stop' }] }]));
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), fetch });

    await runtime.start(createInput(), {
      emit: async () => {}, end: async reason => { endings.push(reason); },
      fail: async (code, message) => { failures.push({ code, message }); },
    }, await createTestLaunchContext());
    await waitFor(() => endings.length + failures.length === 1);

    expect(failures).toEqual([]);
    expect(endings).toEqual(['completed']);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(JSON.parse(String(fetch.mock.calls[1][1]?.body)).messages)).toContain('OPENAI_UNEXPECTED_TOOL_CALL');
    expect(JSON.stringify(JSON.parse(String(fetch.mock.calls[1][1]?.body)).messages)).toContain('No tool was executed');
  });

  it('fails unsupported provider calls that have no ID', async () => {
    const failures: { code: string; message: string }[] = [];
    const fetch: typeof globalThis.fetch = async () => sse([{ choices: [{ delta: { tool_calls: [{
      index: 0, function: { name: 'unknown_tool', arguments: '{}' },
    }] }, finish_reason: 'tool_calls' }] }]);
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), fetch });

    await runtime.start(createInput(), {
      emit: async () => {}, end: async () => {}, fail: async (code, message) => { failures.push({ code, message }); },
    }, await createTestLaunchContext());
    await waitFor(() => failures.length === 1);

    expect(failures[0]).toEqual({
      code: 'OPENAI_UNEXPECTED_TOOL_CALL',
      message: "The provider returned a tool call without an ID for 'unknown_tool'.",
    });
  });

  it('prunes old transcript turns from the actual provider request while keeping the current request', async () => {
    const failures: string[] = [];
    const endings: string[] = [];
    const fetchImplementation = vi.fn<typeof fetch>(async () => sse([{ choices: [{ delta: { content: 'Answer' } }] }]));
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), fetch: fetchImplementation });
    const input = createInput();

    input.transcript = [{ role: 'user', content: 'Old history '.repeat(40_000) }, ...input.transcript];
    await runtime.start(input, {
      emit: async () => {}, end: async reason => { endings.push(reason); }, fail: async code => { failures.push(code); },
    }, await createTestLaunchContext());
    await waitFor(() => endings.length + failures.length > 0);
    const body = String(fetchImplementation.mock.calls[0][1]?.body);

    expect(body).not.toContain('Old history');
    expect(body).toContain(input.message);
    expect(failures).toEqual([]);
    expect(endings).toEqual(['completed']);
  });

  it('bounds tool rounds before executing another tool and preserves complete provider tool pairs', async () => {
    const failures: string[] = [];
    const observed: AgentRunEventPayload[] = [];
    let requestCount = 0;
    const fetchImplementation = vi.fn<typeof fetch>(async () => {
      requestCount += 1;
      if (requestCount === 1) {
        return discoverSSE('canvas');
      }

      return sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: `call-${requestCount - 1}`, function: { name: 'canvas_snapshot', arguments: '{}' } }] } }] }]);
    });
    const runtime = createOpenAIRuntime({ budget: { maxToolRounds: 2 }, providerProfileStore: await createProfileStore(), fetch: fetchImplementation });

    await runtime.start(createInput(), {
      emit: async event => { observed.push(event); }, end: async () => {}, fail: async code => { failures.push(code); },
    }, await createTestLaunchContext());
    await waitFor(() => failures.length === 1);
    expect(failures).toEqual(['OPENAI_TOOL_ROUND_LIMIT']);
    expect(fetchImplementation).toHaveBeenCalledTimes(3);
    expect(observed.filter(event => event.type === 'tool_use')).toHaveLength(2);
    const third = JSON.parse(String(fetchImplementation.mock.calls[2][1]?.body)) as { messages: { role: string; tool_calls?: { id: string }[]; tool_call_id?: string }[] };

    expect(third.messages.at(-2)?.tool_calls?.[0].id).toBe('call-1');
    expect(third.messages.at(-1)?.tool_call_id).toBe('call-1');
  });

  it('omits oversized tool context without changing the persisted tool result', async () => {
    const endings: string[] = [];
    const observed: AgentRunEventPayload[] = [];
    const fetchImplementation = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(discoverSSE('canvas'))
      .mockResolvedValueOnce(sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'snapshot-call', function: { name: 'canvas_snapshot', arguments: '{}' } }] } }] }]))
      .mockResolvedValueOnce(sse([{ choices: [{ delta: { content: 'Done' } }] }]));
    const runtime = createOpenAIRuntime({ budget: { maxToolResultBytes: 64 }, providerProfileStore: await createProfileStore(), fetch: fetchImplementation });

    await runtime.start(createInput(), {
      emit: async event => { observed.push(event); }, end: async reason => { endings.push(reason); }, fail: async () => {},
    }, await createTestLaunchContext());
    await waitFor(() => endings.length === 1);
    const third = JSON.parse(String(fetchImplementation.mock.calls[2][1]?.body)) as { messages: { role: string; content: string }[] };

    expect(JSON.parse(third.messages.at(-1)!.content)).toEqual({ outputOmitted: true });
    expect(observed).toContainEqual(expect.objectContaining({ type: 'tool_result', content: snapshot }));
  });

  it.each([
    [{ maxOutputBytes: 5 }, 'abcdef', 'OPENAI_OUTPUT_LIMIT_EXCEEDED'],
    [{}, 'x'.repeat(1024 * 1024 + 1), 'OPENAI_STREAM_FRAME_LIMIT'],
  ] as const)('bounds provider output or stream frames: %j', async (budget, text, code) => {
    const failures: string[] = [];
    const observed: AgentRunEventPayload[] = [];
    const runtime = createOpenAIRuntime({
      budget, providerProfileStore: await createProfileStore(), fetch: async () => sse([{ choices: [{ delta: { content: text } }] }]),
    });

    await runtime.start(createInput(), {
      emit: async event => { observed.push(event); }, end: async () => {}, fail: async failure => { failures.push(failure); },
    }, await createTestLaunchContext());
    await waitFor(() => failures.length === 1);
    expect(failures).toEqual([code]);
    expect(observed.some(event => event.type === 'text_delta')).toBe(false);
  });

  it.each(['references/commands.json', 'SKILL.md', '../../outside'])('reads only a declared Skill reference on demand: %s', async reference => {
    const context = await createTestLaunchContext();
    const endings: string[] = [];
    const fetchImplementation = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'reference-call', function: { name: 'skill_reference', arguments: JSON.stringify({ skillId: 'artis-canvas', reference }) } }] } }] }]))
      .mockResolvedValueOnce(sse([{ choices: [{ delta: { content: 'Done' } }] }]));
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      fetch: fetchImplementation,
      hostTools: () => createTestHostTools(context.builtInSkills),
    });

    await runtime.start(createInput(), { emit: async () => {}, end: async reason => { endings.push(reason); }, fail: async () => {} }, context);
    await waitFor(() => endings.length === 1);
    const second = JSON.parse(String(fetchImplementation.mock.calls[1][1]?.body)) as { messages: { content: string }[] };
    const result = JSON.parse(second.messages.at(-1)!.content) as { content?: string; errorCode?: string };

    if (reference === 'SKILL.md') {
      expect(result.content).toBe(context.builtInSkills.skills.find(skill => skill.id === 'artis-canvas')?.instructions);
    } else if (reference.startsWith('references/')) {
      expect(result.content).toBe(context.builtInSkills.skills.find(skill => skill.id === 'artis-canvas')?.references.get(reference));
    } else {
      expect(result.errorCode).toBe('SKILL_REFERENCE_NOT_FOUND');
    }
    expect(String(fetchImplementation.mock.calls[0][1]?.body)).not.toContain('<skill-reference');
  });

  it('stops streamed tool arguments at the UTF-8 byte limit before accepting later output', async () => {
    const observed: AgentRunEventPayload[] = [];
    const failures: string[] = [];
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      fetch: async () => sse([
        { choices: [{ delta: { tool_calls: [{ index: 0, id: 'large-call', function: { name: 'canvas_command_proposal', arguments: '\u754c'.repeat(21_000) } }] } }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '\u754c'.repeat(1000) } }] } }] },
        { choices: [{ delta: { content: 'Must not be emitted.' } }] },
      ]),
    });

    await runtime.start(createInput(), {
      emit: async event => { observed.push(event); },
      end: async () => {},
      fail: async code => { failures.push(code); },
    }, await createTestLaunchContext());
    await waitFor(() => failures.length === 1);
    expect(failures).toEqual(['OPENAI_TOOL_ARGUMENTS_TOO_LARGE']);
    expect(observed.some(event => event.type === 'text_delta')).toBe(false);
  });

  it('reports the tool name when streamed arguments are invalid JSON', async () => {
    const diagnostics: unknown[] = [];
    const observed: AgentRunEventPayload[] = [];
    let callCount = 0;
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      logInvalidToolArguments: diagnostic => { diagnostics.push(diagnostic); },
      fetch: async () => {
        callCount += 1;
        if (callCount === 1) {
          return discoverSSE('canvas');
        }

        return sse([
          { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call-invalid', type: 'function', function: { name: 'canvas_command_proposal', arguments: '{"intent":' } }] }, finish_reason: 'tool_calls' }] },
        ]);
      },
    });
    const failures: { code: string; message: string }[] = [];
    const sink: AgentRuntimeEventSink = {
      emit: async event => { observed.push(event); },
      end: async () => {},
      fail: async (code, message) => {
        failures.push({ code, message });
      },
    };

    await runtime.start(createInput(), sink, await createTestLaunchContext());
    await waitFor(() => failures.length === 1);

    expect(failures).toEqual([{
      code: 'OPENAI_INVALID_TOOL_ARGUMENTS',
      message: 'The provider returned invalid \'canvas_command_proposal\' arguments: the assembled arguments are not valid JSON (10 characters across 1 fragments).',
    }]);
    expect(diagnostics).toHaveLength(3);
    expect(diagnostics[0]).toEqual({
      runId: 'run-1', model: 'gpt-4.1-mini', toolName: 'canvas_command_proposal',
      argumentBytes: 10, argumentChunks: 1, rawArguments: '{"intent":',
    });
    expect(failures[0].message).not.toContain('{"intent":');
    expect(observed.filter(event => event.type === 'tool_result' && event.toolUseId !== 'discover-run-1-discover-canvas')).toEqual([]);
  });

  it('reports non-string streamed argument fragments instead of silently dropping them', async () => {
    let callCount = 0;
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      fetch: async () => {
        callCount += 1;
        if (callCount === 1) {
          return discoverSSE('canvas');
        }

        return sse([
          { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call-object-arguments', type: 'function', function: { name: 'canvas_command_proposal', arguments: { intent: 'invalid' } } }] }, finish_reason: 'tool_calls' }] },
        ]);
      },
    });
    const failures: { code: string; message: string }[] = [];
    const sink: AgentRuntimeEventSink = {
      emit: async () => {},
      end: async () => {},
      fail: async (code, message) => {
        failures.push({ code, message });
      },
    };

    await runtime.start(createInput(), sink, await createTestLaunchContext());
    await waitFor(() => failures.length === 1);

    expect(failures).toEqual([{
      code: 'OPENAI_INVALID_TOOL_ARGUMENTS',
      message: 'The provider returned invalid \'canvas_command_proposal\' arguments: one or more streamed argument fragments were not strings.',
    }]);
  });

  it('feeds invalid JSON tool arguments and invalid canvas proposals back to the model for bounded correction', async () => {
    const context = await createTestLaunchContext();
    const diagnostics: unknown[] = [];
    const observed: AgentRunEventPayload[] = [];
    const endings: string[] = [];
    const requestBodies: Record<string, unknown>[] = [];
    let callCount = 0;
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      hostTools: () => createTestHostTools(context.builtInSkills),
      logInvalidToolArguments: diagnostic => { diagnostics.push(diagnostic); },
      fetch: async (_input, init) => {
        callCount += 1;
        requestBodies.push(JSON.parse(init?.body as string) as Record<string, unknown>);
        if (callCount === 1) {
          return sse([
            {
              choices: [{
                delta: {
                  tool_calls: [{
                    index: 0,
                    id: 'call-bad-json',
                    type: 'function',
                    function: {
                      name: 'skill_reference',
                      arguments: '{"skillId":"ui-design","path":"references/anti-slop.md"}}',
                    },
                  }],
                },
                finish_reason: 'tool_calls',
              }],
            },
          ]);
        }
        if (callCount === 2) {
          return sse([
            {
              choices: [{
                delta: {
                  tool_calls: [{
                    index: 0,
                    id: 'call-fixed-json',
                    type: 'function',
                    function: {
                      name: 'skill_reference',
                      arguments: '{"skillId":"ui-design","path":"references/anti-slop.md"}',
                    },
                  }],
                },
                finish_reason: 'tool_calls',
              }],
            },
          ]);
        }
        if (callCount === 3) {
          return discoverSSE('canvas');
        }
        if (callCount === 4) {
          return sse([
            {
              choices: [{
                delta: {
                  tool_calls: [{
                    index: 0,
                    id: 'call-bad-proposal',
                    type: 'function',
                    function: {
                      name: 'canvas_command_proposal',
                      arguments: JSON.stringify({
                        proposal: {
                          intent: 'Create a frame.',
                          risk: 'low',
                          requiresConfirmation: false,
                          commands: [{ commandId: 'item.create', args: { schemas: { type: 'frame', name: 'Hero', property: {} } } }],
                        },
                      }),
                    },
                  }],
                },
                finish_reason: 'tool_calls',
              }],
            },
          ]);
        }
        if (callCount === 5) {
          return sse([
            {
              choices: [{
                delta: {
                  tool_calls: [{
                    index: 0,
                    id: 'call-fixed-proposal',
                    type: 'function',
                    function: {
                      name: 'canvas_command_proposal',
                      arguments: JSON.stringify({
                        intent: 'Create a frame.',
                        risk: 'low',
                        requiresConfirmation: false,
                        commands: [{ commandId: 'item.create', args: { schemas: { type: 'frame', name: 'Hero', property: {} } } }],
                      }),
                    },
                  }],
                },
                finish_reason: 'tool_calls',
              }],
            },
          ]);
        }

        return sse([{ choices: [{ delta: { content: 'done' }, finish_reason: 'stop' }] }]);
      },
    });
    const failures: { code: string; message: string }[] = [];
    const sink: AgentRuntimeEventSink = {
      emit: async event => { observed.push(event); },
      end: async reason => { endings.push(reason); },
      fail: async (code, message) => { failures.push({ code, message }); },
    };

    const handle = await runtime.start({ ...createInput(), commandCapabilities: ['item.create'] }, sink, context);

    await waitFor(() => observed.some(event => event.type === 'canvas_command_proposal'));
    const proposalEvent = observed.find(event => event.type === 'canvas_command_proposal');

    if (proposalEvent?.type !== 'canvas_command_proposal') {
      throw new Error('Expected a Canvas proposal.');
    }
    await handle.receiveCommandResult?.({
      proposalId: proposalEvent.proposal.proposalId,
      status: 'applied',
      previousCanvasRevision: 2,
      canvasRevision: 3,
      commands: [{ commandInstanceId: proposalEvent.proposal.commands[0].commandInstanceId, status: 'applied', affectedElementIds: ['hero-1'] }],
      affectedElementIds: ['hero-1'],
      snapshot: { ...snapshot, canvasRevision: 3, snapshotId: 'snapshot-3' },
    });
    await waitFor(() => endings.length === 1);

    expect(failures).toEqual([]);
    expect(diagnostics).toHaveLength(1);
    expect(endings).toEqual(['completed']);
    expect(observed.some(event => event.type === 'tool_use' && event.name === 'skill_reference')).toBe(true);

    const secondMessages = requestBodies[1].messages as { role: string; content?: string; tool_calls?: { id: string; function: { arguments: string } }[] }[];
    const placeholderCall = secondMessages.find(message => message.role === 'assistant' && message.tool_calls?.[0]?.id === 'call-bad-json');
    const jsonFeedback = secondMessages.find(message => message.role === 'tool');

    expect(placeholderCall?.tool_calls?.[0].function.arguments).toBe('{}');
    expect(jsonFeedback?.content).toContain('OPENAI_INVALID_TOOL_ARGUMENTS');
    expect(jsonFeedback?.content).toContain('parseError');

    const fifthMessages = requestBodies[4].messages as { role: string; content?: string; tool_call_id?: string }[];
    const proposalFeedback = fifthMessages.find(message => message.role === 'tool' && message.tool_call_id === 'call-bad-proposal');

    expect(proposalFeedback?.content).toContain('OPENAI_INVALID_PROPOSAL');
  });

  it('uses Kimi current max completion parameter for configured runs', async () => {
    const store = new InMemoryProviderProfileStore();

    await store.upsert({
      id: 'kimi-default',
      displayName: 'Kimi',
      protocol: 'openai-compatible',
      baseUrl: 'https://api.moonshot.cn/v1',
      maxTokens: 131_072,
      model: 'kimi-k3',
      apiKey: 'sk-kimi-test',
    });
    let requestBody: Record<string, unknown> | undefined;
    const runtime = createOpenAIRuntime({
      providerProfileStore: store,
      fetch: async (_input, init) => {
        requestBody = JSON.parse(init?.body as string) as Record<string, unknown>;

        return sse([{ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }]);
      },
    });
    const endings: string[] = [];
    const sink: AgentRuntimeEventSink = {
      emit: async () => {},
      end: async reason => {
        endings.push(reason);
      },
      fail: async code => {
        throw new Error(code);
      },
    };

    await runtime.start(createInput('kimi-default'), sink, await createTestLaunchContext());
    await waitFor(() => endings.length === 1);

    expect(requestBody).toMatchObject({ max_completion_tokens: 131_072 });
    expect(requestBody).not.toHaveProperty('max_tokens');
  });

  it('exposes media generation for explicit requests without media keywords', async () => {
    const requestBodies: Record<string, unknown>[] = [];
    const mediaService = {
      configuration: () => ({
        protocolVersion: PROTOCOL_VERSION,
        providers: [
          { providerId: 'custom-image', apiKeyConfigured: true, credentialSource: 'file', baseUrl: 'https://images.example/v1', models: { image: 'configured-image-model' } },
          { providerId: 'volcengine', apiKeyConfigured: false, credentialSource: 'none', baseUrl: 'https://ark.example/v3', models: {} },
        ],
      }),
      models: () => ({
        protocolVersion: PROTOCOL_VERSION,
        providers: [
          { id: 'custom-image', label: 'Custom Image API', hint: 'Custom', surfaces: ['image'], defaultBaseUrl: 'https://images.example/v1', docsUrl: 'https://images.example/docs' },
          { id: 'volcengine', label: 'Volcengine Ark', hint: 'Volcengine', surfaces: ['image'], defaultBaseUrl: 'https://ark.example/v3', docsUrl: 'https://ark.example/docs' },
        ],
        models: [
          { id: 'configured-image-model', label: 'Configured image model', hint: 'Custom', providerId: 'custom-image', surface: 'image', capabilities: ['t2i'] },
          { id: 'volcengine-image', label: 'Volcengine image', hint: 'Volcengine', providerId: 'volcengine', surface: 'image', capabilities: ['t2i'] },
        ],
      }),
    } as MediaService;
    const responses = [
      discoverSSE('media'),
      sse([{ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }]),
    ];
    const fixture = mediaFixture(mediaService);
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      ...fixture.options,
      fetch: async (_input, init) => {
        requestBodies.push(JSON.parse(init?.body as string) as Record<string, unknown>);

        return responses.shift()!;
      },
    });
    const endings: string[] = [];
    const sink: AgentRuntimeEventSink = {
      emit: async () => {},
      end: async reason => {
        endings.push(reason);
      },
      fail: async code => {
        throw new Error(code);
      },
    };

    await runtime.start({ ...createInput(), message: '画一只小猫。' }, sink, await fixture.context());
    await waitFor(() => endings.length === 1);

    expect(requestBodies[0]?.tools).toEqual(expect.arrayContaining([
      expect.objectContaining({
        function: expect.objectContaining({
          name: 'agent_tools_discover',
          parameters: expect.objectContaining({
            properties: expect.objectContaining({
              domain: expect.objectContaining({
                type: 'string',
                enum: expect.arrayContaining(['media']),
              }),
            }),
          }),
        }),
      }),
    ]));
    expect(requestBodies[1]?.tools).toEqual(expect.arrayContaining([
      expect.objectContaining({
        function: expect.objectContaining({
          name: 'media_generate',
          parameters: expect.objectContaining({
            properties: expect.objectContaining({
              surface: { type: 'string', enum: ['image'] },
              providerId: { type: 'string', enum: ['custom-image'] },
              model: { type: 'string', enum: ['configured-image-model'] },
            }),
          }),
        }),
      }),
      expect.objectContaining({
        function: expect.objectContaining({
          name: 'media_repoll',
        }),
      }),
    ]));
  });

  it('recovers from a media request that omits confirmed references before task creation', async () => {
    const referencePath = 'artis-resource:dd1c01fac6d0e8ca3220311b148fbd115551c16e50385ad6faffe4ebd446411c.png';
    const mediaArguments = {
      surface: 'image', providerId: 'custom-image', model: 'configured-image-model',
      prompt: 'Create a product detail image', assetName: 'Product detail',
    };
    const correctedArguments = { ...mediaArguments, inputAssetPaths: [referencePath] };
    const mediaTask = {
      id: 'media-reference-retry', projectId: 'project-1', clientRequestId: 'request-reference-retry', status: 'done' as const,
      surface: 'image' as const, providerId: 'custom-image' as const, model: 'configured-image-model',
      request: { prompt: mediaArguments.prompt, assetName: mediaArguments.assetName, inputAssetPaths: [referencePath] }, progress: [],
      file: { path: 'artis-resource:b2f3f940b20b0d2c6d7b0fd519c8a6444f1af90981d7e5de9183003e1afd67ca.png', mimeType: 'image/png', size: 12 },
      startedAt: '2026-09-10T00:00:00.000Z', endedAt: '2026-09-10T00:00:01.000Z', createdAt: '2026-09-10T00:00:00.000Z', updatedAt: '2026-09-10T00:00:01.000Z',
    };
    const create = vi.fn(() => ({ protocolVersion: PROTOCOL_VERSION, task: mediaTask, created: true }));
    const mediaService = {
      configuration: () => ({ protocolVersion: PROTOCOL_VERSION, providers: [{ providerId: 'custom-image', apiKeyConfigured: true, credentialSource: 'file', baseUrl: 'https://images.example/v1', models: { image: 'configured-image-model' } }] }),
      models: () => ({
        protocolVersion: PROTOCOL_VERSION,
        providers: [{ id: 'custom-image', label: 'Custom Image API', hint: 'Custom', surfaces: ['image'], defaultBaseUrl: 'https://images.example/v1', docsUrl: 'https://images.example/docs' }],
        models: [{ id: 'configured-image-model', label: 'Configured image model', hint: 'Custom', providerId: 'custom-image', surface: 'image', capabilities: ['t2i'] }],
      }),
      create,
    } as unknown as MediaService;
    const responses = [
      discoverSSE('media'),
      sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call-missing-reference', type: 'function', function: { name: 'media_generate', arguments: JSON.stringify(mediaArguments) } }] }, finish_reason: 'tool_calls' }] }]),
      sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call-corrected-reference', type: 'function', function: { name: 'media_generate', arguments: JSON.stringify(correctedArguments) } }] }, finish_reason: 'tool_calls' }] }]),
      sse([{ choices: [{ delta: { content: 'Product detail generated.' }, finish_reason: 'stop' }] }]),
    ];
    const requests: Record<string, unknown>[] = [];
    const fixture = mediaFixture(mediaService, event => events.push(event), referencePath);
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      ...fixture.options,
      fetch: async (_input, init) => {
        requests.push(JSON.parse(init?.body as string) as Record<string, unknown>);

        return responses.shift()!;
      },
    });
    const events: AgentRunEventPayload[] = [];
    const endings: string[] = [];
    const failures: string[] = [];
    const context = {
      ...await fixture.context(),
      getCreativeExecutionContext: async () => ({ sessionId: 'session-1', briefVersion: 2, requiredInputAssetPaths: [referencePath] }),
    };

    await runtime.start(createInput(), {
      emit: async event => { events.push(event); },
      end: async reason => { endings.push(reason); },
      fail: async code => { failures.push(code); },
    }, context);
    await waitFor(() => endings.length + failures.length === 1);

    expect(failures).toEqual([]);
    expect(endings).toEqual(['completed']);
    expect(create).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledWith('project-1', expect.objectContaining({ inputAssetPaths: [referencePath] }), expect.objectContaining({ requiredInputAssetPaths: [referencePath] }));
    expect(events).toContainEqual(expect.objectContaining({ type: 'tool_result', isError: true, content: expect.objectContaining({ errorCode: 'MEDIA_MISSING_REFERENCES' }) }));
    expect(JSON.stringify((requests[2].messages as unknown[]))).toContain(referencePath);
  });

  it('recovers from parallel media and Canvas calls before adding the generated image', async () => {
    const mediaArguments = { surface: 'image', providerId: 'custom-image', model: 'configured-image-model', prompt: 'A small dog', assetName: '小狗肖像' };
    const canvasArguments = {
      intent: '将生成的图片添加到画布',
      risk: 'low',
      requiresConfirmation: false,
      commands: [{ commandId: 'item.create', args: { schemas: { type: 'sprite', name: '小狗肖像', property: { image: 'artis-resource:36feaddb488e3a72fd1a9cd79f95d07972d3d594f005c16e7eca2a1d4093a198.png' } } } }],
    };
    const task = {
      id: 'media-1', projectId: 'project-1', clientRequestId: 'request-1', status: 'done' as const, surface: 'image' as const, providerId: 'custom-image' as const, model: 'configured-image-model',
      request: { prompt: 'A small dog' }, progress: [], file: { path: 'artis-resource:36feaddb488e3a72fd1a9cd79f95d07972d3d594f005c16e7eca2a1d4093a198.png', mimeType: 'image/png', size: 12 },
      startedAt: '2026-09-10T00:00:00.000Z', endedAt: '2026-09-10T00:00:01.000Z', createdAt: '2026-09-10T00:00:00.000Z', updatedAt: '2026-09-10T00:00:01.000Z',
    };
    const create = vi.fn(() => ({ protocolVersion: PROTOCOL_VERSION, task, created: true }));
    const mediaService = {
      configuration: () => ({ protocolVersion: PROTOCOL_VERSION, providers: [{ providerId: 'custom-image', apiKeyConfigured: true, credentialSource: 'file', baseUrl: 'https://images.example/v1', models: { image: 'configured-image-model' } }] }),
      models: () => ({
        protocolVersion: PROTOCOL_VERSION,
        providers: [{ id: 'custom-image', label: 'Custom Image API', hint: 'Custom', surfaces: ['image'], defaultBaseUrl: 'https://images.example/v1', docsUrl: 'https://images.example/docs' }],
        models: [{ id: 'configured-image-model', label: 'Configured image model', hint: 'Custom', providerId: 'custom-image', surface: 'image', capabilities: ['t2i'] }],
      }),
      create,
    } as unknown as MediaService;
    const parallelCanvasArguments = {
      ...canvasArguments,
      commands: [{ commandId: 'item.create', args: { schemas: { type: 'sprite', name: '小狗肖像', property: { image: 'artis-resource:ab3a4ed84b919bcf7b3421c9c15c863223942871f37d87603a09238289435032.png' } } } }],
    };
    const responses = [
      discoverSSE('media'),
      discoverSSE('canvas'),
      sse([{ choices: [{ delta: { tool_calls: [
        { index: 0, id: 'call-parallel-media', type: 'function', function: { name: 'media_generate', arguments: JSON.stringify(mediaArguments) } },
        { index: 1, id: 'call-parallel-canvas', type: 'function', function: { name: 'canvas_command_proposal', arguments: JSON.stringify(parallelCanvasArguments) } },
      ] }, finish_reason: 'tool_calls' }] }]),
      sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call-media', type: 'function', function: { name: 'media_generate', arguments: JSON.stringify(mediaArguments) } }] }, finish_reason: 'tool_calls' }] }]),
      sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call-canvas', type: 'function', function: { name: 'canvas_command_proposal', arguments: JSON.stringify(canvasArguments) } }] }, finish_reason: 'tool_calls' }] }]),
      sse([{ choices: [{ delta: { content: '图片已生成并添加到画布。' }, finish_reason: 'stop' }] }]),
    ];
    const requests: Record<string, unknown>[] = [];
    const fixture = mediaFixture(mediaService, event => events.push(event));
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), ...fixture.options, fetch: async (_input, init) => {
      requests.push(JSON.parse(init?.body as string) as Record<string, unknown>);

      return responses.shift()!;
    } });
    const events: AgentRunEventPayload[] = [];
    const endings: string[] = [];
    const sink: AgentRuntimeEventSink = {
      emit: async event => {
        events.push(event);
      },
      end: async reason => {
        endings.push(reason);
      },
      fail: async code => {
        throw new Error(code);
      },
    };
    const mediaSnapshot = { ...snapshot, capabilities: { ...snapshot.capabilities, commands: ['item.create'] } };
    const handle = await runtime.start({
      ...createInput(),
      message: '画一只小狗。',
      initialCanvasSnapshot: mediaSnapshot,
      commandCapabilities: ['item.create'],
    }, sink, await fixture.context());

    await waitFor(() => events.some(event => event.type === 'canvas_command_proposal'));

    const proposalEvent = events.find(event => event.type === 'canvas_command_proposal');

    if (proposalEvent?.type !== 'canvas_command_proposal') {
      throw new Error('Expected a Skill-driven Canvas proposal.');
    }
    expect(proposalEvent.proposal).toMatchObject({
      intent: '将生成的图片添加到画布',
      risk: 'low',
      requiresConfirmation: false,
      commands: [{ commandId: 'item.create', args: { schemas: { type: 'sprite', name: '小狗肖像', property: { image: 'artis-resource:36feaddb488e3a72fd1a9cd79f95d07972d3d594f005c16e7eca2a1d4093a198.png' } } } }],
    });
    expect(endings).toEqual([]);
    expect(create).toHaveBeenCalledOnce();
    expect(JSON.stringify(requests[3].messages)).toContain('OPENAI_PARALLEL_TOOL_CALLS_UNSUPPORTED');
    expect(JSON.stringify(requests[3].messages)).toContain('one tool call at a time');
    expect(events).toContainEqual(expect.objectContaining({
      type: 'tool_result', content: { task }, isError: false,
    }));
    const replies = requests[4].messages as { role: string; content: string; tool_call_id?: string }[];
    const generated = replies.find(reply => reply.role === 'tool' && reply.tool_call_id === 'call-media');

    expect(JSON.parse(generated!.content)).toMatchObject({ task: { id: task.id, status: 'done' } });
    expect(JSON.stringify(requests[4].messages)).toContain('artis-resource:36feaddb488e3a72fd1a9cd79f95d07972d3d594f005c16e7eca2a1d4093a198.png');

    const receipt: CanvasCommandResult = {
      proposalId: proposalEvent.proposal.proposalId,
      status: 'applied',
      previousCanvasRevision: 2,
      canvasRevision: 3,
      commands: [{ commandInstanceId: proposalEvent.proposal.commands[0].commandInstanceId, status: 'applied', affectedElementIds: ['generated-image'] }],
      affectedElementIds: ['generated-image'],
      snapshot: { ...mediaSnapshot, canvasRevision: 3, snapshotId: 'snapshot-3' },
    };

    await handle.receiveCommandResult?.(receipt);
    await waitFor(() => endings.length === 1);
    expect(endings).toEqual(['completed']);
  });

  it.each(['frame', 'card', 'group', 'video'])('preserves a %s element name until the Canvas receipt', async type => {
    const schemas = { type, name: 'Product introduction', property: {} };
    const responses = [
      discoverSSE('canvas'),
      sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call-named', type: 'function', function: { name: 'canvas_command_proposal', arguments: JSON.stringify({
        intent: 'Create a named element.', risk: 'low', requiresConfirmation: false,
        commands: [{ commandId: 'item.create', args: { schemas } }],
      }) } }] }, finish_reason: 'tool_calls' }] }]),
      sse([{ choices: [{ delta: { content: 'The named element was added.' }, finish_reason: 'stop' }] }]),
    ];
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), fetch: async () => responses.shift()! });
    const events: AgentRunEventPayload[] = [];
    const endings: string[] = [];
    const handle = await runtime.start({ ...createInput(), commandCapabilities: ['item.create'] }, {
      emit: async event => { events.push(event); },
      end: async reason => { endings.push(reason); },
      fail: async code => { throw new Error(code); },
    }, await createTestLaunchContext());

    await waitFor(() => events.some(event => event.type === 'canvas_command_proposal'));
    const event = events.find(event => event.type === 'canvas_command_proposal');

    if (event?.type !== 'canvas_command_proposal') {
      throw new Error('Expected a named Canvas proposal.');
    }
    expect(event.proposal.commands[0].args).toEqual({ schemas });
    expect(endings).toEqual([]);
    await handle.receiveCommandResult?.({
      proposalId: event.proposal.proposalId,
      status: 'applied', previousCanvasRevision: 2, canvasRevision: 3,
      commands: [{ commandInstanceId: event.proposal.commands[0].commandInstanceId, status: 'applied', affectedElementIds: ['named-element'] }],
      affectedElementIds: ['named-element'],
      snapshot: { ...snapshot, canvasRevision: 3, snapshotId: 'snapshot-3' },
    });
    await waitFor(() => endings.length === 1);
    expect(endings).toEqual(['completed']);
  });

  it('aborts an in-flight provider request when the run is canceled', async () => {
    let requestStarted = false;
    let requestAborted = false;
    const fetch: typeof globalThis.fetch = async (_input, init) => new Promise<Response>((_resolve, reject) => {
      requestStarted = true;
      init?.signal?.addEventListener('abort', () => {
        requestAborted = true;
        reject(new DOMException('Canceled.', 'AbortError'));
      }, { once: true });
    });
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), fetch });
    const sink: AgentRuntimeEventSink = {
      emit: async () => {},
      end: async () => {},
      fail: async () => {},
    };

    const handle = await runtime.start(createInput(), sink, await createTestLaunchContext());

    await waitFor(() => requestStarted);
    await runtime.cancel(handle);
    await waitFor(() => requestAborted);
  });

  it('cancels the active media task when its OpenAI run is canceled', async () => {
    const task = {
      id: 'media-active-run', projectId: 'project-1', clientRequestId: 'media-client-request', status: 'queued' as const,
      surface: 'image' as const, providerId: 'custom-image' as const, model: 'configured-image-model',
      request: { prompt: 'Generate a product image' }, progress: [],
      startedAt: '2026-09-10T00:00:00.000Z', createdAt: '2026-09-10T00:00:00.000Z', updatedAt: '2026-09-10T00:00:00.000Z',
    };
    const canceled = { ...task, status: 'cancelled' as const, error: { code: 'CANCELLED', message: 'Media generation was cancelled.' } };
    const canceledTask = Promise.withResolvers<typeof canceled>();
    const cancelTasks = vi.fn((taskIds: string[]) => {
      expect(taskIds).toEqual([task.id]);
      canceledTask.resolve(canceled);

      return [canceled];
    });
    const mediaService = {
      configuration: () => ({ protocolVersion: PROTOCOL_VERSION, providers: [{ providerId: 'custom-image', apiKeyConfigured: true, credentialSource: 'file', baseUrl: 'https://images.example/v1', models: { image: 'configured-image-model' } }] }),
      models: () => ({
        protocolVersion: PROTOCOL_VERSION,
        providers: [{ id: 'custom-image', label: 'Custom Image API', hint: 'Custom', surfaces: ['image'], defaultBaseUrl: 'https://images.example/v1', docsUrl: 'https://images.example/docs' }],
        models: [{ id: 'configured-image-model', label: 'Configured image model', hint: 'Custom', providerId: 'custom-image', surface: 'image', capabilities: ['t2i'] }],
      }),
      create: () => ({ protocolVersion: PROTOCOL_VERSION, task, created: true }),
      wait: () => canceledTask.promise,
      cancelTasksAndWait: async (taskIds: string[]) => cancelTasks(taskIds),
    } as unknown as MediaService;
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(discoverSSE('media'))
      .mockResolvedValueOnce(sse([{ choices: [{ delta: { tool_calls: [{
        index: 0, id: 'call-media-active', type: 'function', function: { name: 'media_generate', arguments: JSON.stringify({
          surface: 'image', providerId: 'custom-image', model: 'configured-image-model', prompt: 'Generate a product image', assetName: 'Product image',
        }) },
      }] }, finish_reason: 'tool_calls' }] }]));
    const fixture = mediaFixture(mediaService, event => events.push(event));
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), ...fixture.options, fetch });
    const events: AgentRunEventPayload[] = [];
    const handle = await runtime.start(createInput(), {
      emit: async event => { events.push(event); }, end: async () => {}, fail: async code => { throw new Error(code); },
    }, await fixture.context());

    await waitFor(() => events.some(event => event.type === 'media_task'));
    await runtime.cancel(handle, 'canceled');

    expect(cancelTasks).toHaveBeenCalledOnce();
  });

  it('uses the complete daemon transcript for each run', async () => {
    const requests: Record<string, unknown>[] = [];
    const fetch: typeof globalThis.fetch = async (_input, init) => {
      requests.push(JSON.parse(init?.body as string) as Record<string, unknown>);

      return sse([
        { choices: [{ delta: { content: requests.length === 1 ? 'The first answer.' : 'The follow-up answer.' }, finish_reason: 'stop' }] },
      ]);
    };
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), fetch });
    const completed: string[] = [];
    const sink: AgentRuntimeEventSink = {
      emit: async () => {},
      end: async reason => {
        completed.push(reason);
      },
      fail: async code => {
        throw new Error(code);
      },
    };

    const context = await createTestLaunchContext();

    await runtime.start({ ...createInput(), message: 'What is a design token?' }, sink, context);
    await waitFor(() => completed.length === 1);
    await runtime.start({
      ...createInput(),
      runId: 'run-2',
      message: 'Can you expand on that?',
      transcript: [
        { role: 'user', content: 'What is a design token?' },
        { role: 'assistant', content: 'The first answer.' },
        { role: 'user', content: 'Can you expand on that?' },
      ],
    }, sink, context);
    await waitFor(() => completed.length === 2);

    const secondMessages = requests[1].messages as OpenAIMessageForTest[];

    expect(secondMessages).toEqual(expect.arrayContaining([
      expect.objectContaining({ role: 'user', content: 'What is a design token?' }),
      expect.objectContaining({ role: 'assistant', content: 'The first answer.' }),
      expect.objectContaining({ role: 'user', content: expect.stringContaining('User request:\nCan you expand on that?') }),
    ]));
    expect(secondMessages.filter(message => message.role === 'system')).toHaveLength(1);
  });

  it('retries transient provider fetch failures before streaming a response', async () => {
    let attempts = 0;
    const fetch: typeof globalThis.fetch = async () => {
      attempts += 1;
      if (attempts < 3) {
        throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
      }

      return sse([{ choices: [{ delta: { content: 'Recovered after a temporary network failure.' }, finish_reason: 'stop' }] }]);
    };
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), fetch });
    const text: string[] = [];
    const failures: string[] = [];
    let resolveEnd!: () => void;
    const ended = new Promise<void>(resolve => { resolveEnd = resolve; });
    const sink: AgentRuntimeEventSink = {
      emit: async event => {
        if (event.type === 'text_delta') {
          text.push(event.delta);
        }
      },
      end: async () => { resolveEnd(); },
      fail: async code => { failures.push(code); },
    };

    await runtime.start(createInput(), sink, await createTestLaunchContext());
    await ended;

    expect(attempts).toBe(3);
    expect(text).toEqual(['Recovered after a temporary network failure.']);
    expect(failures).toEqual([]);
  });

  it('bounds provider fetch retries and redacts raw transport error messages', async () => {
    let attempts = 0;
    const fetch: typeof globalThis.fetch = async () => {
      attempts += 1;
      throw new TypeError('fetch failed with sk-test-key');
    };
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), fetch });
    let resolveFailure!: (failure: { code: string; message: string; retryable?: boolean }) => void;
    const failed = new Promise<{ code: string; message: string; retryable?: boolean }>(resolve => { resolveFailure = resolve; });
    const sink: AgentRuntimeEventSink = {
      emit: async () => {},
      end: async () => {},
      fail: async (code, message, retryable) => { resolveFailure({ code, message, retryable }); },
    };

    await runtime.start(createInput(), sink, await createTestLaunchContext());
    const failure = await failed;

    expect(attempts).toBe(3);
    expect(failure).toMatchObject({ code: 'OPENAI_REQUEST_FAILED', retryable: true });
    expect(failure.message).toContain('network request failed');
    expect(failure.message).not.toContain('sk-test-key');
  });

  it('surfaces the upstream provider error body when the provider returns a non-ok HTTP response', async () => {
    const fetch: typeof globalThis.fetch = async () => new Response(JSON.stringify({
      error: { code: '403', message: 'Model does not exist or you have no permission', type: 'invalid_model', isValid: true },
      traceId: 'trace-1',
    }), { status: 403, statusText: 'Forbidden', headers: { 'content-type': 'application/json' } });
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), fetch });
    const failures: { code: string; message: string; retryable?: boolean }[] = [];
    const endings: string[] = [];
    const sink: AgentRuntimeEventSink = {
      emit: async () => {},
      end: async reason => {
        endings.push(reason);
      },
      fail: async (code, message, retryable) => {
        failures.push({ code, message, retryable });
      },
    };

    await runtime.start(createInput(), sink, await createTestLaunchContext());
    await waitFor(() => failures.length === 1);

    expect(failures[0].code).toBe('OPENAI_REQUEST_FAILED');
    expect(failures[0].message).toContain('403');
    expect(failures[0].message).toContain('Model does not exist or you have no permission');
    expect(failures[0].message).toContain('Forbidden');
    expect(failures[0].retryable).toBe(true);
    expect(endings).toHaveLength(0);
  });

  it('classifies rate limits without exposing provider organization details', async () => {
    const fetch: typeof globalThis.fetch = async () => new Response(JSON.stringify({
      error: { message: 'Your account reached organization max RPM: 3, please try again after 1 seconds' },
    }), { status: 429, statusText: 'Too Many Requests', headers: { 'content-type': 'application/json' } });
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), fetch });
    const failures: { code: string; message: string; retryable?: boolean }[] = [];
    const sink: AgentRuntimeEventSink = {
      emit: async () => {},
      end: async () => {},
      fail: async (code, message, retryable) => { failures.push({ code, message, retryable }); },
    };

    await runtime.start(createInput(), sink, await createTestLaunchContext());
    await waitFor(() => failures.length === 1);

    expect(failures[0]).toEqual({
      code: 'OPENAI_RATE_LIMITED',
      message: 'The model provider is temporarily rate limiting requests. Please wait before retrying.',
      retryable: true,
    });
    expect(failures[0].message).not.toContain('organization');
  });

  it('encodes image attachments as multimodal image_url content and redacts them from the model_request event', async () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00]);
    const mediaService = {
      configuration: () => ({ protocolVersion: PROTOCOL_VERSION, providers: [] }),
      models: () => ({ protocolVersion: PROTOCOL_VERSION, providers: [], models: [] }),
      readProjectImage: async () => ({ bytes: pngBytes, mimeType: 'image/png' }),
    } as unknown as MediaService;
    const requests: Record<string, unknown>[] = [];
    const fetch: typeof globalThis.fetch = async (_input, init) => {
      requests.push(JSON.parse(init?.body as string) as Record<string, unknown>);

      return sse([
        { choices: [{ delta: { content: 'It is a tiny PNG.' }, finish_reason: 'stop' }] },
        { choices: [], usage: { prompt_tokens: 10, completion_tokens: 4 } },
      ]);
    };
    const runtime = createOpenAIRuntime({ providerProfileStore: await createProfileStore(), mediaService, fetch });
    const events: AgentRunEventPayload[] = [];
    const endings: string[] = [];
    const sink: AgentRuntimeEventSink = {
      emit: async event => {
        events.push(event);
      },
      end: async reason => {
        endings.push(reason);
      },
      fail: async code => {
        throw new Error(code);
      },
    };

    await runtime.start({
      ...createInput(),
      message: 'What is in this image?',
      attachments: [{ path: 'artis-resource:fb38ef3df0d98cfe5590d95960353f4f2d629c89055b5a55c2c0e8c4a18376c0.png', fileName: 'test.png', mimeType: 'image/png', size: 1234 }],
    }, sink, await createTestLaunchContext());
    await waitFor(() => endings.length === 1);

    const messages = requests[0].messages as OpenAIMessageForTest[];
    const userMessage = messages.find(message => message.role === 'user');

    if (!Array.isArray(userMessage?.content)) {
      throw new Error('Expected a multimodal user message.');
    }
    const serializedRequest = JSON.stringify(userMessage?.content);

    expect(serializedRequest).toContain('"type":"image_url"');
    expect(serializedRequest).toContain('data:image/png;base64,');

    const modelRequest = events.find(event => event.type === 'model_request');

    if (modelRequest?.type !== 'model_request') {
      throw new Error('Expected a model_request event.');
    }
    const serializedEvent = JSON.stringify(modelRequest.request.messages);

    expect(serializedEvent).toContain('[image: image/png');
    expect(serializedEvent).not.toContain('data:image/png;base64,');
  });

  it.each([false, true])('waits for a matching Canvas render and reports actual image delivery (captureFailed=%s)', async captureFailed => {
    const image = Buffer.from('preview-image-bytes');
    const readProjectImage = vi.fn(async () => ({ bytes: image, mimeType: 'image/png' }));
    const mediaService = {
      configuration: () => ({ protocolVersion: PROTOCOL_VERSION, providers: [] }),
      models: () => ({ protocolVersion: PROTOCOL_VERSION, providers: [], models: [] }),
      readProjectImage,
    } as unknown as MediaService;
    const responses = [
      discoverSSE('canvas'),
      sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'render-call-1', type: 'function', function: { name: 'canvas_render', arguments: '{"itemIds":["title"],"time":1}' } }] }, finish_reason: 'tool_calls' }] }]),
      sse([{ choices: [{ delta: { content: 'The title is visible.' }, finish_reason: 'stop' }] }]),
    ];
    const requests: Record<string, unknown>[] = [];
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(), mediaService,
      fetch: async (_input, init) => {
        requests.push(JSON.parse(init?.body as string) as Record<string, unknown>);

        return responses.shift()!;
      },
    });
    const events: AgentRunEventPayload[] = [];
    const endings: string[] = [];

    const handle = await runtime.start(createInput(), {
      emit: async event => {
        events.push(event);
      },
      end: async reason => {
        endings.push(reason);
      },
      fail: async code => {
        throw new Error(code);
      },
    }, await createTestLaunchContext());

    await waitFor(() => events.some(event => event.type === 'canvas_render_request'));
    const renderEvent = events.find(event => event.type === 'canvas_render_request');

    if (renderEvent?.type !== 'canvas_render_request') {
      throw new Error('Expected a Canvas render request.');
    }
    expect(renderEvent.request).toMatchObject({ canvasRevision: 2, snapshotId: 'snapshot-2', itemIds: ['title'], time: 1 });
    expect(renderEvent.request.background).not.toBe(true);
    expect(requests).toHaveLength(2);
    expect(endings).toHaveLength(0);
    const result = { requestId: renderEvent.request.requestId, canvasRevision: 2, snapshotId: 'snapshot-2', ...(captureFailed ? { errorCode: 'CANVAS_STALE' } : { assetPath: `artis-preview:${'a'.repeat(64)}` }) };

    await handle.receiveCanvasRenderResult!({ ...result, snapshotId: 'wrong-snapshot' });
    expect(requests).toHaveLength(2);
    await handle.receiveCanvasRenderResult!(result);
    await waitFor(() => endings.length === 1);
    expect(requests).toHaveLength(3);
    expect(requests[1].tools).toEqual(expect.arrayContaining([expect.objectContaining({ function: expect.objectContaining({ name: 'canvas_render' }) })]));
    const messages = requests[2].messages as OpenAIMessageForTest[];

    expect(messages).toEqual(expect.arrayContaining([expect.objectContaining({ role: 'tool', content: expect.stringContaining(`"visualInputAttached":${!captureFailed}`) })]));
    if (captureFailed) {
      expect(readProjectImage).not.toHaveBeenCalled();
      expect(JSON.stringify(messages)).not.toContain('data:image/png;base64,');
    } else {
      expect(readProjectImage).toHaveBeenCalledOnce();
      expect(JSON.stringify(messages)).toContain(`data:image/png;base64,${image.toString('base64')}`);
      expect(JSON.stringify(events.filter(event => event.type === 'model_request'))).not.toContain(image.toString('base64'));
    }
    expect(events.filter(event => event.type === 'model_request')).toHaveLength(3);
  });

  it('waits for a Canvas export and returns the downloadable asset path to the provider', async () => {
    const responses = [
      discoverSSE('canvas'),
      sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'export-call-1', type: 'function', function: { name: 'canvas_export', arguments: '{"format":"psd","itemIds":["group-1"]}' } }] }, finish_reason: 'tool_calls' }] }]),
      sse([{ choices: [{ delta: { content: 'The PSD is ready to download.' }, finish_reason: 'stop' }] }]),
    ];
    const requests: Record<string, unknown>[] = [];
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      fetch: async (_input, init) => {
        requests.push(JSON.parse(init?.body as string) as Record<string, unknown>);

        return responses.shift()!;
      },
    });
    const events: AgentRunEventPayload[] = [];
    const endings: string[] = [];
    const handle = await runtime.start(createInput(), {
      emit: async event => {
        events.push(event);
      },
      end: async reason => {
        endings.push(reason);
      },
      fail: async code => {
        throw new Error(code);
      },
    }, await createTestLaunchContext());

    await waitFor(() => events.some(event => event.type === 'canvas_export_request'));
    const exportEvent = events.find(event => event.type === 'canvas_export_request');

    if (exportEvent?.type !== 'canvas_export_request') {
      throw new Error('Expected a Canvas export request.');
    }
    expect(exportEvent.request).toMatchObject({ format: 'psd', itemIds: ['group-1'], canvasRevision: 2, snapshotId: 'snapshot-2' });
    expect(requests).toHaveLength(2);
    await handle.receiveCanvasExportResult?.({
      requestId: exportEvent.request.requestId, canvasRevision: 2, snapshotId: 'snapshot-2',
      asset: { path: 'artis-resource:743b84c904c7468aa05f77becb92bc107879f7907356a9e8947fce928bd0d5d3.psd', fileName: 'Layers.psd', mimeType: 'application/vnd.adobe.photoshop', size: 32 },
    });
    await waitFor(() => endings.length === 1);
    expect(JSON.stringify(requests[2].messages)).toContain('artis-resource:743b84c904c7468aa05f77becb92bc107879f7907356a9e8947fce928bd0d5d3.psd');
    expect(events).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'text_delta', delta: 'The PSD is ready to download.' })]));
  });

  it('discovers UI workflow tools and dispatches them through the run-scoped daemon route', async () => {
    const uiArguments = { request: { output: 'html', device: 'desktop' }, message: 'Create a dashboard.' };
    const responses = [
      discoverSSE('ui'),
      sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'ui-call-1', type: 'function', function: { name: 'ui_workflow_start', arguments: JSON.stringify(uiArguments) } }] }, finish_reason: 'tool_calls' }] }]),
      sse([{ choices: [{ delta: { content: 'The dashboard prototype is ready.' }, finish_reason: 'stop' }] }]),
    ];
    const requests: Record<string, unknown>[] = [];
    const uiCalls: { name: string; input: unknown }[] = [];
    const context = {
      ...await createTestLaunchContext(),
      toolEnvironment: {
        ARTIS_DAEMON_URL: 'http://127.0.0.1:4321',
        ARTIS_TOOL_TOKEN: 'run-scoped-test-token',
      },
    };
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      hostTools: () => createTestHostTools(context.builtInSkills, {
        ui: async (name, input) => {
          uiCalls.push({ name, input });

          return { workflow: { workflowId: 'workflow-1' }, action: { type: 'resolve_request' } };
        },
      }),
      fetch: async (_input, init) => {
        requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);

        return responses.shift()!;
      },
    });
    const events: AgentRunEventPayload[] = [];
    const endings: string[] = [];

    await runtime.start(createInput(), {
      emit: async event => {
        events.push(event);
      },
      end: async reason => {
        endings.push(reason);
      },
      fail: async code => {
        throw new Error(code);
      },
    }, context);
    await waitFor(() => endings.length === 1);

    expect(requests[1].tools).toEqual(expect.arrayContaining([
      expect.objectContaining({ function: expect.objectContaining({ name: 'ui_workflow_start' }) }),
      expect.objectContaining({ function: expect.objectContaining({ name: 'ui_workflow_agent_response' }) }),
    ]));
    expect(uiCalls).toEqual([{
      name: 'ui_workflow_start',
      input: uiArguments,
    }]);
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'tool_use', name: 'ui_workflow_start' }),
      expect.objectContaining({ type: 'tool_result', content: expect.objectContaining({ workflow: { workflowId: 'workflow-1' } }) }),
    ]));
    expect(JSON.stringify(requests[0])).not.toContain('run-scoped-test-token');
    expect(endings).toEqual(['completed']);
  });

  it('forwards plugin arguments unchanged so the plugin can resolve missing fields', async () => {
    const startArguments = { request: { output: 'html', device: 'desktop' }, message: 'Create a dashboard.' };
    const actionArguments = {
      actionId: 'action-1', stateVersion: 0, response: { decision: 'ready', summary: 'A dashboard.' },
    };
    const responses = [
      discoverSSE('ui'),
      sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'ui-call-1', type: 'function', function: { name: 'ui_workflow_start', arguments: JSON.stringify(startArguments) } }] }, finish_reason: 'tool_calls' }] }]),
      sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'ui-call-2', type: 'function', function: { name: 'ui_workflow_agent_response', arguments: JSON.stringify(actionArguments) } }] }, finish_reason: 'tool_calls' }] }]),
      sse([{ choices: [{ delta: { content: 'The dashboard prototype is ready.' }, finish_reason: 'stop' }] }]),
    ];
    const uiCalls: { name: string; input: Record<string, unknown> }[] = [];
    const context = {
      ...await createTestLaunchContext(),
      toolEnvironment: { ARTIS_DAEMON_URL: 'http://127.0.0.1:4321', ARTIS_TOOL_TOKEN: 'run-scoped-test-token' },
    };
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      hostTools: () => createTestHostTools(context.builtInSkills, {
        ui: async (name, input) => {
          uiCalls.push({ name, input: input as Record<string, unknown> });

          return { workflow: { workflowId: 'workflow-1' }, action: { type: 'resolve_request' } };
        },
      }),
      fetch: async () => responses.shift()!,
    });
    const events: AgentRunEventPayload[] = [];
    const endings: string[] = [];

    await runtime.start(createInput(), {
      emit: async event => {
        events.push(event);
      },
      end: async reason => {
        endings.push(reason);
      },
      fail: async code => {
        throw new Error(code);
      },
    }, context);
    await waitFor(() => endings.length === 1);

    expect(uiCalls).toEqual([
      { name: 'ui_workflow_start', input: startArguments },
      { name: 'ui_workflow_agent_response', input: actionArguments },
    ]);
    expect(events).toContainEqual(expect.objectContaining({ type: 'tool_use', name: 'ui_workflow_agent_response', input: actionArguments }));
    expect(endings).toEqual(['completed']);
  });

  it('instructs an explicit UI run to continue its bound workflow instead of starting another', async () => {
    let requestBody: Record<string, unknown> | undefined;
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      fetch: async (_input, init) => {
        requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;

        return sse([{ choices: [{ delta: { content: 'Continuing the current design.' }, finish_reason: 'stop' }] }]);
      },
    });
    const endings: string[] = [];

    await runtime.start({
      ...createInput(),
      agentId: 'plugin',
      task: { kind: 'plugin', pluginId: 'ui-design', action: 'create', input: { output: 'html', device: 'desktop' } },
      pluginInstructions: 'Continue workflow workflow-bound, do not call ui_workflow_start.',
      pluginContext: {
        workflowId: 'workflow-bound',
        status: 'running',
        stage: 'resolve_request',
        stateVersion: 0,
        draftCursor: -1,
        pendingAction: createUIAgentAction('action-1', 'resolve_request', 0),
      },
    }, {
      emit: async () => {},
      end: async reason => {
        endings.push(reason);
      },
      fail: async code => {
        throw new Error(code);
      },
    }, {
      ...await createTestLaunchContext(),
      toolEnvironment: { ARTIS_DAEMON_URL: 'http://127.0.0.1:4321', ARTIS_TOOL_TOKEN: 'run-token' },
    });
    await waitFor(() => endings.length === 1);

    const messages = requestBody?.messages as { role: string; content: string }[];

    expect(messages.at(-1)?.content).toContain('workflow workflow-bound');
    expect(messages.at(-1)?.content).toContain('do not call ui_workflow_start');
    expect(messages[0].content).not.toContain('- ui-design:');
    expect(messages[0].content).not.toContain('<skill id="media-generation"');
    expect(messages[0].content).not.toContain('- media-generation:');
  });
});

describe('Creative interaction tool transport', () => {
  it('normalizes brief scenario fields and returns structured endpoint errors to the next model round', async () => {
    const brief = { schemaVersion: 1, scenarioId: 'ui-design', scenarioVersion: 1, facts: [
      { key: 'goal', value: '制作一个咖啡品牌介绍页面', source: 'user-explicit', needsConfirmation: false },
    ] };
    const modelResponses = [
      discoverSSE('creative'),
      sse([{ choices: [{ delta: { tool_calls: [{
        index: 0,
        id: 'brief-call-1',
        type: 'function',
        function: { name: 'creative_update_brief', arguments: JSON.stringify({ brief }) },
      }] }, finish_reason: 'tool_calls' }] }]),
      sse([{ choices: [{ delta: { content: 'I will correct the brief using the returned error code.' }, finish_reason: 'stop' }] }]),
    ];
    let modelRequestCount = 0;
    let creativeRequestBody: Record<string, unknown> | undefined;
    let advertisedBriefSchema: Record<string, unknown> | undefined;
    let nextToolResult: Record<string, unknown> | undefined;
    const endings: string[] = [];
    const context = {
      ...await createTestLaunchContext(),
      toolEnvironment: { ARTIS_DAEMON_URL: 'http://127.0.0.1:4000', ARTIS_TOOL_TOKEN: 'run-token' },
    };
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      hostTools: () => createTestHostTools(context.builtInSkills, {
        creative: async (_name, input) => {
          creativeRequestBody = input as Record<string, unknown>;
          throw new HostToolError('CREATIVE_BRIEF_INVALID', 400, 'CreativeBrief invalid at facts[0].value.');
        },
      }),
      fetch: async (_input, init) => {
        const body = JSON.parse(String(init?.body)) as { tools: { function: { name: string; parameters: Record<string, unknown> } }[]; messages: { role: string; content: string }[] };

        modelRequestCount += 1;
        if (modelRequestCount === 2) {
          advertisedBriefSchema = body.tools.find(tool => tool.function.name === 'creative_update_brief')?.function.parameters;
        } else if (modelRequestCount === 3) {
          const toolMessage = body.messages.findLast(message => message.role === 'tool');

          nextToolResult = JSON.parse(toolMessage?.content ?? '{}') as Record<string, unknown>;
        }

        return modelResponses.shift()!;
      },
    });

    await runtime.start(createInput(), {
      emit: async () => {},
      end: async reason => { endings.push(reason); },
      fail: async code => { throw new Error(code); },
    }, context);
    await waitFor(() => endings.length === 1);

    expect(advertisedBriefSchema?.required).toEqual(['brief']);
    expect((advertisedBriefSchema?.properties as Record<string, unknown>)).not.toHaveProperty('scenarioId');
    expect(creativeRequestBody).toMatchObject({ brief, scenarioId: 'ui-design', scenarioVersion: 1 });
    expect(nextToolResult).toMatchObject({ errorCode: 'CREATIVE_BRIEF_INVALID' });
    expect(endings).toEqual(['completed']);
  });

  it('persists one interaction request and stops the current model turn', async () => {
    const modelResponses = [
      discoverSSE('creative'),
      sse([{ choices: [{ delta: { tool_calls: [{
        index: 0,
        id: 'interaction-call-1',
        type: 'function',
        function: {
          name: 'interaction_request',
          arguments: JSON.stringify({
            sessionId: 'creative-1',
            request: {
              kind: 'collect', title: 'Choose the page audience',
              pages: [{ pageId: 'page-1', fields: [{
                fieldId: 'audience', factKey: 'audience', label: 'Who is this for?', required: true,
                type: 'single-select', options: [{ id: 'new', label: 'New customers' }],
              }] }],
            },
          }),
        },
      }] }, finish_reason: 'tool_calls' }] }]),
    ];
    let modelRequestCount = 0;
    let interactionRequestCount = 0;
    let interactionRequestBody: Record<string, unknown> | undefined;
    let modelRequestBody: Record<string, unknown> | undefined;
    const events: AgentRunEventPayload[] = [];
    const endings: string[] = [];
    const context = {
      ...await createTestLaunchContext(),
      toolEnvironment: { ARTIS_DAEMON_URL: 'http://127.0.0.1:4000', ARTIS_TOOL_TOKEN: 'run-token' },
    };
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      hostTools: () => createTestHostTools(context.builtInSkills, {
        creative: async (_name, input) => {
          interactionRequestCount += 1;
          interactionRequestBody = input as Record<string, unknown>;

          return { interaction: { interactionId: 'interaction-1' }, run: { status: 'suspended' } };
        },
      }),
      fetch: async (_input, init) => {
        modelRequestCount += 1;
        modelRequestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;

        return modelResponses.shift()!;
      },
    });

    await runtime.start(createInput(), {
      emit: async event => { events.push(event); },
      end: async reason => { endings.push(reason); },
      fail: async code => { throw new Error(code); },
    }, context);
    await waitFor(() => interactionRequestCount === 1);

    expect(modelRequestCount).toBe(2);
    expect(interactionRequestCount).toBe(1);
    expect(interactionRequestBody?.request).toMatchObject({ kind: 'collect', title: 'Choose the page audience' });
    const requestMessages = modelRequestBody?.messages as { role: string; content: string }[];
    const systemInstruction = requestMessages.find(message => message.role === 'system')?.content ?? '';

    expect(systemInstruction).toContain('- creative-consultation:');
    expect(systemInstruction).toContain('skill_reference');
    expect(systemInstruction).not.toContain('<skill id=');
    for (const skill of context.builtInSkills.skills) {expect(systemInstruction).not.toContain(skill.instructions);}
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'tool_use', name: 'interaction_request' }),
      expect.objectContaining({ type: 'tool_result', content: expect.objectContaining({ run: { status: 'suspended' } }) }),
    ]));
    expect(endings).toEqual([]);
  });

  it('lets the model correct an interaction field after a validation error', async () => {
    const makeModelResponse = (callId: string, field: Record<string, unknown>) => sse([{ choices: [{ delta: { tool_calls: [{
      index: 0,
      id: callId,
      type: 'function',
      function: {
        name: 'interaction_request',
        arguments: JSON.stringify({
          sessionId: 'creative-1',
          request: {
            kind: 'collect', title: 'Choose a design direction',
            pages: [{ pageId: 'page-1', fields: [field] }],
          },
        }),
      },
    }] }, finish_reason: 'tool_calls' }] }]);
    const modelResponses = [
      discoverSSE('creative'),
      makeModelResponse('interaction-call-1', {}),
      makeModelResponse('interaction-call-2', {
        fieldId: 'style', factKey: 'visualDirection', label: 'Style', required: true,
        type: 'single-select', options: [{ id: 'retro', label: 'Retro print' }],
      }),
    ];
    const modelRequestBodies: Record<string, unknown>[] = [];
    let interactionRequestCount = 0;
    const context = {
      ...await createTestLaunchContext(),
      toolEnvironment: { ARTIS_DAEMON_URL: 'http://127.0.0.1:4000', ARTIS_TOOL_TOKEN: 'run-token' },
    };
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      hostTools: () => createTestHostTools(context.builtInSkills, {
        creative: async () => {
          interactionRequestCount += 1;

          if (interactionRequestCount === 1) {
            throw new HostToolError(
              'INTERACTION_INVALID',
              400,
              'InteractionRequestDraft invalid at pages/0/fields/0: Missing required field properties: fieldId, factKey, label, required, type.',
            );
          }

          return { interaction: { interactionId: 'interaction-1' }, run: { status: 'suspended' } };
        },
      }),
      fetch: async (_input, init) => {
        modelRequestBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);

        return modelResponses.shift()!;
      },
    });

    await runtime.start(createInput(), {
      emit: async () => {},
      end: async () => {},
      fail: async code => { throw new Error(code); },
    }, context);
    await waitFor(() => interactionRequestCount === 2);

    expect(modelRequestBodies).toHaveLength(3);
    expect(interactionRequestCount).toBe(2);
    const retryMessages = modelRequestBodies[2].messages as { role: string; content: string }[];

    expect(retryMessages.findLast(message => message.role === 'tool')?.content).toContain('Missing required field properties');
  });

  it('fails immediately instead of retrying an interaction request after HTTP 500', async () => {
    const request = {
      sessionId: 'creative-1',
      request: {
        kind: 'collect', title: 'Choose a design direction',
        pages: [{ pageId: 'page-1', fields: [{
          fieldId: 'style', factKey: 'visualDirection', label: 'Style', required: true, type: 'text',
        }] }],
      },
    };
    const modelResponse = sse([{ choices: [{ delta: { tool_calls: [{
      index: 0,
      id: 'interaction-call-1',
      type: 'function',
      function: { name: 'interaction_request', arguments: JSON.stringify(request) },
    }] }, finish_reason: 'tool_calls' }] }]);
    let modelRequestCount = 0;
    let interactionRequestCount = 0;
    const failures: string[] = [];
    const context = {
      ...await createTestLaunchContext(),
      toolEnvironment: { ARTIS_DAEMON_URL: 'http://127.0.0.1:4000', ARTIS_TOOL_TOKEN: 'run-token' },
    };
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      hostTools: () => createTestHostTools(context.builtInSkills, {
        creative: async () => {
          interactionRequestCount += 1;
          throw new HostToolError('INTERNAL_ERROR', 500, 'The daemon could not process this request.');
        },
      }),
      fetch: async () => {
        modelRequestCount += 1;
        if (modelRequestCount === 1) {
          return discoverSSE('creative');
        }

        return modelResponse;
      },
    });

    await runtime.start(createInput(), {
      emit: async () => {},
      end: async () => {},
      fail: async code => { failures.push(code); },
    }, context);
    await waitFor(() => failures.length === 1);

    expect(modelRequestCount).toBe(2);
    expect(interactionRequestCount).toBe(1);
    expect(failures).toEqual(['INTERACTION_REQUEST_FAILED']);
  });

  it('lets the model create a creative session and retry interaction_request after CREATIVE_SESSION_NOT_FOUND', async () => {
    const makeInteractionSSE = (callId: string, sessionId: string) => sse([{ choices: [{ delta: { tool_calls: [{
      index: 0,
      id: callId,
      type: 'function',
      function: {
        name: 'interaction_request',
        arguments: JSON.stringify({
          sessionId,
          request: {
            kind: 'collect', title: '确定 T 恤图案方向',
            pages: [{ pageId: 'page-1', fields: [{
              fieldId: 'style', factKey: 'visualDirection', label: '视觉风格', required: true,
              type: 'single-select', options: [{ id: 'retro', label: '复古美式插画' }],
            }] }],
          },
        }),
      },
    }] }, finish_reason: 'tool_calls' }] }]);
    const createBriefSSE = sse([{ choices: [{ delta: { tool_calls: [{
      index: 0,
      id: 'brief-call-1',
      type: 'function',
      function: {
        name: 'creative_update_brief',
        arguments: JSON.stringify({
          brief: {
            schemaVersion: 1, scenarioId: 'image', scenarioVersion: 1,
            facts: [{ key: 'goal', value: '设计个 T 恤的图案', source: 'user-explicit', needsConfirmation: false }],
          },
        }),
      },
    }] }, finish_reason: 'tool_calls' }] }]);
    const modelResponses = [
      discoverSSE('creative'),
      makeInteractionSSE('interaction-call-1', 'placeholder'),
      createBriefSSE,
      makeInteractionSSE('interaction-call-2', 'creative-1'),
    ];
    const modelRequestBodies: Record<string, unknown>[] = [];
    const creativeCalls: { name: string; input: unknown }[] = [];
    let interactionSucceeded = false;
    const context = {
      ...await createTestLaunchContext(),
      toolEnvironment: { ARTIS_DAEMON_URL: 'http://127.0.0.1:4000', ARTIS_TOOL_TOKEN: 'run-token' },
    };
    const runtime = createOpenAIRuntime({
      providerProfileStore: await createProfileStore(),
      hostTools: () => createTestHostTools(context.builtInSkills, {
        creative: async (name, input) => {
          creativeCalls.push({ name, input });
          if (name === 'interaction_request' && (input as { sessionId?: string }).sessionId === 'placeholder') {
            throw new HostToolError(
              'CREATIVE_SESSION_NOT_FOUND',
              404,
              'Creative session not found. Call creative_read to get an active sessionId, or call creative_update_brief without sessionId to create a new session before calling interaction_request.',
            );
          }
          if (name === 'creative_update_brief') {
            return { sessionId: 'creative-1', briefVersion: 1, contentHash: 'a'.repeat(64) };
          }
          interactionSucceeded = true;

          return { interaction: { interactionId: 'interaction-1' }, run: { status: 'suspended' } };
        },
      }),
      fetch: async (_input, init) => {
        modelRequestBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);

        return modelResponses.shift()!;
      },
    });

    await runtime.start(createInput(), {
      emit: async () => {},
      end: async () => {},
      fail: async code => { throw new Error(code); },
    }, context);
    await waitFor(() => interactionSucceeded);

    expect(modelRequestBodies).toHaveLength(4);
    expect(creativeCalls.map(call => call.name)).toEqual([
      'interaction_request',
      'creative_update_brief',
      'interaction_request',
    ]);
    const recoveryMessages = modelRequestBodies[2].messages as { role: string; content: string }[];

    expect(recoveryMessages.findLast(message => message.role === 'tool')?.content).toContain('CREATIVE_SESSION_NOT_FOUND');
  });
});

type OpenAIMessageForTest = {
  content?: unknown;
  role?: unknown;
}
