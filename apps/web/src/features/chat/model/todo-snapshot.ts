import type { ChatMessageRecord, RunSSEEvent } from '@galacean/artis-app-protocol';
import { normalizeToolName } from './tool-presentation';

export type TodoStatus = 'pending' | 'in_progress' | 'completed' | 'stopped'

export type TodoItem = {
  content: string;
  status: TodoStatus;
  activeForm?: string;
}

export type TodoSnapshot = {
  key: string;
  items: TodoItem[];
  sourceMessageId: string;
  sourceToolUseId: string;
  runStatus?: ChatMessageRecord['runStatus'];
}

const aliases = new Set(['todowrite', 'todo_write', 'update_plan']);

export function isTodoTool (name: string): boolean {
  return aliases.has(normalizeToolName(name).toLowerCase());
}

export function normalizeTodoStatus (value: unknown): TodoStatus | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const status = value.trim().toLowerCase().replace(/-/g, '_');

  if (status === 'pending' || status === 'todo') {
    return 'pending';
  }
  if (status === 'in_progress' || status === 'doing') {
    return 'in_progress';
  }
  if (status === 'completed' || status === 'done') {
    return 'completed';
  }
  if (status === 'stopped' || status === 'canceled' || status === 'cancelled') {
    return 'stopped';
  }

  return undefined;
}

function contentOf (value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;

  for (const key of ['content', 'title', 'step', 'task']) {
    if (typeof record[key] === 'string' && record[key].trim()) {
      return record[key].trim();
    }
  }

  return undefined;
}

export function parseTodoInput (input: unknown): TodoItem[] | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return undefined;
  }
  const record = input as Record<string, unknown>;
  const raw = ['todos', 'tasks', 'plan'].map(key => record[key]).find(Array.isArray);

  if (!Array.isArray(raw)) {
    return undefined;
  }
  const items = raw.flatMap(item => {
    const content = contentOf(item);
    const status = item && typeof item === 'object' && !Array.isArray(item) ? normalizeTodoStatus((item as Record<string, unknown>).status) : undefined;

    if (!content || !status) {
      return [];
    }
    const activeForm = item && typeof item === 'object' && !Array.isArray(item) && typeof (item as Record<string, unknown>).activeForm === 'string'
      ? ((item as Record<string, unknown>).activeForm as string).trim() || undefined
      : undefined;

    return [{ content, status, ...(activeForm ? { activeForm } : {}) }];
  });

  return items.length > 0 ? items : undefined;
}

function todoEvents (message: ChatMessageRecord): { event: Extract<RunSSEEvent, { type: 'agent' }> & { payload: { type: 'tool_use' } }; message: ChatMessageRecord }[] {
  return message.events.flatMap(event => event.type === 'agent' && event.payload.type === 'tool_use' && isTodoTool(event.payload.name) ? [{ event: event as never, message }] : []);
}

export function findLatestTodoSnapshot (messages: ChatMessageRecord[]): TodoSnapshot | undefined {
  const candidates = messages.flatMap(message => todoEvents(message))
    .sort((left, right) => left.message.position - right.message.position || left.event.eventId - right.event.eventId);

  for (const candidate of candidates.reverse()) {
    const items = parseTodoInput(candidate.event.payload.input);

    if (!items) {
      continue;
    }

    return { key: `${candidate.message.id}:${candidate.event.payload.toolUseId}`, items, sourceMessageId: candidate.message.id, sourceToolUseId: candidate.event.payload.toolUseId, runStatus: candidate.message.runStatus };
  }

  return undefined;
}

export function todoToolUseIds (messages: ChatMessageRecord[]): Set<string> {
  const ids = new Set<string>();

  for (const message of messages) {
    for (const candidate of todoEvents(message)) {
      if (parseTodoInput(candidate.event.payload.input)) {
        ids.add(candidate.event.payload.toolUseId);
      }
    }
  }

  return ids;
}
