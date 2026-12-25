import type { Artis } from '@galacean/artis';
import type { AnnotationSurface, AnnotationSurfaceHit, ViewerAnnotations } from '@galacean/artis-app-client/renderer';

export interface AnnotationHost {
  artis(): Artis | undefined;
  annotations(itemId: string): ViewerAnnotations;
}

type Labels = { color: string; size: string; bold: string; align: string; left: string; center: string; right: string };

// Runs only in an isolated, published preview. Keep object identity and style
// restoration inside that frame. No selectors or executable code cross the port.
export const annotationReceiver = `<script>
(() => {
  const targets = new Map();
  const styles = new WeakMap();
  const identity = element => {
    if (element.id && document.getElementById(element.id) === element) return '#' + element.id;
    const path = [];
    for (let node = element; node && node !== document.body; node = node.parentElement) {
      path.unshift(node.localName + ':' + Array.prototype.indexOf.call(node.parentElement.children, node));
    }
    return path.join('/');
  };
  window.addEventListener('message', event => {
    if (event.source !== parent || event.data?.type !== 'artis.ui.annotation') return;
    const {point, id, field, value, phase} = event.data;
    const port = event.ports[0];
    if (port) {
      try {
        const node = document.elementFromPoint(point[0] * innerWidth, point[1] * innerHeight)
          ?.closest('button,a,h1,h2,h3,h4,h5,h6,p,label,li,span,[role="button"]');
        if (!node) return port.postMessage(null);
        const id = identity(node);
        const box = node.getBoundingClientRect();
        const css = getComputedStyle(node);
        const x = Math.max(0, box.left), y = Math.max(0, box.top);
        const rect = [x/innerWidth, y/innerHeight, (Math.min(innerWidth, box.right)-x)/innerWidth,
          (Math.min(innerHeight, box.bottom)-y)/innerHeight];
        if (targets.size >= 64) targets.delete(targets.keys().next().value);
        targets.set(id, node);
        port.postMessage({id, rect, tag:node.localName, label:node.innerText.trim().replace(/\\s+/g,' ').slice(0,120),
          color:css.color, size:parseFloat(css.fontSize), bold:Number(css.fontWeight) >= 600, align:css.textAlign === 'start' ? (css.direction === 'rtl' ? 'right' : 'left') : css.textAlign});
      } finally { port.close(); }
      return;
    }
    const node = targets.get(id);
    if (!node?.isConnected || !['color','font-size','font-weight','text-align'].includes(field)) return;
    let original = styles.get(node);
    if (!original) { original = new Map(); styles.set(node, original); }
    if (phase !== 'preview') {
      const saved = original.get(field);
      if (saved) node.style.setProperty(field, ...saved);
      original.delete(field);
      return;
    }
    if (!original.has(field)) original.set(field, [node.style.getPropertyValue(field), node.style.getPropertyPriority(field)]);
    const next = field === 'font-size' ? value + 'px' : field === 'font-weight' ? value ? '700' : '400' : value;
    node.style.setProperty(field, next, 'important');
  });
})();
</script>`;

export function designSurface(getWindow: () => Window | null | undefined, labels: Labels, version: string): AnnotationSurface {
  const type = 'artis.ui.annotation';

  return { id: 'ui-design.html', async hitTest(point, signal) {
    const target = getWindow();

    if (!target || signal.aborted) { return; }
    const { port1, port2 } = new MessageChannel();
    const data = await new Promise<Record<string, unknown> | undefined>(resolve => {
      signal.addEventListener('abort', () => resolve(undefined), { once: true });
      port1.onmessage = (event: MessageEvent<Record<string, unknown>>) => resolve(event.data);
      target.postMessage({ type, point }, '*', [port2]);
    }).finally(() => port1.close());

    if (!data || signal.aborted || target !== getWindow()) { return; }
    const { id, rect, tag, label, color, size, bold, align } = data;

    if (typeof id !== 'string' || typeof tag !== 'string' || typeof label !== 'string' || !Array.isArray(rect) ||
      rect.length !== 4 || !rect.every(Number.isFinite) || typeof size !== 'number' || typeof bold !== 'boolean') { return; }
    const controls: NonNullable<AnnotationSurfaceHit['controls']> = [];
    const hit: AnnotationSurfaceHit = {
      id, label: label || tag, role: tag, version, rect: [rect[0], rect[1], rect[2], rect[3]],
      controls,
      applyControl(field, value, phase) {
        if (target === getWindow()) { target.postMessage({ type, id, field, value, phase }, '*'); }
      },
    };
    const rgb = typeof color === 'string' ? /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color) : null;

    if (rgb !== null) {
      controls.push({ id: 'color', type: 'color', label: labels.color, reference: 'color',
        currentValue: '#' + rgb.slice(1).map(n => Number(n).toString(16).padStart(2, '0')).join('') });
    }
    if (size >= 6 && size <= 160) {
      controls.push({ id: 'font-size', type: 'range', label: labels.size + ' (px)', min: 6, max: 160, step: 1, currentValue: size });
    }
    controls.push({ id: 'font-weight', type: 'toggle', label: labels.bold, currentValue: bold });
    if (typeof align === 'string' && ['left', 'right', 'center'].includes(align)) {
      controls.push({ id: 'text-align', type: 'select', label: labels.align,
        currentValue: align,
        options: (['left', 'center', 'right'] as const).map(value => ({ value, label: labels[value] })) });
    }

    return hit;
  } };
}
