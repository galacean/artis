import { LocalizedError } from '../../shared/i18n';
import { contextRegion } from './context';
import type { Draft, Frame, Scene } from './geometry';

// A note owns its pixels. Removing it, cancelling relocation or changing
// conversations releases them. Storage and the wire never receive a data URL.
const pending = new WeakMap<Frame, Promise<Frame>>();
const pixels = new WeakMap<Frame, string>();
const MAX_CARDS_PER_REGION = 12;

export class FrameChanged extends LocalizedError {
  constructor(readonly frame: Frame) { super('chat:mark.stale'); }
}

export const capturing = (frame: Frame) => pending.has(frame);

export function frozenImage(frame: Frame) {
  return pixels.get(frame);
}

async function fingerprint(url: string) {
  if (!crypto.subtle) { return; }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));

  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
}

async function captureFrame(id: string, capture: () => Promise<string | undefined>): Promise<Frame> {
  const url = await capture();

  if (!url) { return { id }; }
  const frame = { id, hash: await fingerprint(url) };

  pixels.set(frame, url);

  return frame;
}

// Start at pointer-up. The pending references allow sending immediately, even
// if the editor closes before the viewer responds.
export function freeze(scene: Scene, note: Draft, ready: (frames: Frame[]) => void) {
  const frames: Frame[] = [];

  for (const id of note.elementIds) {
    const target = scene.targets.get(id);

    if (!target?.card || !target.capture || frames.length >= MAX_CARDS_PER_REGION) { continue; }
    const frame = { id };

    frames.push(frame);
    pending.set(frame, captureFrame(id, target.capture).catch(() => ({ id })));
  }
  if (frames.length) {
    note.frames = frames;
    void Promise.all(frames.map(frame => pending.get(frame)!)).then(ready);
  }
}

export function isOutline(scene: Scene | undefined, note: Draft) {
  if (!note.elementIds.length) { return !scene || !contextRegion(scene, note).items.length; }

  return note.elementIds.some(id => {
    if (!scene?.targets.get(id)?.card) { return false; }
    const frame = note.frames?.find(entry => entry.id === id);

    return !frame || (!frame.hash && !pixels.has(frame) && !pending.has(frame));
  });
}

export async function resolveFrames(scene: Scene, notes: Draft[]) {
  const restored = new Map<string, Promise<Frame>>();
  const images = new Map<Frame, string>();

  for (const note of notes) {
    for (const ref of note.frames ?? []) {
      const frame = await pending.get(ref) ?? ref;
      let url = pixels.get(frame);

      if (!url && frame.hash) {
        // A reload discarded the pixels. Only an identical viewport may
        // replace the one the user actually saw.
        const capture = scene.targets.get(frame.id)?.capture;

        if (!capture) { throw new FrameChanged(frame); }
        if (!restored.has(frame.id)) {
          restored.set(frame.id, captureFrame(frame.id, capture).catch(() => ({ id: frame.id })));
        }
        const fresh = await restored.get(frame.id)!;

        if (fresh.hash !== frame.hash) { throw new FrameChanged(frame); }
        url = pixels.get(fresh)!;
        pixels.set(frame, url);
      }
      if (url) { images.set(ref, url); }
    }
  }

  return images;
}
