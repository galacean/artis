import { expect, it } from 'vitest';
import { type CanvasAnnotations, parseCreateRunRequest } from '@galacean/artis-app-protocol';
import { AgentDatabase } from '../src/storage/database.js';
import { MessageStore } from '../src/storage/message-store.js';
import { ProjectStore } from '../src/storage/project-store.js';
import { ConversationStore } from '../src/storage/conversation-store.js';
import { annotationContext, decodePreview, validateAnnotationTargets } from '../src/runs/annotations.js';

const batch: CanvasAnnotations = {
  notes: [
    { id: 'n1', text: 'Title', space: 'element', elementIds: ['a'], points: [[0.25, 0.5]], workId: 'page', generationId: 'v1' },
    { id: 'n2', text: 'Button', space: 'element', elementIds: ['a'], points: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  ],
};
const request = (annotations: unknown) => parseCreateRunRequest({
  protocolVersion: 1, projectId: 'test', conversationId: 'one', clientRequestId: 'req',
  task: { kind: 'agent' }, agentId: 'agent', message: '', runtimeId: 'local', annotations,
  canvasElementIds: ['a'], canvasRevision: 1, canvasVersion: 1, canvasContentHash: 'a'.repeat(64),
  canvasSnapshot: {
    protocolVersion: 1, canvasRevision: 1, snapshotId: 's1', capturedAt: new Date().toISOString(),
    document: { elements: [] }, selection: { selectedIds: [] }, viewport: { x: 0, y: 0, zoom: 1 },
    capabilities: { commands: [], readOnly: false, maxCommands: 1 },
  },
});

it('keeps multiple pins on one reference separate in task context', () => {
  expect(request(batch).annotations).toEqual(batch);
  expect(annotationContext()).toBe('');
  const context = annotationContext(batch);

  expect(context).toContain('"pin":1,"text":"Title"');
  expect(context).toContain('"pin":2,"text":"Button"');
  expect(context).toContain('"workId":"page"');
  expect(annotationContext({ ...batch, schematic: true }, 'image')).toContain('schematic');
});

it('validates viewer hints separately from canvas references and forwards only data to the agent', () => {
  const subject = { surfaceId: 'slides', id: 'title', label: 'Heading', rect: [0, 0, 1, .2], metadata: { page: 2 } };
  const change = { id: 'size', label: 'Font size', previous: 24, value: 32 };
  const note = { ...batch.notes[0], subject, controls: [change] };
  const input = request({ notes: [note] }).annotations;

  expect(() => validateAnnotationTargets(input, [{ id: 'a', extension: { artisWorkspace: { workId: 'page', generationId: 'v1' } } }])).not.toThrow();
  expect(annotationContext(input)).toContain('"previous":24,"value":32');
  for (const invalid of [
    { subject: undefined }, { controls: [change, change] }, { controls: [{ ...change, value: '32' }] },
    { subject: { ...subject, rect: [.8, 0, .5, .2] } }, { subject: { ...subject, metadata: { data: {} } } },
    { subject: { ...subject, metadata: { key: 'x'.repeat(257) } } }, { subject: { ...subject, applyControl: 'run()' } },
    { subject: { ...subject, metadata: Object.fromEntries(Array.from({ length: 6 }, (_, i) => ['k'+i, '你'.repeat(200)])) } },
  ]) { expect(() => request({ notes: [{ ...note, ...invalid }] })).toThrow(); }
});

it('rejects forged preview paths, duplicate IDs and invalid or excessive locations', () => {
  const note = batch.notes[0];

  for (const invalid of [
    { ...batch, preview: 'missing.png' }, { notes: [note, note] }, { notes: [] },
    { notes: Array.from({ length: 13 }, (_, i) => ({ ...note, id: String(i) })) },
    ...[{ text: '   ' }, { points: [[1.01, 0]] }, { points: [[1, 1, 1]] }, { points: [[0, 1], [1, 1]] },
      { elementIds: ['b'] }, { elementIds: [] }, { space: 'canvas' }].map(change => ({ notes: [{ ...note, ...change }] })),
  ]) {
    expect(() => request(invalid)).toThrow();
  }
});

it('checks item existence and authoritative file version before starting a run', () => {
  const item = (generationId: string) => ({ id: 'a', extension: { artisWorkspace: { workId: 'page', generationId } } });

  expect(() => validateAnnotationTargets(batch, [item('v1')])).not.toThrow();
  expect(() => validateAnnotationTargets(batch, [item('v2')])).toThrow();
  expect(() => validateAnnotationTargets(batch, [])).toThrow();
});

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQCNsEAAGqASGTIx8LAAAAAElFTkSuQmCC';

it('stores one image per accepted user turn and removes it with the owning conversation', async () => {
  const database = new AgentDatabase('', ':memory:');

  await database.initialize();
  try {
    const projects = new ProjectStore(database);
    const conversations = new ConversationStore(database);
    const store = new MessageStore(database);
    const title = { title: 'Isolation', titleSource: 'user' as const };
    const projectId = projects.create(title).id;
    const owner = conversations.create(projectId, title)!.id;
    const other = conversations.create(projectId, title)!.id;
    const turn = {
      projectId, conversationId: owner, message: 'Two edits', clientRequestId: 'original', runId: 'one', runtimeId: 'test',
      annotations: batch, annotationPreview: decodePreview(png),
    };

    expect(store.createTurn(turn)?.created).toBe(true);
    expect(store.createTurn(turn)?.created).toBe(false);
    const messages = store.listMessages(projectId, owner)!;

    expect(messages[0].annotations).toEqual({ ...batch, hasPreview: true });
    expect(messages[0].attachments).toBeUndefined();
    expect(JSON.stringify(messages)).not.toContain(png);
    expect(store.annotationPreview(projectId, owner, 'original')).toEqual(turn.annotationPreview);
    expect(store.annotationPreview(projectId, other, 'original')).toBeUndefined();
    expect(store.annotationPreview('another', owner, 'original')).toBeUndefined();
    expect(store.annotationPreview(projectId, owner, 'wrong')).toBeUndefined();
    expect(database.db.prepare('SELECT count(*) n FROM message_annotation_previews').get()).toEqual({ n: 1 });
    expect(conversations.delete(projectId, owner)).toBe(true);
    expect(database.db.prepare('SELECT count(*) n FROM message_annotation_previews').get()).toEqual({ n: 0 });
  } finally { database.close(); }
});

it('rejects invalid preview data before creating a turn', () => {
  expect(() => decodePreview('not a png')).toThrow();
  expect(() => decodePreview(png.slice(0, -8))).toThrow();
  const bytes = Buffer.from(png, 'base64');

  bytes.writeUInt32BE(99999, 16);
  expect(() => decodePreview(bytes.toString('base64'))).toThrow();
});
