import { createContext, useLayoutEffect, useContext, useEffect, useRef, useState } from 'react';
import { canonicalSerialize, MAX_ANNOTATIONS, MAX_NOTE_LENGTH, isAnnotationContext, type AnnotationControlValue, type AnnotationPoint, type CanvasAnnotations, type RunTask } from '@galacean/artis-app-protocol';
import { LocalizedError } from '../../shared/i18n';
import { requestId } from '../../shared/request-id';
import { anchor, changed, type Draft, type Frame, type Scene } from './geometry';
import { FrameChanged, freeze, capturing } from './frames';
import { validValue, type Selection } from './surface';
import { makePreview } from './preview';
import type { ResolvedRunRuntime } from '../../shared/resolve-run-runtime';
import type { ArtisCanvasBridgeState } from '../canvas/use-artis-canvas-bridge';

export type Batch = { annotations: CanvasAnnotations; preview?: string; requestId: string; beginSend(): void };
type Send = (text: string, files: File[], task: RunTask, batch: Batch) => Promise<void>;
type Receipt = { id: string; message: string; signature: string };
type RunContext = { runtime: ResolvedRunRuntime; mode: string; references: [string, string | undefined][] };

// A reselected File can have the same name, size and timestamp but different contents.
// Keep only an opaque identity in the receipt, never a File or its bytes.
const fileIds = new WeakMap<File, string>();

function fileId(file: File) {
  const id = fileIds.get(file) ?? requestId();

  fileIds.set(file, id);

  return id;
}
type Recovery = Pick<import('../chat/use-agent-run').AgentRunState, 'messages' | 'recoverRequest'>;
type Editor = { note: Draft; moving: boolean; selection?: Selection; picking?: boolean };

function preview(selection: Selection | undefined, note: Draft, phase: 'reset' | 'preview-original' | 'preview') {
  if (!selection?.alive()) { return; }
  for (const change of note.controls ?? []) {
    try { selection.apply?.(change.id, phase === 'preview' ? change.value : change.previous, phase); } catch { /* Unmounting a viewer must not prevent cancelling the note. */ }
  }
}

function read(key: string): Draft[] {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? '[]') as Draft[];

    if (Array.isArray(value) && value.length <= MAX_ANNOTATIONS && value.every(note =>
      note && typeof note.text === 'string' && note.text.length <= MAX_NOTE_LENGTH && typeof note.id === 'string' &&
      isAnnotationContext({ subject: note.subject, controls: note.controls }) &&
      Array.isArray(note.elementIds) && Array.isArray(note.versions) && Array.isArray(note.points) &&
      (!note.frames || (Array.isArray(note.frames) && note.frames.every(frame => frame && typeof frame.id === 'string' && note.elementIds.includes(frame.id)))) &&
      [1, 4].includes(note.points.length) && note.points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))) {
      return value;
    }
  } catch { /* Storage is optional. */ }

  return [];
}

function persist(key: string, notes: Draft[]) {
  try {
    if (notes.length) { sessionStorage.setItem(key, JSON.stringify(notes)); } else { sessionStorage.removeItem(key); }
  } catch { /* The in-memory draft still works when storage is unavailable. */ }
}

function unfinished(editor: Editor | undefined, notes: Draft[]): Draft | undefined {
  if (!editor?.note.text.trim()) { return; }
  const saved = notes.find(note => note.id === editor.note.id);

  return saved && JSON.stringify(saved) === JSON.stringify(editor.note) ? undefined : editor.note;
}

function load(key: string) {
  const notes = read(key);
  const draft = read(key + '.editor')[0];
  let pending: Receipt | undefined;

  try {
    const stored = JSON.parse(sessionStorage.getItem(key + '.pending') ?? 'null') as Receipt | null;

    if (notes.length && stored?.id && typeof stored.id === 'string' && typeof stored.message === 'string' && typeof stored.signature === 'string') {
      pending = stored;
    }
  } catch { /* Ignore an unreadable session entry. */ }

  return { key, notes, active: false, editor: draft ? { note: draft, moving: false } as Editor : undefined, pending };
}

