import { expect, it, vi } from 'vitest';
import { anchor, rectangle, type Draft, type Frame, type Scene } from './geometry';
import { FrameChanged, freeze, frozenImage, isOutline, resolveFrames } from './frames';

function fixture(capture: () => Promise<string | undefined>) {
  const scene: Scene = {
    targets: new Map([['card', { id: 'card', label: 'Card', version: 'v1', card: true, box: rectangle([0, 0], [100, 100]), capture }]]),
    hit: () => ['card'], toCanvas: p => p, toView: p => p,
  };
  const note = anchor(scene, [[5, 10]], 'one', 'Title');

  return { scene, note };
}

async function mark(scene: Scene, note: Draft) {
  const frames = await new Promise<Frame[]>(resolve => freeze(scene, note, resolve));

  return { ...note, frames };
}

it('sends the frame requested at pointer-up even if the editor closes before capture completes', async () => {
  const deferred = Promise.withResolvers<string>();
  const capture = vi.fn(() => deferred.promise);
  const { scene, note } = fixture(capture);

  freeze(scene, note, vi.fn());
  expect(capture).toHaveBeenCalledOnce();
  const images = resolveFrames(scene, [note]);

  deferred.resolve('visible');
  expect([...(await images).values()]).toEqual(['visible']);
  expect(capture).toHaveBeenCalledOnce();
});

it('retains the original image on text edits and replaces it only after relocation', async () => {
  const capture = vi.fn().mockResolvedValueOnce('first').mockResolvedValueOnce('next');
  const { scene, note } = fixture(capture);
  const saved = await mark(scene, note);
  const moved = await mark(scene, { ...saved, points: [[.9, .5]] });

  expect(frozenImage(saved.frames[0])).toEqual('first');
  expect([...(await resolveFrames(scene, [{ ...saved, text: 'Updated' }, moved])).values()]).toEqual(['first', 'next']);
  expect(capture).toHaveBeenCalledTimes(2);
});

it('restores identical views once per card and rejects different pixels after reloading a draft', async () => {
  const capture = vi.fn().mockResolvedValue('original-pixels');
  const { scene, note } = fixture(capture);
  const saved = await mark(scene, note);
  const serialized = JSON.stringify([saved, { ...saved, id: 'two' }]);

  expect(serialized).not.toContain('original-pixels');
  expect(saved.frames[0].hash).toHaveLength(64);
  capture.mockResolvedValueOnce('scrolled');
  await expect(resolveFrames(scene, JSON.parse(serialized))).rejects.toBeInstanceOf(FrameChanged);
  const restored = JSON.parse(serialized);

  expect((await resolveFrames(scene, restored)).size).toBe(2);
  expect((await resolveFrames(scene, restored)).size).toBe(2);
  expect(capture).toHaveBeenCalledTimes(3);
});

it('uses an outline for an unsupported viewer without replacing it with a later image', async () => {
  const capture = vi.fn().mockRejectedValueOnce(new Error('viewer unavailable')).mockResolvedValue('new frame');
  const { scene, note } = fixture(capture);
  const saved = await mark(scene, note);

  expect(isOutline(scene, saved)).toBe(true);
  expect((await resolveFrames(scene, [saved])).size).toBe(0);
  expect(capture).toHaveBeenCalledOnce();
});
