import { expect, it } from 'vitest';
import { canShareRegion, contextRegion, mergeRegions } from './context';
import { anchor, rectangle, type Scene, type Target } from './geometry';
import { isOutline } from './frames';

function item(id: string, x: number, y: number, w: number, h: number, options?: Partial<Target>): Target {
  return { id, label: id, version: '1', card: false, box: rectangle([x, y], [x + w, y + h]), ...options };
}

function scene(...items: Target[]): Scene {
  return { targets: new Map(items.map(t => [t.id, t])), toCanvas: p => p, toView: p => p, hit: () => [] };
}

function mark(s: Scene, id: string) {
  const box = s.targets.get(id)!.box;

  return anchor({ ...s, hit: () => [id] }, [box[0]], 'note-' + id, 'Resize');
}

it('shows the entire flat poster without adding the artwork to the requested edits', () => {
  const s = scene(
    item('coast', 0, 0, 600, 720, { backdrop: true }),
    item('title', 50, 50, 450, 90), item('subtitle', 50, 150, 370, 60),
    item('time', 40, 650, 150, 52), item('tutorial', 640, 70, 330, 180),
  );
  const title = mark(s, 'title');
  const time = mark(s, 'time');
  const a = contextRegion(s, time);
  const b = contextRegion(s, title);

  expect(canShareRegion(a, b)).toBe(true);
  expect(mergeRegions(s, a, b).items.map(t => t.id)).toEqual(['coast', 'title', 'subtitle', 'time']);
  expect(a.area).toEqual({ x: 0, y: 0, width: 600, height: 720 });
  expect([title.elementIds, time.elementIds]).toEqual([['title'], ['time']]);
});

it('prefers the inner frame to the parent group and separates distinct frames', () => {
  const s = scene(
    item('ticket', 20, 50, 100, 60, { parentId: 'a' }),
    item('title', 320, 50, 130, 50, { parentId: 'b' }),
    item('a', 0, 0, 200, 200, { container: 'frame', parentId: 'pack' }),
    item('b', 300, 0, 200, 200, { container: 'frame', parentId: 'pack' }),
    item('pack', 0, 0, 500, 200, { container: 'group' }),
  );
  const a = contextRegion(s, mark(s, 'ticket'));
  const b = contextRegion(s, mark(s, 'title'));

  expect(a.items.map(t => t.id)).toEqual(['a']);
  expect(canShareRegion(a, b)).toBe(false);
});

it('keeps native groups together and never implicitly re-renders an unmarked card', () => {
  const group = item('group', 0, 0, 400, 240, { container: 'group' });
  const title = item('title', 10, 10, 100, 40, { parentId: 'group' });
  const s = scene(title, group);

  expect(contextRegion(s, mark(s, 'title')).items).toEqual([group]);
  const card = item('card', 10, 60, 300, 160, { card: true, parentId: 'group' });

  s.targets.set('card', card);
  expect(contextRegion(s, mark(s, 'title')).items).toEqual([title]);
  expect(contextRegion(s, mark(s, 'card')).items).toEqual([card]);
});

it('bounds nearby context for a blank mark, with a schematic only for a truly empty area', () => {
  const s = scene(item('near', 40, 50, 600, 40), item('far', 1000, 1000, 100, 100));
  const blank = anchor(s, [[10, 10]], 'p', 'Add a logo');
  const isolated = anchor(s, rectangle([2000, 2000], [2050, 2010]), 'r', 'Add text');
  const region = contextRegion(s, blank);

  expect(region.items.map(t => t.id)).toEqual(['near']);
  expect(region.area.width).toBeLessThan(600);
  expect(blank.elementIds).toEqual([]);
  expect(isOutline(s, blank)).toBe(false);
  expect(isOutline(s, isolated)).toBe(true);
  expect(canShareRegion(region, contextRegion(s, isolated))).toBe(false);
});
