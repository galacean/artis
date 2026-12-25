import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunRecord, RunSSEEvent } from '@galacean/artis-app-protocol';
import type { CanvasCommandResult } from '@galacean/artis-agent-sdk/protocol';
import { startDaemonServer } from '../src/server.js';
import type { DaemonServer } from '../src/server.js';
import { writeAgyFixture } from './agy-fixture.js';

describe('agy through production HTTP MCP and RunService', () => {
  let daemon: DaemonServer | undefined;
  let directory: string | undefined;

  afterEach(async () => {
    await daemon?.close();
    daemon = undefined;
    vi.unstubAllEnvs();
    if (directory) { await rm(directory, { recursive: true, force: true }); }
  });

  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==';

  async function setup (script: string, readOnly = false, attachment?: 'same' | 'other') {
    directory = await mkdtemp(path.join(tmpdir(), 'artis-agy-mcp-'));
    const { executablePath } = await writeAgyFixture(directory, script);

    vi.stubEnv('ARTIS_AGENT_AGY_PATH', executablePath);
    vi.stubEnv('ARTIS_FAKE_PROBES', path.join(directory, 'probes.txt'));
    daemon = await startDaemonServer({ dataDirectory: path.join(directory, 'data'), port: 0, host: '127.0.0.1' });
    const headers = { origin: 'http://localhost:3001', 'content-type': 'application/json' };
    const call = async (route: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') => {
      const response = await fetch(daemon!.url + route, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const result = await response.json();

      if (route === '/v1/runs' && attachment === 'other') {
        expect(response.status).toBe(404);

        return { rejection: result };
      }
      expect(response.ok, JSON.stringify(result)).toBe(true);

      return result;
    };
    const { project } = await call('/v1/projects', { protocolVersion: 1, titleSource: 'user', title: 'MCP integration' });
    const canvas = await call('/v1/projects/' + project.id + '/canvas', {
      protocolVersion: 1, mutationId: 'seed', expectedVersion: 0, expectedHash: null,
      items: [{ id: 'title', type: 'text', property: { text: 'Hello' } }],
    }, 'PUT');
    const { conversation } = await call('/v1/projects/' + project.id + '/conversations', { protocolVersion: 1, titleSource: 'default', title: '' });
    const snapshot = {
      protocolVersion: 1 as const, canvasRevision: 1, snapshotId: 'initial', capturedAt: new Date().toISOString(),
      document: { elements: [{ id: 'title', type: 'text' as const, visible: true, locked: false, properties: { text: 'Hello' } }] },
      selection: { selectedIds: ['title'] }, viewport: { x: 0, y: 0, zoom: 1 },
      capabilities: { commands: ['item.updateProperty'], readOnly, maxCommands: 1 },
    };
    const owner = attachment === 'other'
      ? (await call('/v1/projects', { protocolVersion: 1, titleSource: 'user', title: 'Other project' })).project
      : project;
    const attachments = attachment ? [(await call('/v1/projects/' + owner.id + '/assets', {
      protocolVersion: 1, fileName: 'sample.png', mimeType: 'image/png', dataBase64: png,
    })).asset] : undefined;
    const { run, rejection } = await call('/v1/runs', {
      attachments,
      protocolVersion: 1, projectId: project.id, conversationId: conversation.id, clientRequestId: 'test-run',
      runtimeId: 'agy', agentId: 'agent', task: { kind: 'agent' }, message: 'Create a coffee poster.',
      canvasRevision: 1, canvasVersion: canvas.version, canvasContentHash: canvas.contentHash, canvasSnapshot: snapshot,
    });
    const events = async (): Promise<RunSSEEvent[]> => {
      const response = await fetch(daemon!.url + '/v1/runs/' + run.runId + '/history?all=true', { headers: { ...headers, 'x-artis-conversation-id': conversation.id } });

      return (await response.json()).events;
    };
    const state = async (): Promise<RunRecord> => {
      const response = await fetch(daemon!.url + '/v1/runs/' + run.runId, { headers: { ...headers, 'x-artis-conversation-id': conversation.id } });

      return (await response.json()).run;
    };

    return { call, project, conversation, run, rejection, snapshot, canvas, events, state };
  }

  it('sends the uploaded project bytes to ACP without a project-relative asset file', async () => {
    const app = await setup(`
const [text,image]=message.params.prompt;
assert.match(text.text,/artis-resource:[a-f0-9]{64}/);
assert.equal(image.type,'image');
assert.equal(image.mimeType,'image/png');
assert.equal(image.data,'${png}');
respond('Attached.');reply(message,{stopReason:'end_turn'});`, false, 'same');

    await vi.waitFor(async () => expect((await app.state()).status).toBe('completed'), { timeout: 10_000 });
    expect(JSON.stringify(await app.events())).not.toContain(png);
  });

  it('blocks attachments from other projects before launching the ACP session', async () => {
    const app = await setup("respond('Unexpected');reply(message,{stopReason:'end_turn'});", false, 'other');

    expect(app.run).toBeUndefined();
    expect(app.rejection).toMatchObject({ code: 'ATTACHMENT_NOT_FOUND' });
  });

  it('discovers and invokes Canvas/UI/Skill tools using only the mounted MCP connection', async () => {
    const app = await setup(`
const listed=await host('tools/list');
for(const name of ['canvas_inspect','canvas_command_proposal','ui_workflow_read','creative_read','interaction_request','skill_reference']) assert(listed.tools.some(tool=>tool.name===name),name);
const canvas=await callTool('canvas_snapshot');assert(canvas);
const ui=await callTool('ui_workflow_read',{});assert(ui);
const skill=await callTool('skill_reference',{skillId:'artis-canvas',reference:'SKILL.md'});assert(skill.content.includes('host-provided'));
respond('MCP tools are connected.');reply(message,{stopReason:'end_turn'});`);

    await vi.waitFor(async () => expect((await app.state()).status).toBe('completed'), { timeout: 10_000 });
    const events = await app.events();

    const commands = (await readFile(path.join(directory!, 'probes.txt'), 'utf8')).trim().split('\n');

    expect(commands).toEqual(['--version', 'acp --help', 'acp --sandbox']);
    expect(events.some(event => event.type === 'error')).toBe(false);
    expect(events.some(event => event.type === 'agent' && event.payload.type === 'text_delta' && event.payload.delta === 'MCP tools are connected.')).toBe(true);
    expect(JSON.stringify(events)).not.toContain('Bearer artis_tt_');
  });

  it('waits for the real Canvas commit receipt before the CLI can finish', async () => {
    const app = await setup(`
const result=await callTool('canvas_command_proposal',{intent:'Rename title',risk:'low',requiresConfirmation:false,commands:[{commandId:'item.updateProperty',args:{itemId:'title',property:{text:'Updated'}}}]});
assert.equal(result.receipt.status,'applied');assert(result.canvasContextUpdate);respond('Updated.');reply(message,{stopReason:'end_turn'});`);
    let proposal: Extract<RunSSEEvent, { type: 'agent' }> | undefined;

    await vi.waitFor(async () => {
      proposal = (await app.events()).find(event => event.type === 'agent' && event.payload.type === 'canvas_command_proposal') as typeof proposal;
      expect(proposal).toBeDefined();
    }, { timeout: 10_000 });
    if (proposal?.payload.type !== 'canvas_command_proposal') { throw new Error('Expected Canvas proposal.'); }
    expect((await app.state()).status).toBe('awaiting_command_result');
    const result: CanvasCommandResult = {
      proposalId: proposal.payload.proposal.proposalId, status: 'applied', previousCanvasRevision: 1, canvasRevision: 2,
      commands: [], affectedElementIds: ['title'], snapshot: { ...app.snapshot, canvasRevision: 2 },
    };

    await app.call('/v1/runs/' + app.run.runId + '/command-proposals/' + result.proposalId + '/result', {
      protocolVersion: 1, conversationId: app.conversation.id, result,
      canvasCommit: { protocolVersion: 1, mutationId: 'apply', expectedVersion: app.canvas.version, expectedHash: app.canvas.contentHash, items: [{ id: 'title', type: 'text', property: { text: 'Updated' } }] },
    });
    await vi.waitFor(async () => expect((await app.state()).status).toBe('completed'), { timeout: 10_000 });
    const saved = await app.call('/v1/projects/' + app.project.id + '/canvas');

    expect(saved.items[0].property.text).toBe('Updated');
    expect((await app.events()).some(event => event.type === 'error')).toBe(false);
  });

  it('does not advertise Canvas mutation on a read-only run', async () => {
    const app = await setup("const listed=await host('tools/list');assert(!listed.tools.some(tool=>tool.name==='canvas_command_proposal'));respond('Read only.');reply(message,{stopReason:'end_turn'});", true);

    await vi.waitFor(async () => expect((await app.state()).status).toBe('completed'), { timeout: 10_000 });
    expect((await app.events()).some(event => event.type === 'agent' && event.payload.type === 'canvas_command_proposal')).toBe(false);
  });

  it('suspends for a real interaction without emitting failure or completion', async () => {
    const app = await setup(`
const session=await callTool('creative_update_brief',{scenarioId:'image',scenarioVersion:1,brief:{schemaVersion:1,scenarioId:'image',scenarioVersion:1,facts:[{key:'goal',value:'Coffee poster',source:'user-explicit',needsConfirmation:false}]}});
await callTool('interaction_request',{sessionId:session.sessionId,request:{kind:'collect',title:'Choose an audience',pages:[{pageId:'audience',fields:[{fieldId:'audience',factKey:'audience',label:'Audience',type:'single-select',required:true,options:[{id:'customers',label:'Cafe customers'}]}]}]}});
respond('This must not be emitted after suspension.');reply(message,{stopReason:'end_turn'});`);

    await vi.waitFor(async () => expect((await app.state()).status).toBe('suspended'), { timeout: 10_000 });
    const events = await app.events();

    expect(events.some(event => event.type === 'agent' && event.payload.type === 'interaction_requested')).toBe(true);
    expect(events.filter(event => event.type === 'end')).toMatchObject([{ payload: { reason: 'suspended' } }]);
    expect(events.some(event => event.type === 'error')).toBe(false);
    expect(JSON.stringify(events)).not.toContain('must not be emitted');
  });
});
