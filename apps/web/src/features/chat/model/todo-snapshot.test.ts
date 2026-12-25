import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { ChatMessageRecord, RunSSEEvent } from '@galacean/artis-app-protocol';
import { findLatestTodoSnapshot, isTodoTool, normalizeTodoStatus, parseTodoInput, todoToolUseIds } from './todo-snapshot';

function message (id: string, position: number, name: string, input: unknown): ChatMessageRecord {
  const event: RunSSEEvent = { protocolVersion: PROTOCOL_VERSION, runId: id, eventId: position, occurredAt: `2026-09-10T00:00:0${position}.000Z`, type: 'agent', payload: { type: 'tool_use', toolUseId: `${id}-tool`, name, input } };

  return { id, conversationId: 'conversation-1', role: 'assistant', content: '', events: [event], runStatus: 'running', position, createdAt: event.occurredAt, updatedAt: event.occurredAt };
}

describe('todo snapshots', () => {
  it('parses todos, tasks and plans while filtering invalid entries', () => {
    expect(parseTodoInput({ todos: [{ content: 'One', status: 'todo' }, { content: '', status: 'done' }, { content: 'Two', status: 'completed' }] })).toEqual([{ content: 'One', status: 'pending' }, { content: 'Two', status: 'completed' }]);
    expect(parseTodoInput({ tasks: [{ title: 'Task', status: 'doing' }] })).toEqual([{ content: 'Task', status: 'in_progress' }]);
    expect(parseTodoInput({ plan: [{ step: 'Stop', status: 'cancelled' }] })).toEqual([{ content: 'Stop', status: 'stopped' }]);
    expect(parseTodoInput({ todos: [] })).toBeUndefined();
  });

  it('chooses the newest valid snapshot and only removes parsed TODO tools', () => {
    const messages = [message('first', 1, 'TodoWrite', { todos: [{ content: 'Old', status: 'pending' }] }), message('bad', 2, 'TodoWrite', { todos: [{ content: 'bad', status: 'unknown' }] }), message('latest', 3, 'update_plan', { plan: [{ step: 'New', status: 'done' }] })];

    expect(findLatestTodoSnapshot(messages)).toMatchObject({ key: 'latest:latest-tool', items: [{ content: 'New', status: 'completed' }] });
    expect(todoToolUseIds(messages)).toEqual(new Set(['first-tool', 'latest-tool']));
    expect(isTodoTool('TodoWrite')).toBe(true);
    expect(normalizeTodoStatus('in-progress')).toBe('in_progress');
  });
});
