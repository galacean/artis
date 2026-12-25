import type { HTMLOverlayState } from './types';
/**
 * @internal
 * Each card service has its own DOM, interactions, and high-level synchronization state. It does not share cache across instances.
 */
export function createOverlayState (): HTMLOverlayState {
  return {
    frameElements: new Map(),
    elements: new Map(),
    selectionElements: new Map(),
    contentScaleElements: new Map(),
    contentElements: new Map(),
    contentMountElements: new Map(),
    contentInteractionZones: new Map(),
    contentInteractionZoneCleanups: new Map(),
    contentInteractionResizeCleanups: new Map(),
    contents: new Map(),
    cleanups: new Map(),
    autoHeightCleanups: new Map(),
    autoHeightFrames: new Map(),
    autoHeightModes: new Map(),
    autoHeightInitialHeights: new Map(),
    autoHeightFeedback: new Map(),
    autoHeightSyncStates: new Map(),
    autoHeightStreamPhases: new Map(),
  };
}
