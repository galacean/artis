import type { ChatMessageRecord, MediaTaskRecord, RunSSEEvent, TokenUsage, TokenUsageDetails } from '@galacean/artis-app-protocol';
import { translate as t } from '../../shared/i18n';

export type RunTokenUsageSummary = {
  totalTokens?: number;
  modelTokens?: number;
  modelInputTokens?: number;
  modelOutputTokens?: number;
  mediaTokens?: number;
  mediaInputTokens?: number;
  mediaOutputTokens?: number;
  modelDetails?: TokenUsageDetails;
  mediaDetails?: TokenUsageDetails;
  modelSources: string[];
  mediaSources: string[];
  mediaTaskCount: number;
  unknownMediaTasks: number;
  partial: boolean;
}

type UsageTotals = {
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  detailCounts: TokenUsageDetails;
  sources: Set<string>;
  hasTokens: boolean;
  partial: boolean;
}

function totalFor (usage: TokenUsage | undefined): number | undefined {
  if (!usage) {
    return undefined;
  }
  if (usage.totalTokens !== undefined) {
    return usage.totalTokens;
  }
  if (usage.inputTokens !== undefined && usage.outputTokens !== undefined) {
    return usage.inputTokens + usage.outputTokens;
  }

  return undefined;
}

function addDetails (target: TokenUsageDetails, source?: TokenUsageDetails): void {
  if (!source) {
    return;
  }
  for (const key of ['textTokens', 'imageTokens', 'audioTokens', 'videoTokens', 'cachedTokens'] as const) {
    if (source[key] !== undefined) {
      target[key] = (target[key] ?? 0) + (source[key] ?? 0);
    }
  }
}

function emptyTotals (): UsageTotals {
  return { tokens: 0, inputTokens: 0, outputTokens: 0, detailCounts: {}, sources: new Set(), hasTokens: false, partial: false };
}

function addUsage (target: UsageTotals, usage?: TokenUsage): void {
  if (!usage) {
    target.partial = true;

    return;
  }
  target.sources.add(usage.source ?? t('chat:runTokenUsage.sourceNotMarked'));
  const total = totalFor(usage);

  if (total !== undefined) {
    target.tokens += total;
    target.hasTokens = true;
  } else {
    target.partial = true;
  }
  if (usage.inputTokens !== undefined) {
    target.inputTokens += usage.inputTokens;
  }
  if (usage.outputTokens !== undefined) {
    target.outputTokens += usage.outputTokens;
  }
  addDetails(target.detailCounts, usage.inputDetails);
  addDetails(target.detailCounts, usage.outputDetails);
}

export function summarizeRunTokenUsage (events: RunSSEEvent[]): RunTokenUsageSummary | undefined {
  const modelUsage = new Map<string, TokenUsage | undefined>();
  const mediaTasks = new Map<string, { eventId: number; task: MediaTaskRecord }>();
  let hasUsageEvent = false;
  let hasModelRequest = false;

  const orderedEvents = events.every((event, index) => index === 0 || events[index - 1].eventId <= event.eventId)
    ? events
    : [...events].sort((left, right) => left.eventId - right.eventId);

  for (const event of orderedEvents) {
    if (event.type !== 'agent') {
      continue;
    }
    const payload = event.payload;

    if (payload.type === 'usage') {
      hasUsageEvent = true;
      const key = payload.usageId ? `usage:${payload.usageId}` : `event:${event.eventId}`;

      modelUsage.set(key, payload.usage);
    } else if (payload.type === 'model_request') {
      hasModelRequest = true;
    } else if (payload.type === 'media_task') {
      const previous = mediaTasks.get(payload.task.id);

      if (!previous || event.eventId >= previous.eventId) {
        mediaTasks.set(payload.task.id, { eventId: event.eventId, task: payload.task });
      }
    }
  }
  const modelTotals = emptyTotals();

  for (const usage of modelUsage.values()) {
    addUsage(modelTotals, usage);
  }
  if (hasModelRequest && !hasUsageEvent) {
    modelTotals.partial = true;
  }
  const mediaTotals = emptyTotals();
  let unknownMediaTasks = 0;

  for (const { task } of mediaTasks.values()) {
    addUsage(mediaTotals, task.usage);
    if (totalFor(task.usage) === undefined) {
      unknownMediaTasks += 1;
    }
  }
  const hasAnyUsage = modelTotals.hasTokens || mediaTotals.hasTokens;

  if (!hasAnyUsage && mediaTasks.size === 0 && !hasUsageEvent) {
    return undefined;
  }
  const totalTokens = hasAnyUsage ? modelTotals.tokens + mediaTotals.tokens : undefined;
  const modelDetails = Object.keys(modelTotals.detailCounts).length > 0 ? modelTotals.detailCounts : undefined;
  const mediaDetails = Object.keys(mediaTotals.detailCounts).length > 0 ? mediaTotals.detailCounts : undefined;

  return {
    ...(totalTokens === undefined ? {} : { totalTokens }),
    ...(modelTotals.hasTokens ? { modelTokens: modelTotals.tokens } : {}),
    ...(modelTotals.inputTokens > 0 ? { modelInputTokens: modelTotals.inputTokens } : {}),
    ...(modelTotals.outputTokens > 0 ? { modelOutputTokens: modelTotals.outputTokens } : {}),
    ...(mediaTotals.hasTokens ? { mediaTokens: mediaTotals.tokens } : {}),
    ...(mediaTotals.inputTokens > 0 ? { mediaInputTokens: mediaTotals.inputTokens } : {}),
    ...(mediaTotals.outputTokens > 0 ? { mediaOutputTokens: mediaTotals.outputTokens } : {}),
    ...(modelDetails ? { modelDetails } : {}),
    ...(mediaDetails ? { mediaDetails } : {}),
    modelSources: [...modelTotals.sources],
    mediaSources: [...mediaTotals.sources],
    mediaTaskCount: mediaTasks.size,
    unknownMediaTasks,
    partial: modelTotals.partial || mediaTotals.partial || unknownMediaTasks > 0 || hasModelRequest && !modelTotals.hasTokens,
  };
}

export function summarizeMessageTokenUsage (message: ChatMessageRecord): RunTokenUsageSummary | undefined {
  return summarizeRunTokenUsage(message.events);
}
