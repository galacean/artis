import type { ChatMessageRecord } from '@galacean/artis-app-protocol';
import { summarizeMessageTokenUsage } from '../../shared/run-token-usage';

export type SessionStats = {
  messageCount: number;
  userTurns: number;
  assistantTurns: number;
  runCount: number;
  runsByStatus: Record<string, number>;
  toolCalls: number;
  toolErrors: number;
  proposals: number;
  mediaTasks: number;
  inputTokens: number;
  outputTokens: number;
  modelTokens: number;
  mediaTokens: number;
  totalTokens: number;
  mediaTasksUnknown: number;
  totalDurationMs: number;
  latestRunStatus?: string;
}

export function durationMs (startedAt?: string, endedAt?: string): number | undefined {
  if (!startedAt || !endedAt) {
    return undefined;
  }
  const start = Date.parse(startedAt);
  const end = Date.parse(endedAt);

  if (Number.isNaN(start) || Number.isNaN(end)) {
    return undefined;
  }

  return Math.max(0, end - start);
}

export function computeStats (messages: ChatMessageRecord[]): SessionStats {
  const stats: SessionStats = {
    messageCount: messages.length,
    userTurns: 0,
    assistantTurns: 0,
    runCount: 0,
    runsByStatus: {},
    toolCalls: 0,
    toolErrors: 0,
    proposals: 0,
    mediaTasks: 0,
    inputTokens: 0,
    outputTokens: 0,
    modelTokens: 0,
    mediaTokens: 0,
    totalTokens: 0,
    mediaTasksUnknown: 0,
    totalDurationMs: 0,
  };
  let latest: ChatMessageRecord | undefined;

  for (const message of messages) {
    if (message.role === 'user') {
      stats.userTurns += 1;
      continue;
    }
    stats.assistantTurns += 1;
    if (message.runId) {
      stats.runCount += 1;
      if (message.runStatus) {
        stats.runsByStatus[message.runStatus] = (stats.runsByStatus[message.runStatus] ?? 0) + 1;
      }
    }
    if (message.startedAt && message.endedAt) {
      const ms = durationMs(message.startedAt, message.endedAt);

      if (ms !== undefined) {
        stats.totalDurationMs += ms;
      }
    }
    if (!latest || message.position >= latest.position) {
      latest = message;
    }
    for (const event of message.events) {
      if (event.type !== 'agent') {
        continue;
      }
      const payload = event.payload;

      if (payload.type === 'tool_use') {
        stats.toolCalls += 1;
      } else if (payload.type === 'tool_result' && payload.isError) {
        stats.toolErrors += 1;
      } else if (payload.type === 'canvas_command_proposal') {
        stats.proposals += 1;
      } else if (payload.type === 'usage' && payload.durationMs !== undefined) {
        stats.totalDurationMs += payload.durationMs;
      }
    }
    const usage = summarizeMessageTokenUsage(message);

    if (usage) {
      stats.inputTokens += usage.modelInputTokens ?? 0;
      stats.outputTokens += usage.modelOutputTokens ?? 0;
      stats.modelTokens += usage.modelTokens ?? 0;
      stats.mediaTokens += usage.mediaTokens ?? 0;
      stats.totalTokens += usage.totalTokens ?? 0;
      stats.mediaTasks += usage.mediaTaskCount;
      stats.mediaTasksUnknown += usage.unknownMediaTasks;
    }
  }
  stats.latestRunStatus = latest?.runStatus;

  return stats;
}
