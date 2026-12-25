import { diffCanvasDocuments } from '@galacean/artis-agent-sdk/bridge';
import type { CanvasCommandResult } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasProposalCapture } from './canvas-session';

export function resultForCanvasCapture (receipt: CanvasCommandResult, capture: CanvasProposalCapture): CanvasCommandResult {
  if (capture.snapshot.canvasRevision < receipt.canvasRevision) {
    throw new Error('Canvas capture is older than the command receipt.');
  }

  return {
    ...receipt,
    canvasRevision: capture.snapshot.canvasRevision,
    snapshot: capture.snapshot,
    ...(receipt.beforeSnapshot ? { documentDiff: {
      ...diffCanvasDocuments(receipt.beforeSnapshot, capture.snapshot),
      ...(capture.snapshot.canvasRevision > receipt.canvasRevision ? { includesLaterChanges: true } : {}),
    } } : {}),
  };
}
