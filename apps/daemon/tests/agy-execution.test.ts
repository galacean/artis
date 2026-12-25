import { EventEmitter, once } from 'node:events';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentRunEventPayload } from '@galacean/artis-app-protocol';
import type { CanvasCommandResult } from '@galacean/artis-agent-sdk/protocol';
import { InMemoryAgentSessionStore } from '@galacean/artis-app-server/storage/agent-session-store';
import { ToolTokenStore } from '@galacean/artis-app-server/security/tool-token-store';
import { HostToolRegistry } from '@galacean/artis-app-server/runtimes/host-tool-registry';
import type { AgentRuntimeHandle, AgentRuntimeStartInput } from '@galacean/artis-app-server/runtimes/types';
import { createAgyRuntime } from '../src/runtimes/agy/index.js';
import { createTestLaunchContext } from './built-in-skills-fixture.js';
import { writeAgyFixture } from './agy-fixture.js';

const input: AgentRuntimeStartInput = {
  runId: 'run-agy', projectId: 'project-agy', conversationId: 'conversation-agy', agentId: 'agent', task: { kind: 'agent' },
  message: 'Make the title blue.', locale: 'zh-CN', canvasVersion: 1, canvasContentHash: 'a'.repeat(64),
  commandCapabilities: ['item.updateProperty'], transcript: [{ role: 'user', content: 'Earlier conversation context' }],
  initialCanvasSnapshot: {
    protocolVersion: 1, canvasRevision: 2, snapshotId: 'snapshot', capturedAt: '2026-12-10T00:00:00Z',
    document: { elements: [{ id: 'title', type: 'text', visible: true, locked: false, properties: { text: 'Hello' } }] },
    selection: { selectedIds: ['title'] }, viewport: { x: 0, y: 0, zoom: 1 },
    capabilities: { commands: ['item.updateProperty'], readOnly: false, maxCommands: 1 },
  },
};
const draft = { intent: 'Blue title', risk: 'low', requiresConfirmation: false, commands: [{ commandId: 'item.updateProperty', args: { itemId: 'title', property: { color: '#123456' } } }] };

