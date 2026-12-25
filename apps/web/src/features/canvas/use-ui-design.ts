import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChatMessageRecord } from '@galacean/artis-app-protocol';
import type { UIProjectContextResponse, UIRecoverableWorkflowSummary } from '@galacean/artis-plugins/ui-design/protocol';
import type { createDesignCanvas } from '@galacean/artis-plugins/ui-design/web';
import { usePlugins } from '../../shared/plugins';
import { eventPayload } from '../../shared/extensions';
import { LocalizedError, localizedMessage, useDisplayMessage } from '../../shared/i18n/react';
import { createDesignClient } from '../../shared/api/design-client';
import { extensions } from '../../shared/extensions';
import type { CanvasUIDraft } from './canvas-ui-draft';
import type { ArtisCanvasStatus } from './use-artis-canvas-bridge';

type DesignTarget = Pick<ReturnType<typeof createDesignCanvas>, 'attachUIArtifact' | 'removeUIDraftCard' | 'syncUIDraftPreview'> & { status: ArtisCanvasStatus };

const client = createDesignClient();

export function useUIDesign (projectId: string, conversationId: string, messages: ChatMessageRecord[], canvas: Partial<DesignTarget>, enabled = true, activeRunId?: string) {
  const settings = usePlugins().settings?.records['ui-design'];
  const configRevision = settings?.project?.revision;
  const serviceRevision = settings?.service.revision;
  const [context, setContext] = useState<UIProjectContextResponse>();
  const [recoverableWorkflows, setRecoverableWorkflows] = useState<UIRecoverableWorkflowSummary[]>([]);
  const [discardedWorkflowIds, setDiscardedWorkflowIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useDisplayMessage();
  const { attachUIArtifact, removeUIDraftCard, status: canvasStatus, syncUIDraftPreview } = canvas;
  const loadUIDraft = useCallback(
    (workflowId: string, signal: AbortSignal) => client!.getUIDraftPreview(projectId, workflowId, signal),
    [projectId],
  );
  const loadArtifactRevisions = useCallback(
    (artifactId: string, signal: AbortSignal) => client!.getUIArtifactRevisions(projectId, artifactId, signal),
    [projectId],
  );
  // Privileged actions stop at disable. An in-flight run may still emit draft and final events.
  const previewRuns = useRef(new Set<string>());
  const visibleMessages = useMemo(() => {
    if (enabled) { return messages; }

    return messages.filter(message => message.events.some(event =>
      event.runId === activeRunId || previewRuns.current.has(event.runId)));
  }, [messages, activeRunId, enabled]);

  useEffect(() => {
    if (activeRunId && enabled) { previewRuns.current.add(activeRunId); }
  }, [activeRunId, enabled]);
  const canvasUIDraftsRef = useRef<CanvasUIDraft[]>([]);
  const canvasUIDrafts = useMemo(() => {
    const all = extensions?.design.findCanvasUIDrafts(visibleMessages, canvasUIDraftsRef.current, discardedWorkflowIds) ?? [];

    canvasUIDraftsRef.current = all;

    return all;
  }, [discardedWorkflowIds, visibleMessages]);
  const workflowStatusSignature = useMemo(() => {
    const statuses = new Map<string, string>();

    for (const message of [...messages].sort((left, right) => left.position - right.position)) {
      for (const event of [...message.events].sort((left, right) => left.eventId - right.eventId)) {
        const payload = event.type === 'agent' ? eventPayload(event.payload) : undefined;

        if (payload?.type === 'ui_workflow') {
          statuses.set(payload.workflowId, payload.status);
        }
      }
    }

    return [...statuses].sort(([left], [right]) => left.localeCompare(right)).map(([id, status]) => `${id}:${status}`).join('|');
  }, [messages]);
  const attachedArtifactsRef = useRef(new Set<string>());
  const failedArtifactsRef = useRef(new Set<string>());
  const inFlightAttachmentsRef = useRef(new Map<string, Promise<void>>());
  const removedDraftWorkflowsRef = useRef(new Set<string>());

  useEffect(() => {
    if (!attachUIArtifact || !removeUIDraftCard || !syncUIDraftPreview || canvasUIDrafts.length === 0 || canvasStatus !== 'ready') {
      return;
    }
    const controller = new AbortController();

    void (async () => {
      for (const canvasUIDraft of canvasUIDrafts) {
        if (canvasUIDraft.phase === 'error' || canvasUIDraft.phase === 'canceled') {
          if (!removedDraftWorkflowsRef.current.has(canvasUIDraft.workflowId)) {
            await removeUIDraftCard(canvasUIDraft.workflowId);
            removedDraftWorkflowsRef.current.add(canvasUIDraft.workflowId);
          }

          continue;
        }
        if (!canvasUIDraft.artifact || !canvasUIDraft.logicalViewport) {
          continue;
        }
        const artifactKey = `${canvasUIDraft.workflowId}:${canvasUIDraft.artifact.id}:${canvasUIDraft.artifact.revision}:${canvasUIDraft.artifact.contentHash}`;

        if (attachedArtifactsRef.current.has(artifactKey) || failedArtifactsRef.current.has(artifactKey)) {
          continue;
        }
        let attachment = inFlightAttachmentsRef.current.get(artifactKey);

        if (!attachment) {
          attachment = (async () => {
            let lastError: unknown;

            for (let attempt = 0; attempt < 2; attempt += 1) {
              try {
                await attachUIArtifact(canvasUIDraft.artifact!, canvasUIDraft.logicalViewport!, canvasUIDraft.workflowId);
                attachedArtifactsRef.current.add(artifactKey);
                failedArtifactsRef.current.delete(artifactKey);

                return;
              } catch (caught) {
                lastError = caught;
              }
            }
            failedArtifactsRef.current.add(artifactKey);
            throw lastError;
          })().finally(() => inFlightAttachmentsRef.current.delete(artifactKey));
          inFlightAttachmentsRef.current.set(artifactKey, attachment);
        }
        try {
          await attachment;
        } catch (caught) {
          if (!controller.signal.aborted) {
            setError(caught instanceof Error ? caught : localizedMessage('canvas:useUiDesign.failedToSynchronizePrototypeToCanvas'));
          }
        }
        if (controller.signal.aborted) {
          return;
        }
      }

      const activeDraft = [...canvasUIDrafts].reverse().find(draft => draft.lastChunkIndex >= 0 &&
        (draft.phase === 'streaming' || draft.phase === 'paused') && !draft.artifact);

      if (!activeDraft || (!enabled && activeDraft.phase !== 'streaming')) {
        return;
      }
      const preview = await loadUIDraft(activeDraft.workflowId, controller.signal);

      if (controller.signal.aborted) {
        return;
      }
      if (preview.workflowId !== activeDraft.workflowId || preview.draftCursor < activeDraft.lastChunkIndex) {
        throw new LocalizedError('canvas:useUiDesign.draftPreviewCursorDoesNotMatchCurrent');
      }
      await syncUIDraftPreview(preview);
    })().catch(caught => {
      if (!controller.signal.aborted) {
        setError(caught instanceof Error ? caught : localizedMessage('canvas:useUiDesign.failedToSynchronizePrototypeToCanvas'));
      }
    });

    return () => controller.abort();
  }, [attachUIArtifact, canvasStatus, canvasUIDrafts, enabled, loadUIDraft, removeUIDraftCard, syncUIDraftPreview]);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);

      return;
    }
    const controller = new AbortController();

    setLoading(true);
    setError(undefined);
    void Promise.all([
      client!.getUIProjectContext(projectId, controller.signal),
      client!.getUIRecoverableWorkflows(projectId, conversationId, controller.signal),
    ]).then(([projectContext, recoverable]) => {
      if (controller.signal.aborted) {
        return;
      }
      setContext(projectContext);
      setRecoverableWorkflows(recoverable.workflows);
      setDiscardedWorkflowIds(recoverable.discardedWorkflowIds);
      setLoading(false);
    }).catch(caught => {
      if (!controller.signal.aborted) {
        setError(caught instanceof Error ? caught : localizedMessage('canvas:useUiDesign.unableToReadProjectUiDesignConfiguration'));
        setLoading(false);
      }
    });

    return () => controller.abort();
  }, [conversationId, enabled, projectId, workflowStatusSignature, configRevision, serviceRevision]);

  const abandonWorkflow = useCallback(async (workflowId: string): Promise<void> => {
    try {
      await client!.abandonUIWorkflow(projectId, conversationId, workflowId);
      setRecoverableWorkflows(current => current.filter(workflow => workflow.workflowId !== workflowId));
      setDiscardedWorkflowIds(current => current.includes(workflowId) ? current : [...current, workflowId]);
    } catch (caught) {
      setError(caught instanceof Error ? caught : localizedMessage('canvas:useUiDesign.unfinishedDesignDraftsCannotBeDiscarded'));
      throw caught;
    }
  }, [conversationId, projectId]);

  const { draft, resetDraft, changeDraft } = extensions!.components.useDesignSelection(projectId, conversationId, context);

  return { draft, resetDraft, context, recoverableWorkflows, loading, error, changeDraft, abandonWorkflow, loadArtifactRevisions };
}
