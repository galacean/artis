import type { TokenUsage, TokenUsageDetails } from '@galacean/artis-app-protocol';

function record (value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function tokenCount (value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function details (value: unknown): TokenUsageDetails | undefined {
  const raw = record(value);

  if (!raw) {
    return undefined;
  }
  const normalized = {
    textTokens: tokenCount(raw.text_tokens),
    imageTokens: tokenCount(raw.image_tokens),
    audioTokens: tokenCount(raw.audio_tokens),
    videoTokens: tokenCount(raw.video_tokens),
    cachedTokens: tokenCount(raw.cached_tokens) ?? tokenCount(raw.cached_input_tokens),
  };

  return Object.values(normalized).some(count => count !== undefined)
    ? Object.fromEntries(Object.entries(normalized).filter(([, count]) => count !== undefined))
    : undefined;
}

/** Convert the token statistics returned by the model interface to a unified format suitable for the service. */
export function normalizeOpenAITokenUsage (value: unknown, source: TokenUsage['source']): TokenUsage | undefined {
  const raw = record(value);

  if (!raw) {
    return undefined;
  }
  const inputTokens = tokenCount(raw.prompt_tokens) ?? tokenCount(raw.input_tokens);
  const outputTokens = tokenCount(raw.completion_tokens) ?? tokenCount(raw.output_tokens);
  const reportedTotal = tokenCount(raw.total_tokens);
  const inputDetails = details(raw.prompt_tokens_details ?? raw.input_tokens_details);
  const outputDetails = details(raw.completion_tokens_details ?? raw.output_tokens_details);

  if (inputTokens === undefined && outputTokens === undefined && reportedTotal === undefined) {
    return undefined;
  }

  return {
    unit: 'tokens', source,
    ...(inputTokens === undefined ? {} : { inputTokens }),
    ...(outputTokens === undefined ? {} : { outputTokens }),
    ...(reportedTotal === undefined ? inputTokens !== undefined && outputTokens !== undefined ? { totalTokens: inputTokens + outputTokens } : {} : { totalTokens: reportedTotal }),
    ...(inputDetails ? { inputDetails } : {}),
    ...(outputDetails ? { outputDetails } : {}),
  };
}

function sumDetails (left?: TokenUsageDetails, right?: TokenUsageDetails): TokenUsageDetails | undefined {
  if (!left && !right) {
    return undefined;
  }
  const result: TokenUsageDetails = {};

  for (const key of ['textTokens', 'imageTokens', 'audioTokens', 'videoTokens'] as const) {
    const value = (left?.[key] ?? 0) + (right?.[key] ?? 0);

    if (left?.[key] !== undefined || right?.[key] !== undefined) {
      result[key] = value;
    }
  }
  if (left?.cachedTokens !== undefined && right?.cachedTokens !== undefined) {
    result.cachedTokens = left.cachedTokens + right.cachedTokens;
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

export function sumTokenUsage (left: TokenUsage | undefined, right: TokenUsage | undefined): TokenUsage | undefined {
  if (!left) {
    return right;
  }
  if (!right) {
    return left;
  }
  const inputTokens = left.inputTokens === undefined && right.inputTokens === undefined ? undefined : (left.inputTokens ?? 0) + (right.inputTokens ?? 0);
  const outputTokens = left.outputTokens === undefined && right.outputTokens === undefined ? undefined : (left.outputTokens ?? 0) + (right.outputTokens ?? 0);
  const totalTokens = left.totalTokens === undefined && right.totalTokens === undefined ? undefined : (left.totalTokens ?? 0) + (right.totalTokens ?? 0);
  const inputDetails = sumDetails(left.inputDetails, right.inputDetails);
  const outputDetails = sumDetails(left.outputDetails, right.outputDetails);

  return {
    unit: 'tokens', source: left.source,
    ...(inputTokens === undefined ? {} : { inputTokens }),
    ...(outputTokens === undefined ? {} : { outputTokens }),
    ...(totalTokens === undefined ? inputTokens !== undefined && outputTokens !== undefined ? { totalTokens: inputTokens + outputTokens } : {} : { totalTokens }),
    ...(inputDetails ? { inputDetails } : {}),
    ...(outputDetails ? { outputDetails } : {}),
  };
}

function subtractDetails (current?: TokenUsageDetails, baseline?: TokenUsageDetails): TokenUsageDetails | undefined {
  if (!current) {
    return undefined;
  }
  const keys: (keyof TokenUsageDetails)[] = ['textTokens', 'imageTokens', 'audioTokens', 'videoTokens', 'cachedTokens'];
  const result: TokenUsageDetails = {};

  for (const key of keys) {
    const value = current[key];

    if (value !== undefined) {
      if (key === 'cachedTokens' && baseline?.cachedTokens === undefined) {
        continue;
      }
      result[key] = Math.max(0, value - (baseline?.[key] ?? 0));
    }
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

/** Converts a cumulative usage snapshot into the increment since `baseline`. */
export function subtractTokenUsage (current: TokenUsage, baseline: TokenUsage | undefined): TokenUsage {
  if (!baseline) {
    return current;
  }
  const diff = (now?: number, before?: number): number | undefined => now === undefined ? undefined : Math.max(0, now - (before ?? 0));
  const inputTokens = diff(current.inputTokens, baseline.inputTokens);
  const outputTokens = diff(current.outputTokens, baseline.outputTokens);
  const totalTokens = diff(current.totalTokens, baseline.totalTokens);
  const inputDetails = subtractDetails(current.inputDetails, baseline.inputDetails);
  const outputDetails = subtractDetails(current.outputDetails, baseline.outputDetails);

  return {
    unit: 'tokens', source: current.source,
    ...(inputTokens === undefined ? {} : { inputTokens }),
    ...(outputTokens === undefined ? {} : { outputTokens }),
    ...(totalTokens === undefined ? {} : { totalTokens }),
    ...(inputDetails ? { inputDetails } : {}),
    ...(outputDetails ? { outputDetails } : {}),
  };
}
