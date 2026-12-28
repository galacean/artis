import { MAX_NOTE_LENGTH, parseAnnotationSubject, type AnnotationPoint, type AnnotationSubject } from '@galacean/artis-app-protocol';
import type { AnnotationControlSpec, AnnotationRequest, AnnotationSurface, AnnotationSurfaceHit, ViewerAnnotations } from '@galacean/artis-app-client/renderer';

export type Selection = {
  subject: AnnotationSubject;
  controls: AnnotationControlSpec[];
  apply?: AnnotationSurfaceHit['applyControl'];
  alive(): boolean;
};
type Open = (itemId: string, selection: Selection, point: AnnotationPoint, comment: string) => boolean;

export function validValue(spec: AnnotationControlSpec, value: unknown) {
  switch (spec.type) {
    case 'color': return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
    case 'toggle': return typeof value === 'boolean';
    case 'range': return typeof value === 'number' && [value, spec.min, spec.max, spec.step].every(Number.isFinite)
      && spec.step > 0 && spec.min < spec.max && value >= spec.min && value <= spec.max;
    case 'select': return typeof value === 'string' && spec.options.length <= 12 && new Set(spec.options.map(o => o.value)).size === spec.options.length
      && spec.options.every(opt => typeof opt.value === 'string' && opt.value.length <= 256 && opt.label.trim() && opt.label.length <= 80)
      && spec.options.some(opt => opt.value === value);
    default: return false;
  }
}

function selection(surface: AnnotationSurface, hit: AnnotationSurfaceHit, alive: () => boolean): Selection {
  const { controls = [], applyControl, ...data } = hit;
  const subject = parseAnnotationSubject({ ...data, surfaceId: surface.id });
  const ids = new Set<string>();

  if (controls.length > 12 || controls.some(spec => {
    if (ids.has(spec.id)) { return true; }
    ids.add(spec.id);

    return !/^[\w.-]{1,80}$/.test(spec.id) || !spec.label.trim() || spec.label.length > 80 || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(spec.label) ||
      (spec.reference !== undefined && !/^[a-zA-Z0-9_./:@$#-]{1,80}$/.test(spec.reference)) ||
      !validValue(spec, spec.currentValue);
  })) { throw new Error('Invalid annotation controls'); }

  return { subject, controls: structuredClone(controls), apply: applyControl, alive };
}

// A mounted reader owns one surface per item. Its internal IDs never enter
// the Artis item index, even if two documents contain an object called "title".
export class AnnotationSurfaceRegistry {
  private readonly entries = new Map<string, AnnotationSurface>();
  private open?: Open;

  bind(open: Open) {
    this.open = open;

    return () => { if (this.open === open) { this.open = undefined; } };
  }

  has(itemId: string) { return this.entries.has(itemId); }
  clear() { this.entries.clear(); }

  forItem(itemId: string, label: string): ViewerAnnotations {
    return { label, registerSurface: surface => {
      const alive = () => this.entries.get(itemId) === surface;

      this.entries.set(itemId, surface);

      return {
        dispose: () => { if (alive()) { this.entries.delete(itemId); } },
        request: ({ target, point, initialComment = '' }: AnnotationRequest) => {
          if (!alive() || !this.open || typeof initialComment !== 'string' || initialComment.length > MAX_NOTE_LENGTH) { return false; }
          try {
            const selected = selection(surface, target, alive);
            const [x, y, w, h] = selected.subject.rect ?? [0, 0, 1, 1];
            const location: AnnotationPoint = point ?? [x + w / 2, y + h / 2];

            if (location.length !== 2 || !location.every(n => Number.isFinite(n) && n >= 0 && n <= 1)) { return false; }

            return this.open(itemId, selected, [...location], initialComment);
          } catch { return false; }
        },
      };
    } };
  }

  async pick(itemId: string, point: AnnotationPoint, signal: AbortSignal): Promise<Selection | undefined> {
    const surface = this.entries.get(itemId);

    if (!surface || signal.aborted) { return; }
    const alive = () => this.entries.get(itemId) === surface;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    const timer = window.setTimeout(cancel, 350);

    signal.addEventListener('abort', cancel, { once: true });
    try {
      const hit = await Promise.race([
        new Promise<undefined>(resolve => controller.signal.addEventListener('abort', () => resolve(undefined), { once: true })),
        surface.hitTest([...point], controller.signal),
      ]);

      if (hit && alive() && !controller.signal.aborted) { return selection(surface, hit, alive); }
    } catch { /* A failed viewer must not block an ordinary canvas note. */ } finally {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
    }
  }
}