function storeReceipt(key: string, receipt?: Receipt) {
  try {
    if (receipt) { sessionStorage.setItem(key + '.pending', JSON.stringify(receipt)); } else { sessionStorage.removeItem(key + '.pending'); }
  } catch { /* In-memory retries still reuse the request ID. */ }
}

function currentScene(canvas: ArtisCanvasBridgeState, notes: Draft[]) {
  const scene = canvas.annotationScene();

  if (!scene || notes.some(note => changed(scene, note))) { throw new LocalizedError('chat:mark.stale'); }

  return scene;
}

export function useAnnotationSession(
  project: string, conversation: string, canvas: ArtisCanvasBridgeState,
  showCanvas: () => void, send: Send, recovery: Recovery, context: RunContext, onRecovered: (task: RunTask) => void,
) {
  const key = 'artis.annotations.' + project + '/' + conversation;
  const [state, set] = useState(() => load(key));
  const [sending, setSending] = useState(false);
  const [mismatch, setMismatch] = useState<Frame>();
  const [fallback, setFallback] = useState(false);
  const retries = useRef<{ geometry: string; png: string; schematic: boolean } | undefined>(undefined);
  const current = useRef(key);
  const lookup = useRef<AbortController | undefined>(undefined);
  const opening = useRef(false);
  const selections = useRef(new WeakMap<NonNullable<Draft['subject']>, Selection>());

  useLayoutEffect(() => {
    opening.current = false;
  });
  useLayoutEffect(() => () => lookup.current?.abort(), [key]);

  useEffect(() => {
    current.current = key;
    setMismatch(undefined);
    setFallback(false);
    retries.current = undefined;
  }, [key]);
  const previous = state.pending;
  const confirmed = !!previous && recovery.messages.some(message => message.conversationId === conversation &&
    message.role === 'user' && message.clientRequestId === previous.id && !message.id.startsWith('optimistic-'));

  useEffect(() => {
    if (state.key !== key) { return; }
    const note = unfinished(state.editor, state.notes);

    persist(key + '.editor', note ? [note] : []);
  }, [key, state.key, state.editor, state.notes]);

  useEffect(() => {
    if (state.key === key) { persist(key, state.notes); }
  }, [key, state.key, state.notes]);

  if (state.key !== key) { set(load(key)); }
  const { active, editor, notes } = state;
  const update = (next: Draft[]) => {
    retries.current = undefined;
    setFallback(false);
    // Edited notes still need to resolve the previous attempt before a new run.
    if (!next.length) { storeReceipt(key); }
    set({ key, notes: next, active, editor: undefined, pending: next.length ? previous : undefined });
  };
  const enter = (note?: Draft) => {
    if (sending) { return; }
    if (editor && !active) { note = editor.note; }
    showCanvas();
    canvas.exitCardInteraction();
    canvas.setMoveTool();
    if (note?.elementIds.length) {
      const surface = canvas.canvasRef.current;
      const target = canvas.annotationScene()?.targets.get(note.elementIds[0]);

      if (surface && target && !target.box.some(([x, y]) => x >= 0 && x <= surface.clientWidth && y >= 0 && y <= surface.clientHeight)) {
        canvas.locateItems(note.elementIds);
      }
    }
    const picked = note?.subject && selections.current.get(note.subject);
    const selection = picked?.alive() ? picked : undefined;

    set({ ...state, active: true, editor: note && { note, moving: false, selection } });
  };
  const cancel = () => {
    lookup.current?.abort();
    set({ ...state, active: active && !!editor, editor: undefined });
  };
  const payload = notes.map(({ versions: _versions, placements: _placements, frames: _frames, ...note }) => note);
  const signature = (files: File[], task: RunTask) => canonicalSerialize({
    notes: payload, files: files.map(fileId), task, context,
  });
  const clear = () => {
    persist(key, []);
    storeReceipt(key);
    if (key === current.current) {
      set({ key, notes: [], active: false, editor: undefined, pending: undefined });
      setFallback(false);
      retries.current = undefined;
    }
  };

  // Both history and explicit receipt lookups can confirm the old run. Its
  // acknowledgement only consumes a draft that still matches what was sent.
  const acknowledge = (message: string, files: File[], task: RunTask) => {
    if (previous?.message === message && previous.signature === signature(files, task)) {
      clear();
      onRecovered(task);

      return true;
    }
    storeReceipt(key);
    set(latest => ({ ...latest, pending: undefined }));

    return false;
  };
  const submit = async (message: string, files: File[], task: RunTask) => {
    if (editor || sending) { throw new LocalizedError('chat:mark.finish'); }
    setSending(true);
    try {
      if (previous) {
        const accepted = confirmed || await recovery.recoverRequest(previous.id);

        if (key !== current.current) { throw new LocalizedError('chat:mark.stale'); }
        if (accepted) {
          if (!acknowledge(message, files, task)) { throw new LocalizedError('chat:mark.previousDelivered'); }

          return;
        }
      }
      const scene = currentScene(canvas, notes);
      const geometry = (view: Scene) => notes.flatMap(note => note.elementIds.map(id =>
        view.targets.get(id)?.box.map(point => view.toCanvas(point).map(Math.round))));
      const boxes = geometry(scene);
      const intent = signature(files, task);
      const id = previous?.message === message && previous.signature === intent ? previous.id : requestId();
      const layout = JSON.stringify(boxes);
      let image = retries.current?.geometry === layout ? retries.current : undefined;

      if (!image && !fallback) {
        const preview = await makePreview(canvas, scene, notes).catch(error => {
          if (error instanceof FrameChanged && key === current.current) { setMismatch(error.frame); }
          if (error instanceof LocalizedError) { throw error; }

          return undefined;
        });

        if (!preview) {
          setFallback(true);
          throw new LocalizedError('chat:mark.failed');
        }
        currentScene(canvas, notes);
        setMismatch(undefined);
        image = { geometry: layout, ...preview };
        retries.current = image;
      }
      const annotations: CanvasAnnotations = {
        notes: payload,
        ...(image ? { schematic: image.schematic } : {}),
      };

      const verify = () => {
        if (key !== current.current || JSON.stringify(geometry(currentScene(canvas, notes))) !== layout) {
          throw new LocalizedError('chat:mark.stale');
        }
      };

      verify();
      await send(message, files, task, {
        annotations, preview: image?.png, requestId: id,
        beginSend() {
          // Upload/validation failures cannot have created a run.
          verify();
          const receipt = { id, message, signature: intent };

          storeReceipt(key, receipt);
          set(latest => ({ ...latest, pending: receipt }));
        },
      });
      clear();
    } finally { setSending(false); }
  };

  const begin = (scene: Scene, note: Draft, selected?: Selection) => {
    lookup.current?.abort();
    const controller = new AbortController();

    lookup.current = controller;
    const { signal } = controller;
    const surfaces = canvas.annotationSurfaces;
    const picking = !selected && note.space === 'element' && note.points.length === 1 && surfaces.has(note.elementIds[0]);

    if (selected) {
      note.subject = selected.subject;
      selections.current.set(selected.subject, selected);
    }
    freeze(scene, note, frames => {
      set(latest => {
        if (latest.key !== key) { return latest; }
        // Save, cancel and reposition can all race with a slow capture.
        // Only update drafts that still own this exact capture request.
        const resolve = (draft: Draft) => draft.frames === note.frames ? { ...draft, frames } : draft;
        const activeEditor = latest.editor;

        return {
          ...latest,
          notes: latest.notes.map(resolve),
          editor: activeEditor && { ...activeEditor, note: resolve(activeEditor.note) },
        };
      });
    });
    set({ ...state, active: true, editor: { note, moving: false, selection: selected, picking } });
    if (picking) {
      void surfaces.pick(note.elementIds[0], note.points[0], signal).then(selection => {
        if (signal.aborted) { return; }
        if (selection) { selections.current.set(selection.subject, selection); }
        set(latest => {
          if (latest.key !== key || !latest.editor?.picking || signal.aborted) { return latest; }
          const updated = { ...latest.editor.note, subject: selection?.subject };

          return { ...latest, editor: { note: updated, moving: false, selection } };
        });
      });
    }
  };

  // A request is already scoped to a mounted item. Do not hit-test again:
  // an overlapping card may have taken priority under the pointer.
  useLayoutEffect(() => canvas.annotationSurfaces.bind((itemId, selection, point, text) => {
    if (opening.current || sending || editor || canvas.status !== 'ready' || canvas.canvasRef.current?.inert || notes.length >= MAX_ANNOTATIONS || !selection.alive()) { return false; }
    const scene = canvas.annotationScene();
    const target = scene?.targets.get(itemId);

    if (!scene || !target) { return false; }
    opening.current = true;
    showCanvas();
    canvas.exitCardInteraction();
    canvas.setMoveTool();
    begin(scene, {
      id: requestId(), text, space: 'element', elementIds: [itemId], versions: [target.version],
      label: target.label, workId: target.workId, generationId: target.generationId, points: [point],
    }, selection);

    return true;
  }));

  // Previews are editor-local. Undo them when leaving, moving, changing
  // conversation, accepting a draft or unmounting the entire workspace.
  const activeSelection = active && !editor?.moving ? editor?.selection : undefined;
  const latestNote = useRef(editor?.note);

  useLayoutEffect(() => {
    latestNote.current = editor?.note;
  });
  useLayoutEffect(() => {
    const note = latestNote.current;

    if (activeSelection && note) { preview(activeSelection, note, 'preview'); }

    return () => {
      if (latestNote.current) { preview(activeSelection, latestNote.current, 'reset'); }
    };
  }, [activeSelection, key]);

  const changeControl = (id: string, value: AnnotationControlValue) => {
    if (!editor || editor.note.frames?.some(capturing) || !activeSelection?.alive()) { return; }
    const spec = activeSelection.controls.find(control => control.id === id);

    if (!spec || !validValue(spec, value)) { return; }
    const controls = (editor.note.controls ?? []).filter(change => change.id !== id);

    if (value !== spec.currentValue) {
      controls.push({ id, label: spec.label, reference: spec.reference, previous: spec.currentValue, value });
    }
    try { activeSelection.apply?.(id, value, value === spec.currentValue ? 'reset' : 'preview'); } catch { return; }
    set({ ...state, editor: { ...editor, note: { ...editor.note, controls: controls.length ? controls : undefined } } });
  };

  return {
    control: changeControl,
    compare: (original: boolean) => editor && preview(activeSelection, editor.note, original ? 'preview-original' : 'preview'),
    key, canvas, active, editor, notes, sending, fallback, enter, cancel, submit, pending: previous, confirmed, acknowledge,
    stale: (scene: Scene, note: Draft) => changed(scene, note) || !!(mismatch && note.frames?.includes(mismatch)),
    locate: (ids: string[]) => { if (canvas.locateItems(ids)) { showCanvas(); } },
    leave: () => {
      lookup.current?.abort();
      const note = unfinished(editor, notes);

      set({ ...state, active: false, editor: note ? { note, moving: false } : undefined });
    },
    remove: (id: string) => update(notes.filter(note => note.id !== id)),
    edit: (text: string) => editor && set({ ...state, editor: { ...editor, note: { ...editor.note, text } } }),
    move: () => {
      lookup.current?.abort();
      if (editor) { set({ ...state, editor: { ...editor, moving: true, picking: false } }); }
    },
    mark: (scene: Scene, points: AnnotationPoint[]) => {
      if (sending || (editor && !editor.moving) || (!editor && notes.length >= MAX_ANNOTATIONS)) { return; }
      const note = anchor(scene, points, editor?.note.id ?? requestId(), editor?.note.text ?? '');

      begin(scene, note);
    },
    save: () => {
      if (!editor?.note.text.trim() || editor.moving || editor.picking) { return; }
      const note = { ...editor.note, text: editor.note.text.trim() };

      if (!unfinished({ note, moving: false }, notes)) {
        cancel();

        return;
      }
      update(notes.some(item => item.id === note.id) ? notes.map(item => item.id === note.id ? note : item) : [...notes, note]);
    },
  };
}

export const AnnotationContext = createContext<ReturnType<typeof useAnnotationSession> | undefined>(undefined);
export const useAnnotations = () => useContext(AnnotationContext);
