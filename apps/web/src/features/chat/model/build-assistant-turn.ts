import type { ChatMessageRecord, CreativeSessionSnapshot, MediaTaskRecord } from '@galacean/artis-app-protocol';
import { extensions } from '../../../shared/extensions';
import type { Translate } from '../../../shared/i18n';
import { foldAgentEvents } from './fold-agent-events';
import type { ChatBlock } from './fold-agent-events';
import { classifyTool } from './tool-presentation';
import { parseTodoInput, isTodoTool } from './todo-snapshot';
import { summarizeMessageTokenUsage } from '../../shared/run-token-usage';
import type { RunTokenUsageSummary } from '../../shared/run-token-usage';

export type RunActivityState = 'queued' | 'running' | 'suspended' | 'completed' | 'failed' | 'canceled'

export type RunActivityEntry =
  | { id: string; type: 'thinking'; content: string; active: boolean; durationMs?: number }
  | { id: string; type: 'tool'; name: string; input: unknown; result?: unknown; isError: boolean }
  | { id: string; type: 'media'; task: MediaTaskRecord }
  | Extract<ChatBlock, { type: 'status' }>

export type AssistantTurnViewModel = {
  usage?: RunTokenUsageSummary;
  activity?: {
    state: RunActivityState;
    durationMs?: number;
    entries: RunActivityEntry[];
    currentEntry?: RunActivityEntry;
    defaultExpanded: boolean;
  };
  content: ChatBlock[];
}

export type SuggestedActionForm = {
  heading: string;
  actions: { label: string; message: string }[];
}

export function splitSuggestedActions (content: string): { content: string; form?: SuggestedActionForm } {
  const match = content.match(/(?:^|\n)(?:```agent-actions\s*\r?\n([\s\S]*?)\r?\n```|<fenced_agent-actions>\s*([\s\S]*?)\s*<\/fenced_agent-actions>|```[A-Za-z0-9_-]*[ \t]*\r?\n([\s\S]*?)\r?\n```)\s*$/);

  if (!match || typeof DOMParser === 'undefined') {
    return { content };
  }
  const parsed = new DOMParser().parseFromString(match[1] ?? match[2] ?? match[3] ?? '', 'text/html');
  const form = parsed.querySelector('body > form[data-agent-actions="true"]');
  const heading = form?.querySelector('fieldset > legend')?.textContent?.trim();
  const actions = [...(form?.querySelectorAll('button[type="submit"][name="message"][value]') ?? [])]
    .map(button => ({ label: button.textContent?.trim() ?? '', message: button.getAttribute('value')?.trim() ?? '' }))
    .filter(action => action.label && action.message);

  if (!form || !heading || actions.length === 0) {
    return { content };
  }

  return { content: content.slice(0, match.index).trimEnd(), form: { heading, actions } };
}

const terminalStatuses = new Set(['suspended', 'completed', 'failed', 'canceled']);

function stateFor (message: ChatMessageRecord): RunActivityState {
  if (message.runStatus === 'queued') {
    return 'queued';
  }
  if (message.runStatus === 'failed') {
    return 'failed';
  }
  if (message.runStatus === 'canceled') {
    return 'canceled';
  }
  if (message.runStatus === 'suspended') {
    return 'suspended';
  }
  if (message.runStatus === 'completed') {
    return 'completed';
  }
  const end = [...message.events].reverse().find(event => event.type === 'end');

  if (end?.type === 'end') {
    return end.payload.reason === 'failed' ? 'failed' : end.payload.reason === 'canceled' ? 'canceled' : end.payload.reason === 'suspended' ? 'suspended' : 'completed';
  }

  return 'running';
}

function durationFor (message: ChatMessageRecord, now: number, resolvedState?: RunActivityState): number | undefined {
  const events = message.events.every((event, index) => index === 0 || message.events[index - 1].eventId < event.eventId)
    ? message.events
    : [...message.events].sort((left, right) => left.eventId - right.eventId);
  const starts = events.find(event => event.type === 'start')?.occurredAt;
  const ends = [...events].reverse().find(event => event.type === 'end')?.occurredAt;
  const terminal = terminalStatuses.has(resolvedState ?? message.runStatus ?? '');

  if (starts && (ends || !terminal)) {
    const value = (ends ? Date.parse(ends) : now) - Date.parse(starts);

    if (Number.isFinite(value) && value >= 0) {
      return value;
    }
  }

  return undefined;
}

