import { bounds, contains, intersects, positions, rectangle, type Draft, type Quad, type Scene, type Target } from './geometry';

type Area = ReturnType<typeof bounds>;

// A region controls the picture only. Never promote contextual neighbours
// to editable targets or add them to the user's references.
export type Region = {
  area: Area;
  items: Target[];
  work?: string;
};

function corners(area: Area): Quad {
  return rectangle([area.x, area.y], [area.x + area.width, area.y + area.height]);
}

function padded(area: Area, margin: number): Area {
  return { x: area.x - margin, y: area.y - margin, width: area.width + 2 * margin, height: area.height + 2 * margin };
}

function lineage(scene: Scene, item: Target) {
  const chain = new Set<Target>();
  let current: Target | undefined = item;

  while (current && !chain.has(current)) {
    chain.add(current);
    current = current.parentId ? scene.targets.get(current.parentId) : undefined;
  }

  return [...chain];
}

// Explicit hierarchy wins. A flat poster can also be a sprite/shape behind
// several independent labels. Use the smallest enclosing background below them.
function owner(scene: Scene, item: Target): Target | undefined {
  if (item.card) { return item; }
  const chain = lineage(scene, item);
  const container = chain.find(t => t.container === 'frame') ?? chain.find(t => t.container === 'group');

  if (container) { return container; }
  let best: Target | undefined;
  let smallest = Infinity;

  for (const other of scene.targets.values()) {
    if (other === item) { break; }
    if (!other.backdrop || other.parentId || !contains(other, item.box)) { continue; }
    const { width, height } = bounds(other.box);

    if (width * height < smallest) {
      best = other;
      smallest = width * height;
    }
  }

  return best ?? (item.backdrop ? item : undefined);
}

export function contextRegion(scene: Scene, note: Draft): Region {
  const selected = note.elementIds.map(id => scene.targets.get(id)!);
  const points = positions(scene, note);
  const roots = new Set<Target | undefined>();

  for (const item of selected) {
    roots.add(owner(scene, item));
    if (roots.size > 1) { break; }
  }
  const root = roots.size === 1 ? [...roots][0] : undefined;
  const targets = [...scene.targets.values()];
  const cards = selected.filter(item => item.card);

  if (root?.card) { return { work: root.id, area: bounds([...root.box, ...points]), items: cards }; }

  // Requesting a container from the SDK recursively renders all its children,
  // including live iframes. Use the frozen frames only for explicitly marked cards.
  if (root?.container) {
    const members = targets.filter(t => lineage(scene, t).includes(root));
    const native = members.some(t => t.card) ? members.filter(t => !t.container && !t.card) : [root];

    return { work: root.id, area: bounds([...root.box, ...points]), items: [...native, ...cards] };
  }

  if (root) {
    const items = targets.filter(t => t === root || (!t.parentId && !t.card && !t.container && contains(root, t.box)));

    if (items.length > 1) { return { work: root.id, area: bounds([...root.box, ...points]), items }; }
  }

  // Avoid expanding a region to every touched object's full extent. The
  // final image clips these neighbours to a small window around the gesture.
  const area = padded(bounds(note.space === 'element' ? [...selected[0].box, ...points] : points),
    selected.length ? 48 : 160);
  const crop = corners(area);
  const native = targets.filter(t => !t.container && !t.card && intersects(crop, t.box));

  return { area, items: [...native, ...cards] };
}

export function canShareRegion(a: Region, b: Region) {
  // An empty schematic or a frozen viewer has its own coordinate system.
  if (!a.items.length || !b.items.length) { return false; }
  if (a.work && b.work) { return a.work === b.work; }
  if (a.items.some(item => item.card) || b.items.some(item => item.card)) { return false; }
  const proximity = Math.min(220, Math.max(a.area.width, a.area.height, b.area.width, b.area.height) / 2);

  return intersects(corners(padded(a.area, proximity)), corners(b.area));
}

export function mergeRegions(scene: Scene, a: Region, b: Region): Region {
  const items = new Set([...a.items, ...b.items]);

  return {
    work: a.work ?? b.work, area: bounds([...corners(a.area), ...corners(b.area)]),
    items: [...scene.targets.values()].filter(item => items.has(item)),
  };
}
