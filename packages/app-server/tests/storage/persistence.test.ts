import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import type { RunSSEEvent } from '@galacean/artis-app-protocol';
import { AgentSessionStore } from '../../src/storage/agent-session-store.js';
import { AgentDatabase } from '../../src/storage/database.js';
import { ProjectStore } from '../../src/storage/project-store.js';
import { ConversationStore } from '../../src/storage/conversation-store.js';
import { MessageStore } from '../../src/storage/message-store.js';
import { EventMaterializer } from '../../src/runs/event-materializer.js';
import { RunDirectoryStore } from '../../src/runs/run-store.js';
import { RunService } from '../../src/runs/run-service.js';
import { PROMPT_FORMAT_VERSION } from '../../src/runtimes/agent-prompt.js';
import { RuntimeRegistry } from '../../src/runtimes/registry.js';

describe('durable project storage', () => {
  const directories: string[] = [];
  const databases: AgentDatabase[] = [];

  afterEach(async () => {
    databases.splice(0).forEach(database => database.close());
    await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true })));
  });

  async function setup () {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-storage-'));

    directories.push(directory);
    const database = new AgentDatabase(directory);

    databases.push(database);
    await database.initialize();
    const projects = new ProjectStore(database);
    const project = projects.create({ titleSource: 'user', title: 'Test project' });

    return { directory, database, projects, project };
  }

  it('keeps delivered context hashes with the matching session across restarts and cascades deletion', async () => {
    const { database, project } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const store = new AgentSessionStore(database);
    const record = {
      conversationId: conversation.id, runtimeId: 'codex', providerIdentity: 'test', nativeSessionId: 'thread',
      cwd: '/workspace', lastAssistantMessageId: 'answer', stablePromptHash: 'a'.repeat(64),
      promptFormatVersion: PROMPT_FORMAT_VERSION, contractHash: 'b'.repeat(64),
    };
    const key = [conversation.id, 'codex', 'test'] as const;

    const deliveredContext = { locale: 'c'.repeat(64) };

    store.set({ ...record, deliveredContext });
    database.close();
    await database.initialize();
    expect(store.get(...key)).toMatchObject({ ...record, deliveredContext });
    store.delete(...key);
    expect(database.db.prepare('SELECT * FROM agent_session_contexts').all()).toEqual([]);
  });

  it('enables WAL, foreign keys, private permissions and cascading deletes', async () => {
    const { directory, database, projects, project } = await setup();
    const conversations = new ConversationStore(database);
    const conversation = conversations.create(project.id, { titleSource: 'default', title: '' })!;
    const messages = new MessageStore(database);

    messages.createTurn({ projectId: project.id, conversationId: conversation.id, clientRequestId: 'request-1', message: 'Hello', runId: 'run-1', runtimeId: 'test' });

    expect(database.health()).toMatchObject({ ok: true, journalMode: 'wal', schemaVersion: 1 });
    expect((await stat(path.join(directory, 'app.sqlite'))).mode & 0o777).toBe(0o600);
    expect(projects.list()).toHaveLength(1);
    database.db.prepare('DELETE FROM projects WHERE id = ?').run(project.id);
    expect(database.db.prepare('SELECT COUNT(*) AS count FROM conversations').get()).toEqual({ count: 0 });
    expect(database.db.prepare('SELECT COUNT(*) AS count FROM messages').get()).toEqual({ count: 0 });
  });

  it('fails explicitly when app.sqlite is corrupt', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-storage-corrupt-'));

    directories.push(directory);
    await writeFile(path.join(directory, 'app.sqlite'), 'not a sqlite database');
    const database = new AgentDatabase(directory);

    await expect(database.initialize()).rejects.toThrow();
  });

  it('rejects an incomplete session table even if the schema version matches', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-storage-incomplete-'));

    directories.push(directory);
    const database = new AgentDatabase(directory);

    databases.push(database);
    const original = new Database(database.path);

    original.exec("CREATE TABLE agent_sessions (native_session_id TEXT); INSERT INTO agent_sessions VALUES ('keep'); PRAGMA user_version = 1;");
    original.close();
    await expect(database.initialize()).rejects.toThrow('missing agent_sessions.stable_prompt_hash');

    const verify = new Database(database.path, { readonly: true });

    try {
      expect(verify.prepare('SELECT * FROM agent_sessions').all()).toEqual([{ native_session_id: 'keep' }]);
      expect(verify.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()).toEqual([{ name: 'agent_sessions' }]);
    } finally { verify.close(); }
  });

  it.each([2, 3])('rejects unsupported schema version %s without migrating or changing data', async schemaVersion => {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-storage-version-'));

    directories.push(directory);
    const databasePath = path.join(directory, 'app.sqlite');
    const original = new Database(databasePath);

    original.exec(`CREATE TABLE preserved (value TEXT NOT NULL); INSERT INTO preserved VALUES ('keep'); PRAGMA user_version = ${schemaVersion};`);
    original.close();

    const database = new AgentDatabase(directory);

    databases.push(database);
    await expect(database.initialize()).rejects.toMatchObject({
      code: 'APP_DATABASE_SCHEMA_MISMATCH', databasePath, foundVersion: schemaVersion, expectedVersion: 1,
    });

    const verify = new Database(databasePath, { readonly: true });

    expect(Number(verify.pragma('user_version', { simple: true }))).toBe(schemaVersion);
    expect(verify.prepare('SELECT value FROM preserved').get()).toEqual({ value: 'keep' });
    expect(verify.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'projects'").get()).toBeUndefined();
    verify.close();
  });

  it('pages message summaries without reading events or truncating the model transcript', async () => {
    const { database, project } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    let eventReads = 0;
    const messages = new MessageStore(database, async () => {
      eventReads += 1;

      return [];
    });

    for (let index = 0; index < 6; index += 1) {
      messages.createTurn({ projectId: project.id, conversationId: conversation.id, clientRequestId: `request-${index}`, message: `Question ${index}`, runId: `run-${index}`, runtimeId: 'test' });
    }
    const latest = messages.listPage(project.id, conversation.id, { limit: 5 })!;
    const older = messages.listPage(project.id, conversation.id, { limit: 5, before: latest.nextBeforePosition })!;
    const oldest = messages.listPage(project.id, conversation.id, { limit: 5, before: older.nextBeforePosition })!;

    expect(latest.messages.map(message => message.position)).toEqual([7, 8, 9, 10, 11]);
    expect(older.messages.map(message => message.position)).toEqual([2, 3, 4, 5, 6]);
    expect(oldest.messages.map(message => message.position)).toEqual([0, 1]);
    expect(oldest.nextBeforePosition).toBeUndefined();
    expect(latest.messages.every(message => message.events.length === 0)).toBe(true);
    expect(eventReads).toBe(0);
    expect(messages.transcript(project.id, conversation.id)).toHaveLength(6);
    expect(messages.listPage('another-project', conversation.id)).toBeUndefined();
    expect(() => messages.listPage(project.id, conversation.id, { limit: 101 })).toThrow(RangeError);
    expect(() => messages.listPage(project.id, conversation.id, { before: -1 })).toThrow(RangeError);
  });

  it('advances the suspended message cursor for an answer without changing its end time', async () => {
    const { database, project } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const messages = new MessageStore(database);
    const end: RunSSEEvent = { protocolVersion: 1, eventId: 3, occurredAt: '2026-12-10T01:00:00.000Z', runId: 'source', type: 'end', payload: { reason: 'suspended' } };
    const materializer = new EventMaterializer(messages, async () => [end]);

    messages.createTurn({ projectId: project.id, conversationId: conversation.id, clientRequestId: 'req', message: 'Question', runId: 'source', runtimeId: 'test' });
    await materializer.record(end);
    await materializer.record({
      ...end, eventId: 4, occurredAt: '2026-12-10T01:04:00.000Z', type: 'agent',
      payload: { type: 'interaction_resolved', interactionId: 'i', interactionVersion: 1, state: 'answered' },
    });
    expect(messages.listPage(project.id, conversation.id)?.messages[1]).toMatchObject({
      runStatus: 'suspended', lastRunEventId: 4, endedAt: end.occurredAt,
    });
  });

  it('materializes ordered events into one assistant message and transcript', async () => {
    const { database, project } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const events: RunSSEEvent[] = [
      { protocolVersion: 1, eventId: 1, occurredAt: '2026-09-10T00:00:00.000Z', runId: 'run-1', type: 'start', payload: { conversationId: conversation.id, runtimeId: 'test' } },
      { protocolVersion: 1, eventId: 2, occurredAt: '2026-09-10T00:00:01.000Z', runId: 'run-1', type: 'agent', payload: { type: 'thinking_delta', delta: 'Checking.' } },
      { protocolVersion: 1, eventId: 3, occurredAt: '2026-09-10T00:00:02.000Z', runId: 'run-1', type: 'agent', payload: { type: 'text_delta', delta: 'Answer' } },
      { protocolVersion: 1, eventId: 4, occurredAt: '2026-09-10T00:00:02.500Z', runId: 'run-1', type: 'agent', payload: { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: 'Design', data: { workflowId: 'workflow-1', status: 'completed', stage: 'completed', progress: 1 } } },
      { protocolVersion: 1, eventId: 5, occurredAt: '2026-09-10T00:00:02.750Z', runId: 'run-1', type: 'agent', payload: { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: { workflowId: 'workflow-1', artifact: { id: 'artifact-1', revision: 1, contentHash: 'a'.repeat(64), kind: 'html', renderer: 'html', title: 'Dashboard' }, artifactRef: { id: 'artifact-1', revision: 1, contentHash: 'a'.repeat(64) }, status: 'planned' } } },
      { protocolVersion: 1, eventId: 6, occurredAt: '2026-09-10T00:00:03.000Z', runId: 'run-1', type: 'end', payload: { reason: 'completed' } },
    ];
    const messages = new MessageStore(database, async runId => runId === 'run-1' ? events : []);

    messages.createTurn({ projectId: project.id, conversationId: conversation.id, clientRequestId: 'request-1', message: 'Question', runId: 'run-1', runtimeId: 'test' });
    messages.materializeTerminal('run-1', 'completed', events);

    expect(await messages.list(project.id, conversation.id)).toMatchObject([
      { role: 'user', content: 'Question' },
      { role: 'assistant', content: 'Answer', runStatus: 'completed', lastRunEventId: 6, events: [
        { eventId: 1 },
        { eventId: 2 },
        { eventId: 3 },
        { eventId: 4, payload: { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: 'Design', data: { workflowId: 'workflow-1' } } },
        { eventId: 5, payload: { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: { artifact: { id: 'artifact-1' } } } },
        { eventId: 6 },
      ] },
    ]);
    expect(messages.transcript(project.id, conversation.id)).toEqual([{ role: 'user', content: 'Question' }, { role: 'assistant', content: 'Answer' }]);
  });

  it.each(['running', 'completed-no-end', 'completed-with-end'] as const)('rebuilds the persisted transcript after restarting from %s', async interruption => {
    const { directory, database, project } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const initial = new RunDirectoryStore(directory);

    await initial.initialize();
    await initial.create({
      runId: 'run-recover', projectId: project.id, conversationId: conversation.id, runtimeId: 'test',
      agentId: 'agent', task: { kind: 'agent' }, clientRequestId: 'request-recover',
      requestMessage: 'Question', requestHash: 'hash', snapshotId: 'snapshot-1',
    });
    await initial.appendEvent('run-recover', { type: 'agent', payload: { type: 'text_delta', delta: 'Persisted answer' } });
    await initial.setStatus('run-recover', interruption === 'running' ? 'running' : 'completed');
    if (interruption === 'completed-with-end') {
      await initial.appendEvent('run-recover', { type: 'end', payload: { reason: 'completed' } });
    }
    const restored = new RunDirectoryStore(directory);
    const messages = new MessageStore(database, runId => restored.replayEvents(runId));

    messages.createTurn({ projectId: project.id, conversationId: conversation.id, clientRequestId: 'request-recover', message: 'Question', runId: 'run-recover', runtimeId: 'test' });
    const createService = (): RunService => new RunService(restored, new RuntimeRegistry([]), {
      builtInSkills: { commands: [], skills: [], contentHash: '', snapshotFiles: new Map() },
      messageStore: messages,
    });

    await createService().initialize();
    const assistant = messages.listMessages(project.id, conversation.id)?.[1];
    const expectedStatus = interruption === 'running' ? 'failed' : 'completed';

    expect(assistant).toMatchObject({ content: 'Persisted answer', runStatus: expectedStatus });
    expect(messages.transcript(project.id, conversation.id)).toEqual([
      { role: 'user', content: 'Question' },
      { role: 'assistant', content: 'Persisted answer' },
    ]);
    await createService().initialize();
    expect(messages.listMessages(project.id, conversation.id)?.[1]?.endedAt).toBe(assistant?.endedAt);
    const events = await restored.replayEvents('run-recover');

    expect(events.filter(event => event.type === 'end')).toHaveLength(1);
    expect(messages.listMessages(project.id, conversation.id)?.[1]?.lastRunEventId).toBe(events.at(-1)?.eventId);
  });

  it('round-trips AssetAttachment payloads through createTurn and list', async () => {
    const { database, project } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const messages = new MessageStore(database);
    const attachments = [{ path: 'artis-resource:1e2aedf77374cd4e3bbe00f40179b95e1859f94e59a6a97735895b8c6881f25d.png', fileName: '/tmp/test.png', mimeType: 'image/png', size: 1234 }];

    messages.createTurn({ projectId: project.id, conversationId: conversation.id, clientRequestId: 'request-with-attachment', message: 'Edit this', attachments, runId: 'run-att', runtimeId: 'test' });

    expect(messages.listMessages(project.id, conversation.id)![0]).toMatchObject({ role: 'user', content: 'Edit this', attachments });

    messages.createTurn({ projectId: project.id, conversationId: conversation.id, clientRequestId: 'request-no-attachment', message: 'Plain text', runId: 'run-plain', runtimeId: 'test' });
    const list = messages.listMessages(project.id, conversation.id)!;

    expect(list[2]).not.toHaveProperty('attachments');
    expect(list[2]).toMatchObject({ role: 'user', content: 'Plain text' });
  });

});

