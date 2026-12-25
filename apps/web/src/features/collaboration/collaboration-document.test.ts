import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CollaborationDocument, COMMITTED_ORIGIN, REMOTE_ORIGIN } from './collaboration-document';
import type { SharedItem } from './collaboration-document';

const item: SharedItem = { id: 'node-1', type: 'text', property: { text: 'Hello', position: [100, 100], color: [0, 0, 0, 1] } };

function sync (from: CollaborationDocument, to: CollaborationDocument): void {
  Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc), REMOTE_ORIGIN);
}

describe('Artis collaboration document', () => {
  it('keeps metadata, extension and stacking order when unrelated properties change', () => {
    const a = new CollaborationDocument(); const b = new CollaborationDocument();
    const items = [{ ...item, name: 'keep name', extension: { ui: { revision: 7 } } }, { ...item, id: 'alphabetically-first', type: 'card', property: { cardType: 'custom', html: '<p>keep</p>' } }];

    a.capture([], items); sync(a, b);
    expect(b.items()).toEqual(items);
    const before = b.items();

    b.capture(before, [{ ...before[0], property: { ...before[0].property, text: 'changed' } }, before[1]]); sync(b, a);
    expect(a.items()[0]).toMatchObject({ name: 'keep name', extension: { ui: { revision: 7 } } });
    expect(a.items().map(value => value.id)).toEqual(items.map(value => value.id));
    a.destroy(); b.destroy();
  });

  it('tracks the initiating client committed Agent delta while peers treat it as remote', () => {
    const owner = new CollaborationDocument(); const peer = new CollaborationDocument(); const server = new CollaborationDocument();

    owner.add(item); sync(owner, peer); sync(owner, server); owner.undo.clear(); peer.undo.clear();
    server.patch(item.id, { text: 'Agent commit' });
    const delta = Y.encodeStateAsUpdate(server.doc, Y.encodeStateVector(owner.doc));

    Y.applyUpdate(owner.doc, delta, COMMITTED_ORIGIN); Y.applyUpdate(peer.doc, delta, REMOTE_ORIGIN);
    expect(owner.undo.canUndo()).toBe(true); expect(peer.undo.canUndo()).toBe(false);
    owner.undo.undo(); sync(owner, peer);
    expect(peer.items()[0].property.text).toBe('Hello');
    owner.destroy(); peer.destroy(); server.destroy();
  });
  it('merges concurrent movement and text edits on the same node', () => {
    const a = new CollaborationDocument(); const b = new CollaborationDocument();

    a.add(item); sync(a, b);
    a.patch(item.id, { position: [250, 300] });
    b.patch(item.id, { text: 'Edited by B' });
    sync(a, b); sync(b, a);
    expect(a.items()).toEqual(b.items());
    expect(a.items()[0].property).toMatchObject({ position: [250, 300], text: 'Edited by B' });
    a.destroy(); b.destroy();
  });

  it('captures only locally changed fields, preserving an arriving remote edit', () => {
    const a = new CollaborationDocument(); const b = new CollaborationDocument();

    a.add(item); sync(a, b);
    const before = a.items();

    b.patch(item.id, { text: 'Remote text' }); sync(b, a);
    a.capture(before, [{ ...before[0], property: { ...before[0].property, position: [400, 500] } }]);
    sync(a, b);
    expect(b.items()[0].property).toMatchObject({ position: [400, 500], text: 'Remote text' });
    a.destroy(); b.destroy();
  });

  it('undoes only this client changes while retaining collaborator changes', () => {
    const a = new CollaborationDocument(); const b = new CollaborationDocument();

    a.add(item); sync(a, b); a.undo.clear();
    a.patch(item.id, { position: [300, 300] });
    b.patch(item.id, { text: 'B remains' });
    sync(a, b); sync(b, a);
    a.undo.undo(); sync(a, b);
    expect(b.items()[0].property).toMatchObject({ position: [100, 100], text: 'B remains' });
    a.undo.redo(); sync(a, b);
    expect(b.items()[0].property).toMatchObject({ position: [300, 300], text: 'B remains' });
    a.destroy(); b.destroy();
  });

  it('does not resurrect a remote deletion from a stale local scene capture', () => {
    const a = new CollaborationDocument(); const b = new CollaborationDocument();

    a.add(item); sync(a, b);
    const before = a.items();

    b.remove(item.id); sync(b, a);
    a.capture(before, [{ ...item, property: { ...item.property, text: 'stale' } }]);
    sync(a, b);
    expect(a.items()).toEqual([]); expect(b.items()).toEqual([]);
    a.destroy(); b.destroy();
  });

  it('converges same-field competition and repeated update delivery without duplicate nodes', () => {
    const a = new CollaborationDocument(); const b = new CollaborationDocument();

    a.add(item); sync(a, b);
    a.patch(item.id, { text: 'A' }); b.patch(item.id, { text: 'B' });
    sync(a, b); sync(b, a); sync(a, b); sync(b, a);
    expect(a.items()).toEqual(b.items()); expect(a.items()).toHaveLength(1);
    a.destroy(); b.destroy();
  });

  it('coalesces concurrent delivery of the same artifact identity into one node', () => {
    const a = new CollaborationDocument(); const b = new CollaborationDocument();
    const artifact = { ...item, id: 'ui-artifact-shared-result', extension: { uiDesign: { artifactId: 'shared-result', revision: 1 } } };

    a.add(artifact); b.add(artifact); sync(a, b); sync(b, a);
    expect(a.items()).toEqual(b.items()); expect(a.items()).toHaveLength(1);
    expect(a.items()[0].extension).toEqual(artifact.extension);
    a.destroy(); b.destroy();
  });
});
