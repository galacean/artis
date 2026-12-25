import { parseTailwindV3ClassToken, parseTailwindV3Utility } from '@galacean/design-system/html-style-authoring';
import type { TailwindClassDiff } from '@galacean/design-system/html-style-authoring';

const BREAKPOINTS = { base: '', sm: '小屏及以上', md: '中屏及以上', lg: '大屏及以上', xl: '宽屏及以上', '2xl': '超宽屏及以上' };
const STATES = { default: '', hover: '鼠标悬停时', focus: '获得焦点时', active: '按下时', disabled: '禁用时' };
const GROUPS = {
  padding: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
  margin: ['margin-top', 'margin-right', 'margin-bottom', 'margin-left'],
  'border-radius': ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius'],
};

type StyleValue = { property: string; value: string; scope: string; context: string; order: number }
type StyleChange = Omit<StyleValue, 'value'> & { before?: string; after?: string }

/** Compare complete declarations so splitting a shorthand does not report unchanged sides. */
export function summarizeStyleChanges (diff: TailwindClassDiff, config?: unknown): StyleChange[] {
  const read = (className: string) => {
    const result = new Map<string, StyleValue>();

    className.split(/\s+/).forEach((token, order) => {
      const descriptor = parseTailwindV3ClassToken(token);

      if (descriptor.variants.some(variant => !(variant in BREAKPOINTS) && !(variant in STATES))) {
        return;
      }
      const context = `${descriptor.breakpoint}:${descriptor.state}`;
      const scope = [BREAKPOINTS[descriptor.breakpoint], STATES[descriptor.state]].filter(Boolean).join(' · ');

      for (const { property, value } of parseTailwindV3Utility(descriptor.utilityToken, config)) {
        if (!(property in GROUPS)) {
          result.set(`${context}:${property}`, { property, value, context, scope, order });
        }
      }
    });

    return result;
  };
  const before = read(diff.before);
  const after = read(diff.after);
  const changes = new Map<string, StyleChange>();

  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const previous = before.get(key);
    const next = after.get(key);
    const entry = next ?? previous;

    if (entry && previous?.value !== next?.value) {
      changes.set(key, { ...entry, before: previous?.value, after: next?.value });
    }
  }
  for (const context of new Set(Array.from(changes.values(), entry => entry.context))) {
    for (const [property, sides] of Object.entries(GROUPS)) {
      const entries = sides.map(side => changes.get(`${context}:${side}`));
      const first = entries[0];

      if (first && entries.every(entry => entry?.before === first.before && entry?.after === first.after)) {
        sides.forEach(side => changes.delete(`${context}:${side}`));
        changes.set(`${context}:${property}`, { ...first, property, order: Math.max(...entries.map(entry => entry!.order)) });
      }
    }
  }

  return Array.from(changes.values()).sort((left, right) => right.order - left.order);
}
