// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ArtisCanvasBridgeState } from '../canvas/use-artis-canvas-bridge';
import { rectangle, type Scene } from './geometry';
import { capturing, resolveFrames } from './frames';
import { AnnotationSurfaceRegistry } from './surface';
import { useAnnotationSession, type Batch } from './session';
import { makePreview } from './preview';

vi.mock('./preview', () => ({ makePreview: vi.fn() }));

const scene: Scene = {
  targets: new Map(), hit: () => ['card'], toView: p => p, toCanvas: p => p,
};
const surfaces = new AnnotationSurfaceRegistry();
const canvas = {
  annotationSurfaces: surfaces, status: 'ready',
  annotationScene: () => scene, canvasRef: { current: null }, exitCardInteraction: vi.fn(), setMoveTool: vi.fn(),
} as unknown as ArtisCanvasBridgeState;
const send = vi.fn(async (_message: string, _files: File[], _task: unknown, _batch: Batch) => {});
const recovered = vi.fn();
const context = { runtime: { runtimeId: 'codex' }, mode: 'agent', references: [] as [string, string | undefined][] };
const recoverRequest = vi.fn(async (_id: string) => false);
const messages: import('@galacean/artis-app-protocol').ChatMessageRecord[] = [];
let api: ReturnType<typeof useAnnotationSession>;
let root: ReturnType<typeof createRoot>;

function Harness({ conversation }: { conversation: string }) {
  api = useAnnotationSession('project', conversation, canvas, vi.fn(), (message, files, task, batch) => {
    batch.beginSend();

    return send(message, files, task, batch);
  }, { messages, recoverRequest }, context, recovered);

  return null;
}

const open = (conversation: string) => act(() => { root.render(<Harness conversation={conversation} />); });