describe('language-independent titles', () => {
  it('names default records once and preserves explicit names matching old defaults', async () => {
    const database = new AgentDatabase(undefined, ':memory:');

    await database.initialize();
    try {
      const projects = new ProjectStore(database);
      const conversations = new ConversationStore(database);
      const messages = new MessageStore(database);
      const project = projects.create({ titleSource: 'default', title: '' });
      const conversation = conversations.create(project.id, { titleSource: 'default', title: '' })!;

      expect(project).toMatchObject({ title: '', titleSource: 'default' });
      expect(conversation).toMatchObject({ title: '', titleSource: 'default' });
      const input = { projectId: project.id, conversationId: conversation.id, clientRequestId: 'title-1', message: '👨‍👩‍👧‍👦'.repeat(45), runId: 'title-run-1', runtimeId: 'test' };

      messages.createTurn(input);
      const title = projects.get(project.id)!.title;

      expect([...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(title)]).toHaveLength(40);
      expect(projects.get(project.id)!.titleSource).toBe('prompt');
      expect(messages.createTurn(input)?.created).toBe(false);
      const namedProject = projects.create({ titleSource: 'user', title: '未命名设计' });
      const namedConversation = conversations.create(namedProject.id, { titleSource: 'user', title: '新对话' })!;

      messages.createTurn({ ...input, projectId: namedProject.id, conversationId: namedConversation.id, clientRequestId: 'title-2', runId: 'title-run-2', message: 'Replacement' });
      expect(projects.get(namedProject.id)).toMatchObject({ title: '未命名设计', titleSource: 'user' });
      expect(conversations.get(namedProject.id, namedConversation.id)).toMatchObject({ title: '新对话', titleSource: 'user' });
    } finally {
      database.close();
    }
  });
});
