import * as Y from 'yjs';
import { captureSharedCanvas, insertSharedCanvasItem, readSharedCanvas } from '@galacean/artis-app-protocol';
import type { SharedCanvasItem } from '@galacean/artis-app-protocol';

export type SharedItem = SharedCanvasItem;

export const ARTIS_ORIGIN = Symbol('artis-local');
export const EDITOR_ORIGIN = Symbol('editor-local');
export const REMOTE_ORIGIN = Symbol('remote');
export const COMMITTED_ORIGIN = Symbol('own-committed-agent');

function equal (a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Explicit persisted fields: render caches, viewport and selection stay local. */
export function sharedItem (value: SharedItem): SharedItem {
  return structuredClone(value);
}

/** Field maps merge independent edits; a deleted node is never recreated by a stale capture. */
export class CollaborationDocument {
  readonly nodes: Y.Map<Y.Map<unknown>>;
  readonly undo: Y.UndoManager;

  constructor (readonly doc = new Y.Doc()) {
    this.nodes = doc.getMap('nodes');
    this.undo = new Y.UndoManager(this.nodes, {
      trackedOrigins: new Set([ARTIS_ORIGIN, EDITOR_ORIGIN, COMMITTED_ORIGIN]), captureTimeout: 500,
    });
  }

  items (): SharedItem[] {
    return readSharedCanvas(this.doc);
  }

  add (item: SharedItem): void {
    this.undo.stopCapturing();
    this.doc.transact(() => this.insert(sharedItem(item)), EDITOR_ORIGIN);
    this.undo.stopCapturing();
  }

  patch (id: string, patch: Record<string, unknown>): void {
    const node = this.nodes.get(id);

    if (!node) {
      return;
    }
    this.doc.transact(() => {
      const property = node.get('property') as Y.Map<unknown>;

      for (const [key, value] of Object.entries(patch)) {
        if (value !== undefined && !equal(property.get(key), value)) {
          property.set(key, structuredClone(value));
        }
      }
    }, EDITOR_ORIGIN);
  }

  remove (id: string): void {
    this.undo.stopCapturing();
    this.doc.transact(() => this.nodes.delete(id), EDITOR_ORIGIN);
    this.undo.stopCapturing();
  }

  capture (beforeItems: SharedItem[], afterItems: SharedItem[]): void {
    captureSharedCanvas(this.doc, beforeItems, afterItems, ARTIS_ORIGIN);
  }

  private insert (item: SharedItem): void {
    const orders = [...this.nodes.values()].map(node => Number(node.get('order') ?? 0));

    insertSharedCanvasItem(this.doc, item, orders.length ? Math.max(...orders) + 1024 : 0);
  }

  destroy (): void {
    this.undo.destroy();
    this.doc.destroy();
  }
}

export function encodeUpdate (update: Uint8Array): string {
  return btoa(Array.from(update, byte => String.fromCharCode(byte)).join(''));
}

export function decodeUpdate (update: string): Uint8Array {
  return Uint8Array.from(atob(update), char => char.charCodeAt(0));
}