function create(text: string) {
  act(() => api.enter());
  act(() => api.mark(scene, [[15, 25]]));
  act(() => api.edit(text));
  act(() => api.save());
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  sessionStorage.clear();
  messages.length = 0;
  context.mode = 'agent';
  context.runtime.runtimeId = 'codex';
  context.references = [];
  vi.clearAllMocks();
  root = createRoot(document.createElement('div'));
  surfaces.clear();
  scene.targets.clear();
  scene.targets.set('card', { id: 'card', version: '1', label: 'Page', card: true, box: rectangle([0, 0], [50, 50]) });
  vi.mocked(makePreview).mockResolvedValue({ png: 'encoded-preview', schematic: true });
  open('a');
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('keeps a draft in its conversation and preserves the ID when repositioned', () => {
  create('First');
  const original = api.notes[0];

  act(() => api.enter(original));
  act(() => api.move());
  act(() => api.mark(scene, [[25, 25]]));
  act(() => api.save());
  expect(api.notes[0]).toMatchObject({ id: original.id, points: [[.5, .5]], text: 'First' });
  open('b');
  expect(api.notes).toEqual([]);
  create('Next');
  open('a');
  expect(api.notes[0].text).toBe('First');
  act(() => api.remove(original.id));
  expect(api.notes).toEqual([]);
  open('b');
  expect(api.notes[0].text).toBe('Next');
});

it('anchors requests to their real card despite overlaps and restores a preview on cancel', () => {
  const apply = vi.fn();
  const target = { id: 'title', label: 'Chart', role: 'heading',
    controls: [{ id: 'accent', type: 'color' as const, label: 'Accent color', currentValue: '#186252' }],
    applyControl: apply };

  scene.targets.set('under', { ...scene.targets.get('card')!, id: 'under' });
  const surface = surfaces.forItem('under', 'Annotate').registerSurface({ id: 'chart', hitTest: () => target });

  act(() => {
    expect(surface.request({ target, initialComment: '调整颜色' })).toBe(true);
    expect(surface.request({ target })).toBe(false);
  });
  expect(api.editor?.note).toMatchObject({ text: '调整颜色', elementIds: ['under'], subject: { id: 'title' } });
  expect(send).not.toHaveBeenCalled();
  act(() => api.control('accent', '#cc5500'));
  expect(api.editor?.note.controls?.[0].value).toBe('#cc5500');
  expect(apply).toHaveBeenCalledWith('accent', '#cc5500', 'preview');
  act(() => api.compare(true));
  expect(apply).toHaveBeenLastCalledWith('accent', '#186252', 'preview-original');
  act(() => api.cancel());
  expect(apply).toHaveBeenLastCalledWith('accent', '#186252', 'reset');
});

it('freezes the card, stores only proposed differences and sends them with the owner ID', async () => {
  const apply = vi.fn();
  const frame = Promise.withResolvers<string>();
  const capture = vi.fn(() => frame.promise);

  scene.targets.get('card')!.capture = capture;
  surfaces.forItem('card', 'Annotate').registerSurface({ id: 'doc', hitTest: () => ({
    id: 'title', metadata: { page: 2 }, controls: [{ id: 'bold', type: 'toggle', label: 'Bold', currentValue: false }],
    applyControl: apply,
  }) });
  act(() => api.enter());
  await act(async () => { api.mark(scene, [[10, 20]]); });
  expect(capture).toHaveBeenCalledOnce();
  act(() => api.edit('Use bold'));
  act(() => api.control('bold', true));
  expect(apply).not.toHaveBeenCalled();
  await act(async () => {
    frame.resolve('frame');
    await resolveFrames(scene, [api.editor!.note]);
  });
  expect(api.editor?.note.frames?.some(capturing)).toBe(false);
  act(() => api.control('bold', true));
  act(() => api.control('bold', false));
  expect(api.editor?.note.controls).toBeUndefined();
  act(() => api.control('bold', true));
  act(() => api.save());
  expect(apply).toHaveBeenLastCalledWith('bold', false, 'reset');
  expect(send).not.toHaveBeenCalled();
  await act(() => api.submit('', [], { kind: 'agent' }));
  expect(send.mock.calls[0][3]).toMatchObject({ annotations: { notes: [{
    elementIds: ['card'], subject: { id: 'title', surfaceId: 'doc', metadata: { page: 2 } },
    controls: [{ id: 'bold', value: true, previous: false }],
  }] } });
});

it('blocks stale targets and only clears notes after an accepted send', async () => {
  create('First');
  create('Second');
  scene.targets.get('card')!.version = '2';
  const submit = () => api.submit('', [], { kind: 'agent' });

  await expect(submit()).rejects.toMatchObject({ key: 'chat:mark.stale' });
  scene.targets.get('card')!.version = '1';
  send.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { await expect(submit()).rejects.toThrow('offline'); });
  expect(api.notes).toHaveLength(2);
  await act(submit);
  expect(makePreview).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledTimes(2);
  expect(api.notes).toEqual([]);
  open('b');
  open('a');
  expect(api.notes).toEqual([]);
});

it('requires a second send for the no-image fallback', async () => {
  create('First');
  vi.mocked(makePreview).mockRejectedValueOnce(new Error('no capture'));
  const submit = () => api.submit('', [], { kind: 'agent' });

  await act(async () => { await expect(submit()).rejects.toMatchObject({ key: 'chat:mark.failed' }); });
  expect(send).not.toHaveBeenCalled();
  await act(submit);
  expect(send).toHaveBeenCalledTimes(1);
});

