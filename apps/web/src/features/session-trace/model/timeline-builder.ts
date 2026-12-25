import type { ChatMessageRecord, RunSSEEvent } from '@galacean/artis-app-protocol';
import type { Translate } from '../../../shared/i18n';
import { durationMs } from './session-stats';
import { createEventPresenter, previewText } from './timeline-event';
import type { TimelineNode, TimelineTone } from './timeline-node';

type DeltaKind = 'thinking-stream' | 'text-stream'

type PendingStream = {
  kind: DeltaKind;
  text: string;
  events: RunSSEEvent[];
  firstEventId: number;
  lastEventId: number;
  occurredAt: string;
  endedAt: string;
}

function makeStreamNode (messageId: string, position: number, runId: string, stream: PendingStream, t: Translate): TimelineNode {
  const label = stream.kind === 'thinking-stream' ? t('trace:timelineBuilder.reasoningAndThinking') : t('trace:timelineBuilder.textOutput');
  const summary = stream.kind === 'thinking-stream'
    ? t('trace:timelineBuilder.segmentIncrementWords', { value1: stream.events.length, value2: stream.text.length })
    : previewText(stream.text, 180);

  return {
    id: `${messageId}:stream:${stream.firstEventId}`,
    kind: stream.kind,
    runId,
    messagePosition: position,
    firstEventId: stream.firstEventId,
    lastEventId: stream.lastEventId,
    occurredAt: stream.occurredAt,
    endedAt: stream.endedAt,
    title: label,
    summary: summary || t('trace:timelineBuilder.empty'),
    detail: stream.text,
    streamText: stream.text,
    eventCount: stream.events.length,
    tone: stream.kind === 'thinking-stream' ? 'muted' : 'default',
    raw: stream.events,
  };
}

export function buildTimeline (messages: ChatMessageRecord[], t: Translate): TimelineNode[] {
  const ordered = [...messages].sort((left, right) => left.position - right.position || Date.parse(left.createdAt) - Date.parse(right.createdAt));
  const nodes: TimelineNode[] = [];
  const buildEventNode = createEventPresenter(t);

  for (const message of ordered) {
    if (message.role === 'user') {
      nodes.push({
        id: `user:${message.id}`,
        kind: 'user-input',
        messagePosition: message.position,
        occurredAt: message.createdAt,
        title: t('trace:timelineBuilder.userInput'),
        summary: previewText(message.content) || t('trace:timelineBuilder.empty'),
        detail: message.content,
        eventCount: 0,
        tone: 'info',
        raw: [],
      });
      continue;
    }

    const runId = message.runId;

    nodes.push({
      id: `run-meta:${message.id}`,
      kind: 'run-meta',
      runId,
      messagePosition: message.position,
      occurredAt: message.startedAt ?? message.createdAt,
      endedAt: message.endedAt ?? message.updatedAt,
      title: t('trace:timelineBuilder.assistantRunning', { value1: runId ?? t('trace:timelineBuilder.noRunId') }),
      detail: [
        t('trace:timelineBuilder.status', { value1: message.runStatus ?? t('trace:timelineBuilder.notProvided') }),
        message.runtimeId ? t('trace:timelineBuilder.runtime', { value1: message.runtimeId }) : undefined,
        message.providerProfileId ? t('trace:timelineBuilder.supplier', { value1: message.providerProfileId }) : undefined,
        message.startedAt && message.endedAt ? t('trace:timelineBuilder.timeConsumingMs', { value1: durationMs(message.startedAt, message.endedAt) }) : undefined,
        message.lastRunEventId !== undefined ? t('trace:timelineBuilder.lastEventId', { value1: message.lastRunEventId }) : undefined,
      ].filter(Boolean).join('  ·  '),
      eventCount: message.events.length,
      tone: runStatusTone(message.runStatus),
      raw: [],
    });

    const events = [...message.events].sort((left, right) => left.eventId - right.eventId);
    let pending: PendingStream | undefined;
    const flush = (): void => {
      if (pending) {
        nodes.push(makeStreamNode(message.id, message.position, runId ?? '', pending, t));
        pending = undefined;
      }
    };

    for (const event of events) {
      if (event.type === 'agent' && (event.payload.type === 'thinking_delta' || event.payload.type === 'text_delta')) {
        const kind = event.payload.type === 'thinking_delta' ? 'thinking-stream' : 'text-stream';

        if (pending?.kind === kind) {
          pending.text += event.payload.delta;
          pending.events.push(event);
          pending.lastEventId = event.eventId;
          pending.endedAt = event.occurredAt;
        } else {
          flush();
          pending = {
            kind,
            text: event.payload.delta,
            events: [event],
            firstEventId: event.eventId,
            lastEventId: event.eventId,
            occurredAt: event.occurredAt,
            endedAt: event.occurredAt,
          };
        }
        continue;
      }

      flush();
      nodes.push(buildEventNode(message.id, message.position, runId, event));
    }
    flush();
  }

  return nodes;
}

const ACTIVE_STATUSES = new Set(['queued', 'running', 'awaiting_command_result']);

export function isRunActive (status?: string): boolean {
  return status !== undefined && ACTIVE_STATUSES.has(status);
}

export function runStatusTone (status?: string): TimelineTone {
  switch (status) {
    case 'completed': return 'success';
    case 'failed': return 'danger';
    case 'canceled': return 'warning';
    default: return isRunActive(status) ? 'info' : 'default';
  }
}

export function collectErrorRunIds (nodes: TimelineNode[]): string[] {
  const seen = new Set<string>();
  const runIds: string[] = [];

  for (const node of nodes) {
    if (node.tone === 'danger' && node.runId && !seen.has(node.runId)) {
      seen.add(node.runId);
      runIds.push(node.runId);
    }
  }

  return runIds;
}