describe('agy execution over host MCP', () => {
  const directories: string[] = [];
  const handles: { runtime: ReturnType<typeof createAgyRuntime>; handle: AgentRuntimeHandle }[] = [];

  afterEach(async () => {
    await Promise.all(handles.splice(0).map(({ runtime, handle }) => runtime.cancel(handle)));
    await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true })));
  });

  async function launch (onPrompt: string, overrides: Partial<Parameters<typeof createAgyRuntime>[0]> = {}, request = input) {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-agy-execution-'));

    directories.push(directory);
    const { recordPath, executablePath } = await writeAgyFixture(directory, onPrompt);
    const events: AgentRunEventPayload[] = [];
    const signals = new EventEmitter();
    const firstText = Promise.withResolvers<void>();
    const terminal = Promise.withResolvers<{ reason?: string; code?: string; message?: string; retryable?: boolean }>();
    const tokens = new ToolTokenStore();
    const { token } = tokens.mint(request.runId, request.projectId);
    const registry = new HostToolRegistry();

    registry.register({
      name: 'canvas_snapshot', domain: 'canvas', requiredScopes: ['canvas:inspect'], sideEffectLevel: 'read',
      inputSchema: { type: 'object' }, description: 'Read snapshot', isAvailable: () => true, execute: async () => ({}),
    });
    const runtime = createAgyRuntime({
      executablePath, environment: { ...process.env, ARTIS_FAKE_RECORD: recordPath, ARTIS_TOOL_TOKEN: 'ambient-host-token' },
      detect: async () => ({ runtimeId: 'agy', available: true }), hostTools: () => registry, toolTokens: tokens, ...overrides,
    });
    const context = await createTestLaunchContext(directory);
    const assertActive = vi.fn(async () => {});
    const handle = await runtime.start(request, {
      emit: async event => {
        events.push(event);
        if (event.type === 'canvas_command_proposal') { signals.emit('proposal', event); }
        if (event.type === 'text_delta') { firstText.resolve(); }
      }, end: async reason => { terminal.resolve({ reason }); },
      fail: async (code, message, retryable) => { terminal.resolve({ code, message, retryable }); },
    }, { ...context, toolEnvironment: { ARTIS_TOOL_TOKEN: token, ARTIS_DAEMON_URL: 'http://host.test' }, assertRunCanPerformSideEffects: assertActive });

    handles.push({ runtime, handle });

    return {
      runtime, handle, events, terminal: terminal.promise, firstText: firstText.promise, assertActive, directory, tokens, token,
      nextProposal: () => once(signals, 'proposal').then(([event]) => event as Extract<AgentRunEventPayload, { type: 'canvas_command_proposal' }>),
      records: async () => (await readFile(recordPath, 'utf8')).trim().split('\n').map(line => JSON.parse(line) as {
        message: { method: string; params: { prompt?: { text?: string }[]; modelId?: string; value?: string; mcpServers?: { type: string; url: string; headers: { name: string; value: string }[] }[] } };
        pid: number; cwd: string; toolToken?: string;
      }),
    };
  }

  it('mounts authenticated HTTP MCP and streams plain text with the selected model', async () => {
    const run = await launch("update({sessionUpdate:'agent_thought_chunk',content:{type:'text',text:'Checking'}});respond('Hello '); respond('world'); reply(message,{stopReason:'end_turn'});", {}, { ...input, runtimeModel: { model: 'gemini-test', reasoning: 'high' }, hiddenInstruction: 'Keep this one-shot instruction.' });

    await expect(run.terminal).resolves.toEqual({ reason: 'completed' });
    expect(run.events.filter(event => event.type === 'text_delta').map(event => event.delta)).toEqual(['Hello ', 'world']);
    const records = await run.records();
    const root = await realpath(run.directory);

    expect(records.every(record => record.cwd === root && record.toolToken === undefined)).toBe(true);
    expect(records.find(record => record.message.method === 'session/new')!.message.params.mcpServers).toEqual([
      { type: 'http', name: 'artis', url: 'http://host.test/v1/mcp', headers: [{ name: 'Authorization', value: 'Bearer ' + run.token }] },
    ]);
    expect(records.find(record => record.message.method === 'session/set_model')?.message.params.modelId).toBe('gemini-test');
    const prompt = records.find(record => record.message.method === 'session/prompt')!.message.params.prompt![0].text!;

    expect(prompt).toContain('Earlier conversation context');
    expect(prompt).toContain('host-provided structured tools');
    expect(prompt).toContain('Keep this one-shot instruction.');
    expect(prompt).not.toContain(run.token);
    expect(prompt).not.toContain('.mjs');
    expect(prompt).not.toContain('REPL');
    expect(prompt).not.toContain('JSON-encoded');
  });

  it.each(['resume', 'load', 'missing', ''])('resumes only after ACP confirms support and rebinds MCP (%s)', async mode => {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-agy-resume-'));

    directories.push(directory);
    const { executablePath, recordPath } = await writeAgyFixture(directory, "respond('New answer'); reply(message,{stopReason:'end_turn'});");
    const runtime = createAgyRuntime({
      executablePath, environment: { ...process.env, ARTIS_FAKE_RECORD: recordPath, ARTIS_FAKE_RESUME: mode },
      detect: async () => ({ runtimeId: 'agy', available: true }), sessionStore: new InMemoryAgentSessionStore(),
    });
    const context = await createTestLaunchContext(directory);

    for (const i of [1, 2]) {
      const done = Promise.withResolvers<string>();
      const text: string[] = [];
      const handle = await runtime.start({
        ...input, message: 'Next', runId: 'run-' + i,
        initialCanvasSnapshot: { ...input.initialCanvasSnapshot, canvas: { readOnly: false, playing: true, currentTime: i } },
      }, {
        emit: async event => { if (event.type === 'text_delta') { text.push(event.delta); } },
        end: async reason => done.resolve(reason), fail: async (code, message) => done.reject(new Error(code + message)),
      }, {
        ...context, assistantMessageId: 'a' + i, previousAssistantMessageId: 'a' + (i - 1),
        toolEnvironment: { ARTIS_TOOL_TOKEN: 'token-' + i, ARTIS_DAEMON_URL: 'http://host.test' },
      });

      handles.push({ runtime, handle });
      expect(await done.promise).toBe('completed');
      expect(text).toEqual(['New answer']);
    }
    const requests = (await readFile(recordPath, 'utf8')).trim().split('\n').map(line => JSON.parse(line).message);
    const second = requests.at(-1).params.prompt[0].text;
    const resumed = requests.find(request => request.method === (mode === 'load' ? 'session/load' : 'session/resume'));

    expect(second).not.toContain('currentTime');
    if (mode) {
      expect(resumed.params.sessionId).toBe('session-agy');
      expect(resumed.params.mcpServers[0].headers[0].value).toBe('Bearer token-2');
    }
    if (mode === 'resume' || mode === 'load') {
      expect(second).toBe('User request:\nNext');
    } else {
      expect(second).toContain('Earlier conversation context');
      expect(second).toContain('You are Artis Agent');
    }
  });

  it('returns authoritative Canvas receipts with deduplicated context in one ACP prompt', async () => {
    const run = await launch("respond('Working');", { requestTimeoutMs: 100 }, { ...input, hiddenInstruction: 'Generate paid media once.' });

    await run.firstText;
    const next = run.nextProposal();
    const pending = run.handle.requestCanvasProposal!(draft);
    const event = await next;
    const result: CanvasCommandResult = {
      proposalId: event.proposal.proposalId, status: 'applied', previousCanvasRevision: 2, canvasRevision: 3,
      commands: [], affectedElementIds: ['title'], snapshot: { ...input.initialCanvasSnapshot, canvasRevision: 3 },
    };

    await run.handle.receiveCanvasContext!({ protocolVersion: 1, runId: input.runId, conversationId: input.conversationId, kind: 'snapshot', canvasRevision: 3, snapshot: result.snapshot });
    await run.handle.receiveCommandResult!(result);
    expect(await pending).toMatchObject({
      receipt: { status: 'applied' },
      canvasContextUpdate: expect.stringContaining('"canvasRevision":3'),
    });
    expect((await pending as { canvasContextUpdate: string }).canvasContextUpdate).not.toMatch(/Conversation language|capabilities/);
    const nextAgain = run.nextProposal();
    const pendingAgain = run.handle.requestCanvasProposal!(draft);
    const second = await nextAgain;

    expect(second.proposal.baseCanvasRevision).toBe(3);
    await run.handle.receiveCommandResult!({ ...result, proposalId: second.proposal.proposalId, previousCanvasRevision: 3 });
    const reply = await pendingAgain;

    expect(reply).toMatchObject({ receipt: { status: 'applied' } });
    expect(reply).not.toHaveProperty('canvasContextUpdate');
    expect((await run.records()).filter(record => record.message.method === 'session/prompt')).toHaveLength(1);
  });

  it.each([
    ['mcp__artis__canvas_snapshot', 'once'],
    ['run_command', 'reject'],
    ['read_file', 'reject'],
    ['mcp__other__canvas_snapshot', 'reject'],
    ['mcp__artis__unknown', 'reject'],
  ])('limits permission %s to authorized host MCP tools', async (name, expected) => {
    const run = await launch("const answer = await ask('session/request_permission',{sessionId:'session-agy',toolCall:{toolCallId:'tool',name:" + JSON.stringify(name) + "},options:[{kind:'allow_always',optionId:'forever'},{kind:'allow_once',optionId:'once'},{kind:'reject_once',optionId:'reject'}]}); respond(answer.outcome.optionId);reply(message,{stopReason:'end_turn'});");

    await expect(run.terminal).resolves.toEqual({ reason: 'completed' });
    expect(run.events).toContainEqual({ type: 'text_delta', delta: expected });
    expect(run.assertActive).toHaveBeenCalledTimes(expected === 'once' ? 1 : 0);
  });

  it.each(['suspended', 'failed', 'canceled'] as const)('closes on %s without misreporting a terminal result', async reason => {
    const run = await launch("respond('Working');");
    let ended = false;

    void run.terminal.then(() => { ended = true; });
    await run.firstText;
    const pid = (await run.records())[0].pid;

    await run.runtime.cancel(run.handle, reason);
    expect(() => process.kill(pid, 0)).toThrow();
    expect(ended).toBe(false);
  });

  it('rejects a pending Canvas receipt cleanly when suspended', async () => {
    const run = await launch("respond('Working');");

    await run.firstText;
    const next = run.nextProposal();
    const pending = run.handle.requestCanvasProposal!(draft);
    const rejected = expect(pending).rejects.toMatchObject({ code: 'AGY_CANCELLED' });

    await next;
    await run.runtime.cancel(run.handle, 'suspended');
    await rejected;
  });

  it('checks current grant scopes before allowing MCP permissions', async () => {
    const run = await launch("respond('Ready');const answer=await ask('session/request_permission',{sessionId:'session-agy',toolCall:{name:'mcp__artis__canvas_snapshot'},options:[{kind:'allow_once',optionId:'once'},{kind:'reject_once',optionId:'reject'}]});respond(answer.outcome.optionId);reply(message,{stopReason:'end_turn'});");

    await run.firstText;
    run.tokens.restrictRun(input.runId, []);
    await expect(run.terminal).resolves.toEqual({ reason: 'completed' });
    expect(run.events).toContainEqual({ type: 'text_delta', delta: 'reject' });
  });

  it.each([
    ['', 'AGY_TIMEOUT'],
    ["setInterval(() => update({sessionUpdate:'usage_update',used:0,size:1000}),20);", 'AGY_TIMEOUT'],
    ["process.stdout.write('not json\\n');", 'AGY_INVALID_OUTPUT'],
    ["respond('You do not have a valid license of this product. (#3501)'); reply(message,{stopReason:'end_turn'});", 'AGY_ACCOUNT_UNAVAILABLE'],
    ["send({id:message.id,error:{code:-32000,message:'Authentication required: not logged in'}});", 'AGY_AUTH_REQUIRED'],
    ["send({id:message.id,error:{code:-32000,message:'Internal error',data:{status:429}}});", 'AGY_RATE_LIMITED'],
    ["send({id:message.id,error:{code:-32000,message:'RESOURCE_EXHAUSTED: Individual quota reached.'}});", 'AGY_QUOTA_EXHAUSTED'],
    ["process.stderr.write('Previous request: HTTP 401 Unauthorized\\n'); process.exit(1);", 'AGY_EXECUTION_FAILED'],
  ])('classifies transport failure %s', async (script, code) => {
    const run = await launch(script, { requestTimeoutMs: 200 });

    await expect(run.terminal).resolves.toMatchObject({ code });
  });

  it('rejects commands outside the live Canvas capabilities', async () => {
    const run = await launch("respond('Working');");

    await run.firstText;
    await expect(run.handle.requestCanvasProposal!({ ...draft, commands: [{ commandId: 'not.registered', args: {} }] })).rejects.toMatchObject({ code: 'AGY_INVALID_PROPOSAL' });
    expect(run.events.some(event => event.type === 'canvas_command_proposal')).toBe(false);
  });

  it('keeps ordinary license explanations as successful plain text', async () => {
    const run = await launch("respond('The documentation explains error #3501.');reply(message,{stopReason:'end_turn'});");

    await expect(run.terminal).resolves.toEqual({ reason: 'completed' });
  });

  it('honors output budgets', async () => {
    const run = await launch("respond('x'.repeat(20000));", { budget: { maxOutputBytes: 1024 } });

    await expect(run.terminal).resolves.toMatchObject({ code: 'AGY_OUTPUT_LIMIT_EXCEEDED' });
  });
});
