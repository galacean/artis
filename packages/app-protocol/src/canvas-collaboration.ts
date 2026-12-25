import * as Y from 'yjs';

/** Elements and properties shared in the collaborative canvas by ID. */
export type SharedCanvasItem = { id: string; type: string; property: Record<string, unknown>; [key: string]: unknown };
const META = 'field:';

function same (a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Read canvas elements in order from the Yjs documentation; throw an exception on encountering invalid nodes. */
export function readSharedCanvas (doc: Y.Doc): SharedCanvasItem[] {
  return [...doc.getMap<Y.Map<unknown>>('nodes').entries()].map(([id, node]) => {
    if (!(node instanceof Y.Map) || !(node.get('property') instanceof Y.Map) || typeof node.get('type') !== 'string') {
      throw new Error('Invalid shared canvas node.');
    }
    const fields = Object.fromEntries([...node.entries()].filter(([key]) => key.startsWith(META)).map(([key, value]) => [key.slice(META.length), value]));

    return { item: { ...fields, id, type: node.get('type') as string, property: (node.get('property') as Y.Map<unknown>).toJSON() }, order: Number(node.get('order') ?? 0) };
  }).sort((a, b) => a.order - b.order || (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0)).map(value => value.item);
}

/** Write shared canvas elements in the specified order. Nodes with the same ID will overwrite existing nodes. */
export function insertSharedCanvasItem (doc: Y.Doc, item: SharedCanvasItem, order: number): void {
  const node = new Y.Map<unknown>(); const property = new Y.Map<unknown>();

  node.set('type', item.type); node.set('property', property); node.set('order', order);
  for (const [key, value] of Object.entries(item)) {
    if (key !== 'id' && key !== 'type' && key !== 'property' && value !== undefined) {
      node.set(META + key, structuredClone(value));
    }
  }
  for (const [key, value] of Object.entries(item.property)) {
    if (value !== undefined) {
      property.set(key, structuredClone(value));
    }
  }
  doc.getMap<Y.Map<unknown>>('nodes').set(item.id, node);
}

/** Write local before/after differences to the shared canvas while preserving fields changed only remotely. */
export function captureSharedCanvas (doc: Y.Doc, beforeItems: SharedCanvasItem[], afterItems: SharedCanvasItem[], origin: unknown): void {
  const nodes = doc.getMap<Y.Map<unknown>>('nodes');
  const before = new Map(beforeItems.map(item => [item.id, item]));
  const after = new Map(afterItems.map(item => [item.id, item]));
  const commonBefore = beforeItems.filter(item => after.has(item.id)).map(item => item.id);
  const commonAfter = afterItems.filter(item => before.has(item.id)).map(item => item.id);
  const reordered = !same(commonBefore, commonAfter);

  doc.transact(() => {
    for (const id of before.keys()) {
      if (!after.has(id)) {
        nodes.delete(id);
      }
    }
    for (let index = 0; index < afterItems.length; index++) {
      const item = afterItems[index]; const previous = before.get(item.id);

      if (!previous) {
        if (!nodes.has(item.id)) {
          const prior = index > 0 ? nodes.get(afterItems[index - 1].id) : undefined;
          const next = afterItems.slice(index + 1).map(value => nodes.get(value.id)).find(Boolean);
          const left = prior ? Number(prior.get('order') ?? 0) : next ? Number(next.get('order') ?? 0) - 2048 : -1024;
          const right = next ? Number(next.get('order') ?? left + 2048) : left + 2048;

          insertSharedCanvasItem(doc, item, reordered ? index * 1024 : (left + right) / 2);
        }
        continue;
      }
      const node = nodes.get(item.id);

      if (!node) {
        continue;
      } // An arriving deletion wins over a stale scene edit.
      if (reordered) {
        node.set('order', index * 1024);
      }
      if (previous.type !== item.type) {
        node.set('type', item.type);
      }
      const property = node.get('property') as Y.Map<unknown>;

      for (const key of new Set([...Object.keys(previous.property), ...Object.keys(item.property)])) {
        if (!same(previous.property[key], item.property[key])) {
          if (item.property[key] === undefined) {
            property.delete(key);
          } else {
            property.set(key, structuredClone(item.property[key]));
          }
        }
      }
      for (const key of new Set([...Object.keys(previous), ...Object.keys(item)])) {
        if (key === 'id' || key === 'type' || key === 'property' || same(previous[key], item[key])) {
          continue;
        }
        if (item[key] === undefined) {
          node.delete(META + key);
        } else {
          node.set(META + key, structuredClone(item[key]));
        }
      }
    }
  }, origin);
}