it('prevents a stale regional instruction from reaching the run and accepts it after repositioning', async () => {
  scene.targets.set('card', { id: 'card', version: '1', label: 'Background', card: false, box: rectangle([0, 0], [300, 150]) });
  const left = rectangle([10, 20], [80, 70]);
  const right = rectangle([140, 20], [210, 70]);
  const area = rectangle([5, 15], [220, 90]);
  const arrange = (swap: boolean) => {
    scene.targets.set('a', { id: 'a', version: '1', label: 'A', card: false, box: swap ? right : left });
    scene.targets.set('b', { id: 'b', version: '1', label: 'B', card: false, box: swap ? left : right });
  };

  arrange(false);
  act(() => api.enter());
  act(() => api.mark(scene, area));
  act(() => api.edit('Change the left button'));
  act(() => api.save());
  expect(api.notes[0].elementIds).toEqual(['a', 'b']);
  arrange(true);
  await expect(api.submit('', [], { kind: 'agent' })).rejects.toMatchObject({ key: 'chat:mark.stale' });
  expect(makePreview).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
  act(() => api.enter(api.notes[0]));
  act(() => api.move());
  act(() => api.mark(scene, area));
  act(() => api.save());
  await act(() => api.submit('', [], { kind: 'agent' }));
  expect(send).toHaveBeenCalledTimes(1);
});

it('resumes new and edited notes after switching tools or conversations, and only cancels explicitly', () => {
  act(() => api.enter());
  act(() => api.mark(scene, [[15, 25]]));
  act(() => api.edit('new draft'));
  act(() => api.leave());
  expect(api.active).toBe(false);
  expect(api.notes).toHaveLength(0);
  open('b');
  expect(api.editor).toBeUndefined();
  open('a');
  act(() => api.enter());
  expect(api.editor?.note.text).toBe('new draft');
  act(() => api.save());
  const original = api.notes[0];

  act(() => api.enter(original));
  act(() => api.edit('edited draft'));
  act(() => api.leave());
  act(() => api.enter());
  expect(api.editor?.note.text).toBe('edited draft');
  expect(api.notes[0]).toEqual(original);
  act(() => api.cancel());
  open('b');
  open('a');
  expect(api.editor).toBeUndefined();
  expect(api.notes).toEqual([original]);
});

it('checks the original request after restoration and never sends when the receipt is unknown or already accepted', async () => {
  create('Retry');
  const submit = () => api.submit('Keep the date', [], { kind: 'agent' });

  send.mockRejectedValueOnce(new Error('lost response'));
  await act(async () => { await expect(submit()).rejects.toThrow('lost response'); });
  const id = send.mock.calls[0][3].requestId;

  open('b');
  expect(api.pending).toBeUndefined();
  open('a');
  expect(api.pending).toMatchObject({ id, message: 'Keep the date' });
  recoverRequest.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { await expect(submit()).rejects.toThrow('offline'); });
  expect(api.notes).toHaveLength(1);
  expect(send).toHaveBeenCalledTimes(1);
  recoverRequest.mockResolvedValueOnce(true);
  await act(submit);
  expect(recoverRequest.mock.calls).toEqual([[id], [id]]);
  expect(makePreview).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledTimes(1);
  expect(api.notes).toHaveLength(0);
  expect(api.pending).toBeUndefined();
});

it('reuses the same request ID on a confirmed miss, and gives edited notes a fresh ID', async () => {
  create('First');
  const submit = () => api.submit('', [], { kind: 'agent' });

  send.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
  await act(async () => { await expect(submit()).rejects.toThrow('offline'); });
  const id = send.mock.calls[0][3].requestId;

  open('b');
  open('a');
  await act(async () => { await expect(submit()).rejects.toThrow('offline'); });
  expect(send.mock.calls[1][3].requestId).toBe(id);
  act(() => api.enter(api.notes[0]));
  act(() => api.edit('New instruction'));
  act(() => api.save());
  await act(submit);
  expect(send.mock.calls[2][3].requestId).not.toBe(id);
});

