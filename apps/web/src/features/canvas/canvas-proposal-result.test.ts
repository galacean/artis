import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, parseCanvasCommandResult } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasCommandResult, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import { resultForCanvasCapture } from './canvas-proposal-result';
import type { CanvasProposalCapture } from './canvas-session';

function snapshot (revision: number, text: string, extra = false): CanvasSnapshot {
  return {
    protocolVersion: PROTOCOL_VERSION,
    canvasRevision: revision,
    snapshotId: `snapshot-${revision}`,
    capturedAt: '2026-10-08T00:00:00.000Z',
    document: { elements: [
      { id: 'title', type: 'text', visible: true, locked: false, properties: { text } },
      ...(extra ? [{ id: 'new', type: 'text', visible: true, locked: false, properties: { text: 'User edit' } }] : []),
    ] },
    selection: { selectedIds: [] },
    viewport: { zoom: 1, x: 0, y: 0 },
    capabilities: { commands: [], readOnly: false, maxCommands: 4 },
  };
}

describe('resultForCanvasCapture', () => {
  it('reconciles an atomic receipt with the actual saved revision after another edit', () => {
    const before = snapshot(0, 'Before');
    const receipt: CanvasCommandResult = {
      proposalId: 'plan-1', status: 'applied', previousCanvasRevision: 0, canvasRevision: 1,
      persistent: true, commands: [], affectedElementIds: ['title'], beforeSnapshot: before,
      snapshot: snapshot(1, 'Agent edit'),
      documentDiff: { createdIds: [], deletedIds: [], changedIds: ['title'], incomplete: false },
    };
    const capture: CanvasProposalCapture = {
      snapshot: snapshot(2, 'Agent edit', true), items: [], mutationId: 'same-mutation-on-retry',
      expectedVersion: 1, expectedHash: 'a'.repeat(64),
    };

    const result = resultForCanvasCapture(receipt, capture);

    expect(result).toMatchObject({
      previousCanvasRevision: 0, canvasRevision: 2, snapshot: { snapshotId: 'snapshot-2' },
      documentDiff: { createdIds: ['new'], deletedIds: [], changedIds: ['title'], incomplete: false, includesLaterChanges: true },
    });
    expect(receipt.canvasRevision).toBe(1);
    expect(receipt.documentDiff?.createdIds).toEqual([]);
    expect(parseCanvasCommandResult(result).documentDiff?.includesLaterChanges).toBe(true);
  });

  it('rejects a capture older than the executed command', () => {
    const receipt: CanvasCommandResult = {
      proposalId: 'plan-2', status: 'applied', previousCanvasRevision: 0, canvasRevision: 2,
      commands: [], affectedElementIds: [], snapshot: snapshot(2, 'After'),
    };
    const capture: CanvasProposalCapture = {
      snapshot: snapshot(1, 'Old'), items: [], mutationId: 'old-capture',
      expectedVersion: 1, expectedHash: null,
    };

    expect(() => resultForCanvasCapture(receipt, capture)).toThrow('Canvas capture is older');
  });

});