export function buildAssistantTurn (message: ChatMessageRecord, now = Date.now(), creativeSessions: CreativeSessionSnapshot[] = []): AssistantTurnViewModel {
  const usage = summarizeMessageTokenUsage(message);
  const blocks = foldAgentEvents(message.events);
  const sessionInteractionById = new Map(
    creativeSessions.flatMap(session => session.interactions.map(interaction => [interaction.request.interactionId, interaction] as const)),
  );
  const entries: RunActivityEntry[] = [];
  const content: ChatBlock[] = [];

  for (const block of blocks) {
    if (block.type === 'thinking') {
      entries.push({ id: block.id, type: 'thinking', content: block.content, active: block.active, durationMs: block.durationMs });
    } else if (block.type === 'tool') {
      if (classifyTool(block.name) === 'canvas') {
        continue;
      }
      if (isTodoTool(block.name) && parseTodoInput(block.input)) {
        continue;
      }
      const resolvedInteraction = block.interactionId ? sessionInteractionById.get(block.interactionId) : undefined;
      const result = block.result !== undefined
        ? block.result
        : resolvedInteraction && resolvedInteraction.state !== 'pending'
          ? { interactionId: block.interactionId, state: resolvedInteraction.state }
          : undefined;

      entries.push({ id: block.id, type: 'tool', name: block.name, input: block.input, ...(result !== undefined ? { result } : {}), isError: Boolean(block.isError) });
    } else if (block.type === 'media') {
      if (!block.workflowId && block.task.status === 'done' && block.task.file) {
        content.push(block);
      } else {
        entries.push({ id: block.id, type: 'media', task: block.task });
      }
    } else if (block.type === 'status') {
      entries.push(block);
    } else {
      content.push(block);
    }
  }
  const visibleContent = extensions?.plugins.visibleChatBlocks(content) ?? content;

  const interactionStates = blocks.flatMap(block =>
    block.type === 'interaction'
      ? [sessionInteractionById.get(block.request.interactionId)?.state ?? block.state]
      : [],
  );
  const baseState = stateFor(message);
  let state: RunActivityState = baseState;

  if (interactionStates.length > 0 && (baseState === 'suspended' || baseState === 'running')) {
    const hasPending = interactionStates.some(item => item === 'pending');

    if (!hasPending) {
      const hasCanceled = interactionStates.some(item => item === 'canceled');
      const hasAnswered = interactionStates.some(item => item === 'answered');

      state = hasCanceled && !hasAnswered ? 'canceled' : 'completed';
    } else if (baseState === 'running') {
      state = 'suspended';
    }
  }

  if (entries.length === 0) {
    if (state === 'suspended' || state === 'failed' || state === 'canceled') {
      return { ...(usage ? { usage } : {}), activity: { state, durationMs: durationFor(message, now, state), entries, defaultExpanded: false }, content: visibleContent };
    }

    return { ...(usage ? { usage } : {}), content: visibleContent };
  }
  const currentEntry = entries.at(-1);

  return { ...(usage ? { usage } : {}), activity: { state, durationMs: durationFor(message, now, state), entries, currentEntry, defaultExpanded: false }, content: visibleContent };
}

export function finalizeActiveAssistantMessagesOnStop (messages: ChatMessageRecord[], endedAt: string): ChatMessageRecord[] {
  return messages.map(message => {
    if (message.role !== 'assistant') {
      return message;
    }
    if (message.runStatus && terminalStatuses.has(message.runStatus)) {
      return message;
    }
    if (message.events.some(event => event.type === 'end')) {
      return message;
    }
    if (!message.runStatus && message.startedAt === undefined) {
      return message;
    }

    return { ...message, runStatus: 'canceled', endedAt };
  });
}

export function formatDuration (t: Translate, durationMs?: number): string | undefined {
  if (durationMs === undefined || !Number.isFinite(durationMs)) {
    return undefined;
  }
  if (durationMs < 1000) {
    return t('chat:buildAssistantTurn.second');
  }
  const seconds = Math.round(durationMs / 1000);

  if (seconds < 60) {
    return t('chat:buildAssistantTurn.seconds', { value1: seconds });
  }

  return t('chat:buildAssistantTurn.minutesSeconds', { value1: Math.floor(seconds / 60), value2: seconds % 60 });
}
