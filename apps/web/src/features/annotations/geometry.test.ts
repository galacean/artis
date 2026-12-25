import { expect, it } from 'vitest';
import { anchor, changed, local, positions, project, rectangle, type Quad, type Scene, type Target } from './geometry';

function scene(box: Quad = rectangle([0, 0], [100, 60])): Scene {
  const target: Target = { id: 'title', version: 'v1', label: 'Title', card: false, box };
  const targets = new Map([[target.id, target]]);

  return { targets, hit: p => [...targets.values()].filter(item => local(item.box, p).every(n => n >= 0 && n <= 1)).map(item => item.id),
    toCanvas: ([x, y]) => [x / 2, y / 2], toView: ([x, y]) => [x * 2, y * 2] };
}

it('anchors two independent marks to the same item through rotation and translation', () => {
  const s = scene();
  const pin = anchor(s, [[25, 30]], 'a', 'Move title');
  const area = anchor(s, rectangle([40, 30], [20, 15]), 'b', 'Increase padding');
  const rotated = scene([[300, 20], [300, 220], [180, 220], [180, 20]]);

  expect(pin.points).toEqual([[0.25, 0.5]]);
  expect(area.elementIds).toEqual(pin.elementIds);
  expect(area.id).not.toBe(pin.id);
  expect(positions(rotated, pin)).toEqual([[240, 70]]);
  expect(positions(rotated, area)).toEqual([[270, 60], [270, 100], [240, 100], [240, 60]]);
  expect(changed(rotated, pin)).toBe(false);
  rotated.targets.get('title')!.version = 'v2';
  expect(changed(rotated, area)).toBe(true);
  rotated.targets.clear();
  expect(positions(rotated, pin)).toEqual([]);
  expect(changed(rotated, pin)).toBe(true);
});

it('uses canvas coordinates for empty space or areas spanning items and rechecks the hit set', () => {
  const s = scene();
  const blank = anchor(s, [[150, 26]], 'a', 'Add time here');

  expect(blank.points).toEqual([[75, 13]]);
  expect(blank.elementIds).toEqual([]);
  s.targets.set('two', { ...s.targets.get('title')!, id: 'two', box: rectangle([125, 5], [205, 50]) });
  expect(changed(s, blank)).toBe(true);
  const region = anchor(s, rectangle([50, 25], [180, 40]), 'b', 'Align');

  expect(region.space).toBe('canvas');
  expect(region.elementIds).toEqual(['title', 'two']);
  expect(changed(s, region)).toBe(false);
  s.targets.delete('two');
  expect(changed(s, region)).toBe(true);
});

it('ignores an empty corner of a rotated bounding rectangle', () => {
  const s = scene([[50, 0], [100, 50], [50, 100], [0, 50]]);

  expect(project(s.targets.get('title')!.box, [0.5, 0.5])).toEqual([50, 50]);
  expect(anchor(s, rectangle([0, 0], [10, 10]), 'a', '').elementIds).toEqual([]);
});

it('prioritizes two buttons over a covering background and detects a swap, not a viewport change', () => {
  const s = scene(rectangle([0, 0], [300, 150]));
  const background = s.targets.get('title')!;
  const left = rectangle([20, 50], [115, 90]);
  const right = rectangle([125, 50], [220, 90]);

  s.targets.set('a', { ...background, id: 'a', box: left });
  s.targets.set('b', { ...background, id: 'b', box: right });
  const note = anchor(s, rectangle([15, 45], [225, 95]), 'align', 'align buttons');

  expect(note.elementIds).toEqual(['a', 'b']);
  expect(note.space).toBe('canvas');
  expect(changed(s, note)).toBe(false);
  s.targets.set('a', { ...background, id: 'a', box: rectangle([27, 50], [122, 90]) });
  expect(changed(s, note)).toBe(true);
  s.targets.set('a', { ...background, id: 'a', box: right });
  s.targets.set('b', { ...background, id: 'b', box: left });
  expect(changed(s, note)).toBe(true);
  s.toView = ([x, y]) => [x * 4 + 8, y * 4 + 10];
  s.toCanvas = ([x, y]) => [(x - 8) / 4, (y - 10) / 4];
  s.targets.set('a', { ...background, id: 'a', box: rectangle([48, 110], [238, 190]) });
  s.targets.set('b', { ...background, id: 'b', box: rectangle([258, 110], [448, 190]) });
  background.box = rectangle([8, 10], [608, 310]);
  expect(changed(s, note)).toBe(false);
  expect(anchor(s, rectangle([510, 230], [560, 260]), 'pin', 'here').space).toBe('element');
});
