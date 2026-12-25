import type { AgentRunEventPayload } from '@galacean/artis-app-protocol';
import type { UIArtifactSummary } from '../protocol.js';
import { decodeDesignEvent } from '../events.js';

/** Display the progress, draft, or published work block of the work flow in the conversation. */
export type DesignBlock =
  | { id: string; type: 'ui-workflow'; workflowId: string; status: 'running' | 'paused' | 'completed' | 'failed' | 'canceled'; stage: string; progress: number }
  | { id: string; type: 'ui-draft'; workflowId: string; draftRevision: number; lastChunkIndex: number; phase: 'streaming' | 'paused' | 'complete' | 'error' }
  | { id: string; type: 'ui-artifact'; workflowId: string; artifact: UIArtifactSummary; logicalViewport: { width: number; height: number }; status: 'planned' | 'attached' | 'attach-failed' };

/** Convert plugin events to chat blocks. The draft flow reuses the same block, while published versions display a separate block. */
export function designChatBlock(event: Extract<AgentRunEventPayload, { type: 'plugin' }>): DesignBlock | undefined {
  const payload = decodeDesignEvent(event);

  switch (payload.type) {
    case 'ui_workflow':
      return {
        id: `ui-workflow-${payload.workflowId}`, type: 'ui-workflow', workflowId: payload.workflowId,
        status: payload.status, stage: payload.stage, progress: payload.progress,
      };
    case 'ui_draft':
      return {
        id: `ui-draft-${payload.workflowId}`, type: 'ui-draft', workflowId: payload.workflowId,
        draftRevision: payload.draftRevision, lastChunkIndex: payload.lastChunkIndex, phase: payload.phase,
      };
    case 'ui_artifact':
      return {
        id: `ui-artifact-${payload.artifact.id}@${payload.artifact.revision}`, type: 'ui-artifact',
        workflowId: payload.workflowId, artifact: payload.artifact, status: payload.status,
        logicalViewport: payload.logicalViewport ?? { width: 1280, height: 800 },
      };
  }
}

/** Filter chat blocks for the current round; collapse progress only when the corresponding work is published. */
export function visibleDesignBlocks<T extends { type: string }>(blocks: T[]): T[] {
  const published = new Set<string>();
  const complete = new Set<string>();

  for (const block of blocks) {
    if ('workflowId' in block && typeof block.workflowId === 'string') {
      if (block.type === 'ui-artifact') { published.add(block.workflowId); }
      if (block.type === 'ui-workflow' && 'status' in block && block.status === 'completed') { complete.add(block.workflowId); }
    }
  }

  return blocks.filter(block =>
    (block.type !== 'ui-workflow' && block.type !== 'ui-draft') || !('workflowId' in block) ||
    typeof block.workflowId !== 'string' || !complete.has(block.workflowId) || !published.has(block.workflowId),
  );
}
