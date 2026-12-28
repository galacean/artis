// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { ArtisItemType, type ItemSchema } from '@galacean/artis';
import type { CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import { WorkspaceCanvasSession } from './workspace-canvas-session';

vi.mock('./collaboration-connection', () => ({
  CollaborationConnection: class {
    waitForIdle = vi.fn(async () => {});
    destroy = vi.fn();
  },
}));

describe('WorkspaceCanvasSession captures', () => {
  function setup() {
    const snapshot: CanvasSnapshot = {
      protocolVersion: 1, canvasRevision: 4, snapshotId: 'live-layout',
      capturedAt: '2026-12-13T00:00:00Z',
      document: { elements: [
        { id: 'title', type: 'richtext', parentId: 'poster', zIndex: 0, visible: true, locked: false, properties: { height: 48 } },
        { id: 'poster', type: 'group', childrenIds: ['title'], visible: true, locked: false, properties: {} },
      ] },
      selection: { selectedIds: [] }, viewport: { zoom: 1, x: 0, y: 0 },
      capabilities: { commands: [], readOnly: false, maxCommands: 1 },
    };
    const saved = {
      protocolVersion: 1 as const, projectId: 'project-1', exists: true, version: 2, contentHash: 'a'.repeat(64),
      items: [],
    };
    const getSnapshot = vi.fn(async () => snapshot);
    const items: ItemSchema[] = [
      { id: 'title', type: ArtisItemType.RICH_TEXT, property: { text: 'Title', height: 48 } },
      { id: 'poster', type: ArtisItemType.GROUP, property: { children: ['title'] } },
    ];
    const getCanvas = vi.fn(async () => saved);
    const session = new WorkspaceCanvasSession({
      projectId: 'project-1', url: 'http://localhost', client: { getCanvas },
      getItems: () => items, getSnapshot, onStatus: vi.fn(), onError: vi.fn(), onSnapshot: vi.fn(), onConnection: vi.fn(), onHistory: vi.fn(),
    });

    return { session, saved, snapshot, getSnapshot, getCanvas, items };
  }

  it('keeps the committed version/hash while using the same live snapshot as render checks', async () => {
    const { session, saved, snapshot, getSnapshot } = setup();

    try {
      const capture = await session.captureForRun();

      expect(getSnapshot).toHaveBeenCalledWith();
      expect(capture).toEqual({ snapshot, canvasRevision: 4, canvasVersion: 2, contentHash: saved.contentHash });
    } finally {
      session.dispose();
    }
  });

  it('uses the live hierarchy for the proposal receipt and keeps the persisted items and conflict base separate', async () => {
    const { session, saved, snapshot, getSnapshot, getCanvas, items } = setup();

    try {
      await session.beginProposal();
      const capture = await session.captureForProposal();

      expect(getSnapshot).toHaveBeenCalledWith();
      expect(capture.snapshot).toEqual(snapshot);
      expect(capture.items).toEqual(items);
      expect(capture.items[0]).not.toHaveProperty('parentId');
      expect(getCanvas).toHaveBeenCalledTimes(1);
      expect(capture.expectedVersion).toBe(saved.version);
      expect(capture.expectedHash).toBe(saved.contentHash);
    } finally {
      session.dispose();
    }
  });
});
