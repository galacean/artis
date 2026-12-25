// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import { WorkspaceCanvasSession } from './workspace-canvas-session';

vi.mock('./collaboration-connection', () => ({
  CollaborationConnection: class {
    waitForIdle = vi.fn(async () => {});
    destroy = vi.fn();
  },
}));

describe('WorkspaceCanvasSession Run capture', () => {
  it('keeps the committed version/hash while using the same live snapshot as render checks', async () => {
    const snapshot: CanvasSnapshot = {
      protocolVersion: 1, canvasRevision: 4, snapshotId: 'live-layout',
      capturedAt: '2026-12-13T00:00:00Z',
      document: { elements: [{ id: 'title', type: 'richtext', visible: true, locked: false, properties: { height: 48 } }] },
      selection: { selectedIds: [] }, viewport: { zoom: 1, x: 0, y: 0 },
      capabilities: { commands: [], readOnly: false, maxCommands: 1 },
    };
    const saved = {
      protocolVersion: 1 as const, projectId: 'project-1', exists: true, version: 2, contentHash: 'a'.repeat(64),
      items: [],
    };
    const getSnapshot = vi.fn(async () => snapshot);
    const session = new WorkspaceCanvasSession({
      projectId: 'project-1', url: 'http://localhost', client: { getCanvas: async () => saved },
      getItems: () => [], getSnapshot, onStatus: vi.fn(), onError: vi.fn(), onSnapshot: vi.fn(), onConnection: vi.fn(), onHistory: vi.fn(),
    });

    try {
      const capture = await session.captureForRun();

      expect(getSnapshot).toHaveBeenCalledWith();
      expect(capture).toEqual({ snapshot, canvasRevision: 4, canvasVersion: 2, contentHash: saved.contentHash });
    } finally {
      session.dispose();
    }
  });
});
