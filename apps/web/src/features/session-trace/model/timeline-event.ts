import type { CanvasExportRequest, CanvasRenderRequest, InteractionRequest, RunSSEEvent } from '@galacean/artis-app-protocol';
import { eventPayload } from '../../../shared/extensions';
import type { Translate } from '../../../shared/i18n';
import { mediaStatusMessage } from '../../../shared/i18n/error-codes';
import { workflowStageLabel } from '../../shared/ui-workflow-stage';
import type { TimelineNode } from './timeline-node';

export function previewText (text: string, limit = 120): string {
  const compact = text.replace(/\s+/g, ' ').trim();

  return compact.length > limit ? `${compact.slice(0, limit)}…` : compact;
}

export function safeJSON (value: unknown, t: Translate): string {
  try {
    return JSON.stringify(value, null, 2) ?? '';
  } catch {
    return t('trace:timelineBuilder.unableToSerialize');
  }
}

export function createEventPresenter (t: Translate) {
  const UI_DRAFT_PHASE_LABELS: Record<string, string> = {
    streaming: t('trace:timelineBuilder.generating'),
    complete: t('chat:conversationMenu.completed'),
    error: t('trace:timelineBuilder.generationFailed'),
  };
  const UI_WORKFLOW_STATUS_LABELS: Record<string, string> = {
    running: t('chat:conversationMenu.inProgress'),
    completed: t('chat:conversationMenu.completed'),
    failed: t('chat:conversationMenu.failure'),
    canceled: t('chat:conversationMenu.canceled'),
  };
  const UI_ARTIFACT_STATUS_LABELS: Record<string, string> = {
    planned: t('trace:timelineBuilder.toBeGenerated'),
    attached: t('trace:timelineBuilder.mounted'),
    'attach-failed': t('trace:timelineBuilder.mountingFailed'),
  };
  const RUN_END_REASON_LABELS: Record<string, string> = {
    suspended: t('trace:timelineBuilder.suspended'),
    completed: t('chat:conversationMenu.completed'),
    failed: t('chat:conversationMenu.failure'),
    canceled: t('chat:conversationMenu.canceled'),
  };
  const PROPOSAL_RISK_LABELS: Record<string, string> = {
    low: t('trace:timelineBuilder.low'),
    medium: t('trace:risk.medium'),
    high: t('trace:risk.high'),
  };
  const INTERACTION_STATE_LABELS: Record<string, string> = {
    answered: t('trace:timelineBuilder.replied'),
    superseded: t('chat:interactionCard.updated'),
    canceled: t('chat:conversationMenu.canceled'),
  };
  const CREATIVE_SESSION_STATE_LABELS: Record<string, string> = {
    discovering: t('trace:timelineBuilder.demandIsBeingSortedOut'),
    awaiting_input: t('trace:timelineBuilder.waitingForSupplementaryInformation'),
    executing: t('trace:timelineBuilder.inExecution'),
    delivered: t('trace:timelineBuilder.delivered'),
    failed: t('chat:conversationMenu.failure'),
    canceled: t('chat:conversationMenu.canceled'),
  };
  const CANVAS_EXPORT_FORMAT_LABELS: Record<string, string> = {
    png: t('trace:timelineBuilder.pngPictures'),
    jpeg: t('trace:timelineBuilder.jpegPicture'),
    webp: t('trace:timelineBuilder.webpPicture'),
    mp4: t('trace:timelineBuilder.mpVideo'),
    gif: t('trace:timelineBuilder.gifAnimation'),
    ge: t('trace:timelineBuilder.geEngineering'),
    psd: t('trace:timelineBuilder.psdFile'),
    zip: t('trace:timelineBuilder.zipFile'),
  };

  function summarizeValue (value: unknown): string {
    if (typeof value === 'string') {
      return previewText(value) || t('trace:timelineBuilder.empty');
    }
    if (Array.isArray(value)) {
      return t('trace:timelineBuilder.arrayItems', { value1: value.length });
    }
    if (value && typeof value === 'object') {
      const keys = Object.keys(value);

      return keys.length > 0 ? t('trace:timelineBuilder.objectFields', { value1: keys.length, value2: keys.slice(0, 4).join('、') }) : t('trace:timelineBuilder.emptyObject');
    }

    return value === undefined ? t('trace:timelineBuilder.noContent') : String(value);
  }

  function describeError (value: unknown): string {
    return typeof value === 'string' ? value : safeJSON(value, t);
  }

  function eventTypeName (value: unknown): string {
    if (value && typeof value === 'object' && 'type' in value && typeof value.type === 'string') {
      return value.type;
    }

    return t('trace:timelineBuilder.typeNotProvided');
  }

  function unclassifiedSummary (value: unknown): string {
    if (!value || typeof value !== 'object') {
      return t('trace:timelineBuilder.noReadableTitleOrDescriptionCanBe');
    }
    const record = value as Record<string, unknown>;
    const title = typeof record.title === 'string' ? previewText(record.title, 100) : undefined;
    const description = typeof record.description === 'string' ? previewText(record.description, 180) : undefined;

    return [title && t('trace:timelineBuilder.title', { value1: title }), description && t('trace:timelineBuilder.description', { value1: description })].filter(Boolean).join(' · ')
      || t('trace:timelineBuilder.noReadableTitleOrDescriptionCanBe');
  }

  function interactionSummary (request: InteractionRequest): string {
    const fieldLabels = request.pages.flatMap(page => page.fields).map(field => field.label);

    return previewText([
      request.description,
      t('trace:timelineBuilder.pagesItemsToBeConfirmed', { value1: request.pages.length, value2: fieldLabels.length }),
      fieldLabels.length > 0 && t('trace:timelineBuilder.toBeConfirmed', { value1: fieldLabels.slice(0, 4).join('、'), value2: fieldLabels.length > 4 ? '…' : '' }),
      t('trace:timelineBuilder.requiredVersion', { value1: request.briefVersion }),
    ].filter(Boolean).join(' · '), 240);
  }

  function canvasRenderSummary (request: CanvasRenderRequest): string {
    return [
      t('trace:timelineBuilder.canvasRevision', { value1: request.canvasRevision }),
      request.itemIds === undefined ? t('trace:timelineBuilder.entireCanvas') : t('trace:timelineBuilder.specifiedElements', { value1: request.itemIds.length }),
      request.time !== undefined && t('trace:timelineBuilder.timePoint', { value1: request.time }),
      t('trace:timelineBuilder.request', { value1: request.requestId }),
    ].filter(Boolean).join(' · ');
  }

  function canvasExportSummary (request: CanvasExportRequest): string {
    return [
      t('trace:timelineBuilder.canvasRevision', { value1: request.canvasRevision }),
      t('trace:timelineBuilder.elements', { value1: request.itemIds.length }),
      t('trace:timelineBuilder.request', { value1: request.requestId }),
    ].join(' · ');
  }

  function buildEventNode (messageId: string, position: number, runId: string | undefined, event: RunSSEEvent): TimelineNode {
    const base = {
      id: `${messageId}:event:${event.eventId}`,
      runId,
      messagePosition: position,
      firstEventId: event.eventId,
      lastEventId: event.eventId,
      occurredAt: event.occurredAt,
      eventCount: 1,
      raw: [event],
    };

    switch (event.type) {
      case 'start':
        return { ...base, kind: 'run-start', title: t('trace:timelineBuilder.operationStarts'), detail: t('trace:timelineBuilder.runtime', { value1: event.payload.runtimeId }), tone: 'info' };
      case 'end':
        return { ...base, kind: 'run-end', title: t('trace:timelineBuilder.endOfOperation', { value1: RUN_END_REASON_LABELS[event.payload.reason] ?? event.payload.reason }), tone: event.payload.reason === 'completed' ? 'success' : event.payload.reason === 'failed' ? 'danger' : 'warning' };
      case 'diagnostic':
        return { ...base, kind: 'diagnostic', title: t('trace:timelineBuilder.diagnosis', { value1: event.payload.code }), summary: previewText(event.payload.message), detail: event.payload.message, tone: 'warning' };
      case 'error':
        return { ...base, kind: 'error', title: t('trace:timelineBuilder.error', { value1: event.payload.code, value2: event.payload.retryable ? t('trace:timelineBuilder.canBeRetried') : '' }), summary: event.payload.message, tone: 'danger' };
      case 'agent': {
        const payload = eventPayload(event.payload);

        switch (payload.type) {
          case 'usage':
            return {
              ...base,
              kind: 'usage',
              title: t('trace:timelineBuilder.dosage'),
              summary: [
                payload.usage?.inputTokens !== undefined ? t('trace:timelineBuilder.inputTokens', { value1: payload.usage.inputTokens }) : undefined,
                payload.usage?.outputTokens !== undefined ? t('trace:timelineBuilder.outputTokens', { value1: payload.usage.outputTokens }) : undefined,
                payload.durationMs !== undefined ? t('trace:timelineBuilder.timeConsumingMs', { value1: payload.durationMs }) : undefined,
              ].filter(Boolean).join('  ·  '),
              tone: 'muted',
            };
          case 'status':
            return { ...base, kind: 'status', title: t('trace:timelineBuilder.status2', { value1: payload.status }), summary: payload.message ? previewText(payload.message) : undefined, detail: payload.message, tone: 'muted' };
          case 'tool_use':
            return { ...base, kind: 'tool-call', title: t('trace:timelineBuilder.toolCall', { value1: payload.name }), summary: summarizeValue(payload.input), tone: 'default' };
          case 'tool_result':
            return { ...base, kind: 'tool-result', title: t('trace:timelineBuilder.toolResult', { value1: payload.isError ? t('trace:timelineBuilder.error2') : '' }), summary: payload.isError ? describeError(payload.content) : summarizeValue(payload.content), tone: payload.isError ? 'danger' : 'success' };
          case 'canvas_render_request':
            return { ...base, kind: 'canvas-render', title: t('trace:timelineBuilder.canvasPreviewRequest'), summary: canvasRenderSummary(payload.request), tone: 'info' };
          case 'canvas_export_request':
            return {
              ...base,
              kind: 'canvas-export',
              title: t('trace:timelineBuilder.canvasExportRequest', { value1: CANVAS_EXPORT_FORMAT_LABELS[payload.request.format] ?? payload.request.format }),
              summary: canvasExportSummary(payload.request),
              tone: 'info',
            };
          case 'interaction_requested':
            return {
              ...base,
              kind: 'interaction-request',
              title: t('trace:timelineBuilder.requirementsCollection', { value1: payload.interaction.title }),
              summary: interactionSummary(payload.interaction),
              tone: 'info',
            };
          case 'interaction_resolved':
            return {
              ...base,
              kind: 'interaction-result',
              title: t('trace:timelineBuilder.interaction', { value1: INTERACTION_STATE_LABELS[payload.state] ?? payload.state }),
              summary: [
                t('trace:timelineBuilder.interactiveVersion', { value1: payload.interactionVersion }),
                `ID ${payload.interactionId}`,
                payload.responseId && t('trace:timelineBuilder.response', { value1: payload.responseId }),
              ].filter(Boolean).join(' · '),
              tone: payload.state === 'answered' ? 'success' : payload.state === 'canceled' ? 'warning' : 'muted',
            };
          case 'creative_session_updated':
            return {
              ...base,
              kind: 'creative-session',
              title: t('trace:timelineBuilder.authoringSession', { value1: CREATIVE_SESSION_STATE_LABELS[payload.state] ?? payload.state }),
              summary: [
                t('trace:timelineBuilder.requiredVersion', { value1: payload.briefVersion }),
                payload.pendingInteractionId && t('trace:timelineBuilder.pendingInteraction', { value1: payload.pendingInteractionId }),
                t('trace:timelineBuilder.session', { value1: payload.sessionId }),
              ].filter(Boolean).join(' · '),
              tone: payload.state === 'delivered' ? 'success' : payload.state === 'failed' ? 'danger' : payload.state === 'canceled' ? 'warning' : 'info',
            };
          case 'canvas_command_proposal':
            return {
              ...base,
              kind: 'canvas-proposal',
              title: t('trace:timelineBuilder.canvasProposal', { value1: payload.proposal.intent }),
              summary: t('trace:timelineBuilder.commandsRisks', { value1: payload.proposal.commands.length, value2: PROPOSAL_RISK_LABELS[payload.proposal.risk] ?? payload.proposal.risk, value3: payload.proposal.requiresConfirmation ? t('trace:timelineBuilder.needToConfirm') : t('trace:timelineBuilder.noConfirmationRequired') }),
              tone: 'info',
            };
          case 'media_task':
            return {
              ...base,
              kind: 'media-task',
              title: t('trace:timelineBuilder.mediaTasks', { value1: payload.task.surface }),
              summary: [
                mediaStatusMessage(payload.task.status, t),
                `${payload.task.providerId}/${payload.task.model}`,
                payload.workflowId,
                payload.task.error && `${payload.task.error.code} · ${payload.task.error.message}`,
              ].filter(Boolean).join(' · '),
              mediaTask: payload.task,
              tone: payload.task.status === 'failed' ? 'danger' : payload.task.status === 'done' ? 'success' : payload.task.status === 'interrupted' || payload.task.status === 'cancelled' ? 'warning' : 'muted',
            };
          case 'model_request':
            return {
              ...base,
              kind: 'model-request',
              title: t('trace:timelineBuilder.bottomMoldRequest', { value1: payload.request.runtimeId, value2: payload.request.model ? ` · ${payload.request.model}` : '' }),
              summary: [payload.request.reasoning && t('trace:timelineBuilder.reasoning', { value1: payload.request.reasoning }), payload.request.providerProfileId && t('trace:timelineBuilder.supplier2', { value1: payload.request.providerProfileId }), payload.request.canvasRevision !== undefined && t('trace:timelineBuilder.canvasRev', { value1: payload.request.canvasRevision })].filter(Boolean).join(' · '),
              modelRequest: payload.request,
              tone: 'info',
            };
          case 'ui_workflow':
            return {
              ...base,
              kind: 'ui-workflow',
              title: t('trace:timelineBuilder.uiWorkflow', { value1: UI_WORKFLOW_STATUS_LABELS[payload.status] ?? payload.status }),
              summary: [
                t('trace:timelineBuilder.stage', { value1: workflowStageLabel(payload.stage, t) }),
                t('trace:timelineBuilder.progress', { value1: Math.round(payload.progress * 100) }),
              ].filter(Boolean).join('  ·  '),
              tone: payload.status === 'completed' ? 'success' : payload.status === 'failed' ? 'danger' : 'info',
            };
          case 'ui_draft':
            return {
              ...base,
              kind: 'ui-draft',
              title: t('trace:timelineBuilder.uiDraft', { value1: UI_DRAFT_PHASE_LABELS[payload.phase] ?? payload.phase }),
              summary: t('trace:timelineBuilder.revision', { value1: payload.draftRevision, value2: payload.lastChunkIndex < 0 ? t('trace:timelineBuilder.blockingHasNotBeenGeneratedYet') : t('trace:timelineBuilder.blocksGenerated', { value1: payload.lastChunkIndex + 1 }) }),
              tone: payload.phase === 'complete' ? 'success' : payload.phase === 'error' ? 'danger' : 'info',
            };
          case 'ui_artifact':
            return {
              ...base,
              kind: 'ui-artifact',
              title: t('trace:timelineBuilder.uiProduct', { value1: payload.artifact.title }),
              summary: [
                UI_ARTIFACT_STATUS_LABELS[payload.status] ?? payload.status,
                payload.artifact.kind,
                t('trace:timelineBuilder.revision2', { value1: payload.artifact.revision }),
                payload.logicalViewport && `${payload.logicalViewport.width} × ${payload.logicalViewport.height}`,
              ].filter(Boolean).join('  ·  '),
              tone: payload.status === 'attached' ? 'success' : payload.status === 'attach-failed' ? 'danger' : 'info',
            };
          default:
            return { ...base, kind: 'unclassified', title: t('trace:timelineBuilder.uncategorizedEvents', { value1: eventTypeName(payload) }), summary: unclassifiedSummary(payload), tone: 'muted' };
        }
      }
      default:
        return { ...base, kind: 'unclassified', title: t('trace:timelineBuilder.uncategorizedEvents', { value1: eventTypeName(event) }), summary: unclassifiedSummary(event), tone: 'muted' };
    }
  }

  return buildEventNode;
}
