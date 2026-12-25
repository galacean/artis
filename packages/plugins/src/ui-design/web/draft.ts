import type { ChatMessageRecord } from '@galacean/artis-app-protocol';
import { decodeDesignEvent } from '../events.js';
import type { UIArtifactSummary } from '../protocol.js';

/** Extract the canvas interface design workflow draft from the message event summary. */
export type CanvasUIDraft = {
  workflowId: string;
  draftRevision: number;
  lastChunkIndex: number;
  phase: 'streaming' | 'paused' | 'complete' | 'error' | 'canceled';
  artifact?: UIArtifactSummary;
  logicalViewport?: { width: number; height: number };
}

/** Summarize the drafts and final states of the design workflows from the chat message events, including complete, error, and canceled. */
export function findCanvasUIDrafts (messages: ChatMessageRecord[], previous: CanvasUIDraft[] = [], discardedWorkflowIds: string[] = []): CanvasUIDraft[] {
  const drafts = new Map<string, CanvasUIDraft>();
  const previousByWorkflow = new Map(previous.map(draft => [draft.workflowId, draft]));
  const discarded = new Set(discardedWorkflowIds);

  for (const message of [...messages].sort((left, right) => left.position - right.position)) {
    for (const event of [...message.events].sort((left, right) => left.eventId - right.eventId)) {
      if (event.type !== 'agent') {
        continue;
      }
      const payload = decodeDesignEvent(event.payload);

      if (payload.type === 'ui_draft') {
        drafts.set(payload.workflowId, {
          workflowId: payload.workflowId,
          draftRevision: payload.draftRevision,
          lastChunkIndex: payload.lastChunkIndex,
          phase: payload.phase,
        });
      } else if (payload.type === 'ui_artifact') {
        const draft = drafts.get(payload.workflowId);

        if (draft || payload.logicalViewport) {
          drafts.set(payload.workflowId, {
            workflowId: payload.workflowId,
            draftRevision: draft?.draftRevision ?? 0,
            lastChunkIndex: draft?.lastChunkIndex ?? -1,
            phase: 'complete',
            artifact: payload.artifact,
            logicalViewport: payload.logicalViewport,
          });
        }
      } else if (payload.type === 'ui_workflow') {
        const draft = drafts.get(payload.workflowId);

        if (draft) {
          const phase = payload.status === 'paused'
            ? 'paused'
            : payload.status === 'running'
              ? 'streaming'
              : payload.status === 'failed' || payload.status === 'canceled'
                ? 'canceled'
                : 'complete';

          drafts.set(payload.workflowId, { ...draft, phase });
        }
      }
    }
  }

  const current = [...drafts.values()].map(draft => {
    if (discarded.has(draft.workflowId)) {
      return { ...draft, phase: 'canceled' as const };
    }
    const prior = previousByWorkflow.get(draft.workflowId);

    return prior && sameCanvasUIDraft(draft, prior) ? prior : draft;
  });

  if (current.length === previous.length && current.every((draft, index) => draft === previous[index])) {
    return previous;
  }

  return current;
}

/** Search for the latest interface design workflow draft state from chat message events. */
export function findLatestCanvasUIDraft (messages: ChatMessageRecord[], previous?: CanvasUIDraft): CanvasUIDraft | undefined {
  const drafts = findCanvasUIDrafts(messages, previous ? [previous] : []);
  const latestWorkflowId = drafts.at(-1)?.workflowId;

  return latestWorkflowId ? drafts.find(draft => draft.workflowId === latestWorkflowId) : undefined;
}

function sameCanvasUIDraft (left: CanvasUIDraft, right: CanvasUIDraft): boolean {
  return left.workflowId === right.workflowId &&
    left.draftRevision === right.draftRevision &&
    left.lastChunkIndex === right.lastChunkIndex &&
    left.phase === right.phase &&
    left.logicalViewport?.width === right.logicalViewport?.width &&
    left.logicalViewport?.height === right.logicalViewport?.height &&
    left.artifact?.id === right.artifact?.id &&
    left.artifact?.revision === right.artifact?.revision &&
    left.artifact?.contentHash === right.artifact?.contentHash &&
    left.artifact?.kind === right.artifact?.kind &&
    left.artifact?.renderer === right.artifact?.renderer &&
    left.artifact?.title === right.artifact?.title;
}