it('only trusts persisted messages in the right conversation for automatic recovery', async () => {
  create('First');
  send.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { await expect(api.submit('', [], { kind: 'agent' })).rejects.toThrow('offline'); });
  const id = send.mock.calls[0][3].requestId;
  const user = { id: 'stored', clientRequestId: id, role: 'user' as const, conversationId: 'a', position: 1, content: '', events: [], createdAt: '', updatedAt: '' };

  open('b');
  messages.push({ ...user, conversationId: 'b' }, { ...user, id: 'optimistic-' + id });
  open('a');
  expect(api.notes).toHaveLength(1);
  expect(api.confirmed).toBe(false);
  messages.push(user);
  open('a');
  expect(api.confirmed).toBe(true);
  act(() => { expect(api.acknowledge('', [], { kind: 'agent' })).toBe(true); });
  expect(api.notes).toHaveLength(0);
  expect(api.pending).toBeUndefined();
});

it('preserves new attachments when a receipt confirms only the previous draft', async () => {
  create('First');
  const task = { kind: 'agent' as const };
  const file = new File(['reference'], 'ref.txt');

  send.mockRejectedValueOnce(new Error('lost'));
  await act(async () => { await expect(api.submit('Keep', [], task)).rejects.toThrow('lost'); });
  const id = api.pending!.id;

  recoverRequest.mockResolvedValueOnce(true);
  await act(async () => {
    await expect(api.submit('Keep', [file], task)).rejects.toMatchObject({ key: 'chat:mark.previousDelivered' });
  });
  expect(recoverRequest).toHaveBeenCalledWith(id);
  expect(recovered).not.toHaveBeenCalled();
  expect(send).toHaveBeenCalledTimes(1);
  expect(api.pending).toBeUndefined();
  expect(api.notes).toHaveLength(1);
  await act(() => api.submit('Keep', [file], task));
  expect(send.mock.calls[1][1]).toEqual([file]);
  expect(send.mock.calls[1][3].requestId).not.toBe(id);
  expect(recoverRequest).toHaveBeenCalledTimes(1);
});

it('looks up edited requests before sending, even when the message has changed', async () => {
  create('First');
  const submit = (text: string) => api.submit(text, [], { kind: 'agent' });

  send.mockRejectedValueOnce(new Error('lost'));
  await act(async () => { await expect(submit('Old')).rejects.toThrow('lost'); });
  const id = api.pending!.id;

  recoverRequest.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { await expect(submit('New')).rejects.toThrow('offline'); });
  expect(send).toHaveBeenCalledTimes(1);
  expect(api.pending?.id).toBe(id);
  await act(() => submit('New'));
  expect(send.mock.calls[1][3].requestId).not.toBe(id);
  expect(send.mock.calls[1][0]).toBe('New');
  expect(makePreview).toHaveBeenCalledTimes(1);
});

it.each(['model', 'mode', 'reference', 'preference', 'file', 'note'])('distinguishes a changed %s from the confirmed draft', async change => {
  create('First');
  const file = () => new File(['same'], 'ref.txt', { lastModified: 100 });
  const original = file();
  const task = { kind: 'agent' as const };

  send.mockRejectedValueOnce(new Error('lost'));
  await act(async () => { await expect(api.submit('', [original], task)).rejects.toThrow('lost'); });
  const id = api.pending!.id;

  if (change === 'note') {
    act(() => api.enter(api.notes[0]));
    act(() => api.edit('Revised'));
    act(() => api.save());
  }
  if (change === 'mode') { context.mode = 'slides'; }
  if (change === 'model') { context.runtime.runtimeId = 'openai'; }
  if (change === 'reference') { context.references.push(['new', undefined]); }
  const nextTask = change === 'preference' ? { ...task, pluginPreferences: { slides: { count: 4 } } } : task;

  recoverRequest.mockResolvedValueOnce(true);
  await act(async () => {
    await expect(api.submit('', [change === 'file' ? file() : original], nextTask)).rejects.toMatchObject({ key: 'chat:mark.previousDelivered' });
  });
  expect(recoverRequest).toHaveBeenCalledWith(id);
  expect(send).toHaveBeenCalledTimes(1);
  expect(api.notes[0].text).toBe(change === 'note' ? 'Revised' : 'First');
});
