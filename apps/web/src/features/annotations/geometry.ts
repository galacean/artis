import type { AnnotationPoint as Point, CanvasAnnotation } from '@galacean/artis-app-protocol';

export type Quad = [Point, Point, Point, Point];
export type Target = {
  id: string;
  label: string;
  version: string;
  workId?: string;
  generationId?: string;
  box: Quad;
  card: boolean;
  parentId?: string;
  container?: 'frame' | 'group';
  backdrop?: boolean;
  capture?: () => Promise<string | undefined>;
};
export type Scene = {
  targets: Map<string, Target>;
  hit: (point: Point) => string[];
  toView: (point: Point) => Point;
  toCanvas: (point: Point) => Point;
};

export type Frame = { id: string; hash?: string };

export type Draft = CanvasAnnotation & {
  versions: string[];
  /** Only fingerprints survive a reload. Pixels belong to this tab's in-memory draft. */
  frames?: Frame[];
  /** Corners in canvas units, keyed by the order of elementIds. Only for canvas regions. */
  placements?: Point[][];
};

export function rectangle(a: Point, b: Point): Quad {
  const x = Math.min(a[0], b[0]);
  const y = Math.min(a[1], b[1]);
  const maxX = Math.max(a[0], b[0]);
  const maxY = Math.max(a[1], b[1]);

  return [[x, y], [maxX, y], [maxX, maxY], [x, maxY]];
}

export function bounds(points: Point[]) {
  const xs = points.map(p => p[0]);
  const ys = points.map(p => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);

  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

function basis([a, b, , d]: Quad) {
  return { x: a[0], y: a[1], ux: b[0] - a[0], uy: b[1] - a[1], vx: d[0] - a[0], vy: d[1] - a[1] };
}

export function project(box: Quad, [u, v]: Point): Point {
  const { x, y, ux, uy, vx, vy } = basis(box);

  return [x + ux * u + vx * v, y + uy * u + vy * v];
}

export function local(box: Quad, p: Point): Point {
  const { x, y, ux, uy, vx, vy } = basis(box);
  const det = ux * vy - uy * vx;

  return [((p[0] - x) * vy - (p[1] - y) * vx) / det, ((p[1] - y) * ux - (p[0] - x) * uy) / det];
}

// Separate convex quadrilaterals along the normals of both sets of edges.
export function intersects(a: Point[], b: Quad): boolean {
  for (const polygon of [a, b]) {
    for (let i = 0; i < polygon.length; ++i) {
      const p = polygon[i];
      const q = polygon[(i + 1) % polygon.length];
      const dot = ([x, y]: Point) => x * (p[1] - q[1]) + y * (q[0] - p[0]);
      const left = a.map(dot);
      const right = b.map(dot);

      if (Math.min(...left) > Math.max(...right) || Math.max(...left) < Math.min(...right)) { return false; }
    }
  }

  return true;
}

export function contains(item: Target, points: Point[]): boolean {
  return points.every(p => local(item.box, p).every(n => n >= 0 && n <= 1));
}

function resolve(scene: Scene, points: Point[]): { target?: Target; items: Target[] } {
  if (points.length > 1) {
    // Objects that enclose the whole gesture (frames, background images) must
    // not swallow a selection spanning their contents, even if hit at its center.
    const items = Array.from(scene.targets.values()).filter(item =>
      intersects(points, item.box) && !contains(item, points));

    if (items.length) { return { items }; }
  }
  const box = bounds(points);
  const center: Point = [box.x + box.width / 2, box.y + box.height / 2];
  const target = scene.hit(center).map(id => scene.targets.get(id)).find(item => item && contains(item, points));

  return { target, items: [] };
}

export function anchor(scene: Scene, points: Point[], id: string, text: string): Draft {
  const { target, items } = resolve(scene, points);

  if (target) {
    return { id, text, space: 'element', elementIds: [target.id], versions: [target.version],
      label: target.label, workId: target.workId, generationId: target.generationId,
      points: points.map(p => local(target.box, p)) };
  }

  return { id, text, space: 'canvas', points: points.map(scene.toCanvas),
    elementIds: items.map(item => item.id), versions: items.map(item => item.version),
    placements: items.map(item => item.box.map(scene.toCanvas)) };
}

export function positions(scene: Scene, note: CanvasAnnotation): Point[] {
  if (note.space === 'canvas') { return note.points.map(scene.toView); }
  const item = scene.targets.get(note.elementIds[0]);

  return item ? note.points.map(p => project(item.box, p)) : [];
}

export function changed(scene: Scene, note: Draft): boolean {
  if (note.elementIds.some((id, index) => scene.targets.get(id)?.version !== note.versions[index])) { return true; }
  if (note.space === 'element') { return false; }
  const points = positions(scene, note);
  const { target, items } = resolve(scene, points);

  if (target || items.length !== note.elementIds.length) { return true; }

  // Ignore subpixel projection noise but catch moves, swaps and changes in
  // orientation even when the same IDs are still inside the selection.
  return items.some(item => {
    const previous = note.placements?.[note.elementIds.indexOf(item.id)];

    return !previous || item.box.some((point, index) => {
      const [x, y] = scene.toCanvas(point);
      const old = previous[index];

      return !old || Math.hypot(x - old[0], y - old[1]) > 0.5;
    });
  });
}
