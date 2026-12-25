import type { CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';

/** Command constraints shared by the model summary and the native session contract. */
export function canvasCommandContract (capabilities: CanvasSnapshot['capabilities']) {
  const policy = capabilities.resourceUrlPolicy;

  return {
    commands: capabilities.commands,
    atomicCommands: capabilities.atomicCommands,
    readOnly: capabilities.readOnly,
    maxCommands: capabilities.maxCommands,
    resourceUrlPolicy: policy && { allowedDomains: policy.allowedDomains },
  };
}

/** Only these fields participate in turn deltas. Tools still read the original snapshot. */
export function createCanvasContextSummary (snapshot: CanvasSnapshot) {
  const { selection, viewport, canvas, history, capabilities, document } = snapshot;
  const background = canvas?.background;

  return {
    canvasRevision: snapshot.canvasRevision,
    snapshotId: snapshot.snapshotId,
    selection: {
      selectedIds: selection.selectedIds,
      referencedIds: selection.referencedIds,
      preselectedId: selection.preselectedId,
      focusedGroupId: selection.focusedGroupId,
      effectsEditRootId: selection.effectsEditRootId,
    },
    viewport: { zoom: viewport.zoom, x: viewport.x, y: viewport.y },
    canvas: canvas && {
      readOnly: canvas.readOnly,
      playing: canvas.playing,
      // A running scene clock advances even on an empty canvas. Paused seeks are meaningful.
      ...(canvas.playing === true ? {} : { currentTime: canvas.currentTime }),
      background: background && {
        type: background.type,
        // The bridge supplies a color string. Keep arbitrary renderer objects behind tool reads.
        value: typeof background.value === 'object' ? undefined : background.value,
      },
    },
    history: history && { canUndo: history.canUndo, canRedo: history.canRedo },
    capabilities: canvasCommandContract(capabilities),
    document: {
      visibleElementCount: document.elements.length,
      totalElementCount: document.totalElementCount,
      truncated: document.truncated ?? false,
    },
  };
}
