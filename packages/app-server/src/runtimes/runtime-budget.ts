/** Set the model input token number, tool rounds, request/response byte limit. */
export type RuntimeBudgetOptions = {
  maxInputTokens?: number;
  maxToolRounds?: number;
  maxOutputBytes?: number;
  maxToolResultBytes?: number;
  maxRequestBytes?: number;
}

export type RuntimeContextMessage = Record<string, unknown>

/** An error is reported when the resource budget configured for running exceeds the limit. */
export class RuntimeBudgetError extends Error {
  constructor (readonly code: string, message: string) {
    super(message);
    this.name = 'RuntimeBudgetError';
  }
}

function recordOf (value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

export function estimateRuntimeTokens (message: RuntimeContextMessage): number {
  let imageReserve = 0;
  const content = Array.isArray(message.content) ? message.content.map((part: unknown): unknown => {
    if (recordOf(part)?.type !== 'image_url') {
      return part;
    }
    imageReserve += 4096;

    return { type: 'image_url', image_url: { url: '[image]' } };
  }) : message.content;

  return Buffer.byteLength(JSON.stringify({ ...message, content })) + 16 + imageReserve;
}

function completedToolGroups (messages: RuntimeContextMessage[], protectedIndex: number): { start: number; end: number }[] {
  const groups: { start: number; end: number }[] = [];

  for (let index = protectedIndex + 1; index < messages.length; index += 1) {
    const message = messages[index];

    if (message.role !== 'assistant' || !Array.isArray(message.tool_calls) || message.tool_calls.length === 0) {
      continue;
    }
    const ids = message.tool_calls.map(call => recordOf(call)?.id);
    let end = index + 1;
    const results: unknown[] = [];

    while (messages[end]?.role === 'tool') {
      results.push(messages[end].tool_call_id);
      end += 1;
    }
    if (ids.some(id => typeof id !== 'string') || new Set(ids).size !== ids.length ||
        results.length !== ids.length || new Set(results).size !== ids.length || results.some(id => !ids.includes(id))) {
      continue;
    }
    while (messages[end]?.role === 'user') {
      end += 1;
    }
    groups.push({ start: index, end });
    index = end - 1;
  }

  return groups;
}

/** Limit the input size, request size, number of tool invocations, and output byte count. */
export class RuntimeBudget {
  readonly limits: Required<RuntimeBudgetOptions>;
  private toolRounds = 0;
  private outputBytes = 0;

  constructor (options: RuntimeBudgetOptions = {}) {
    this.limits = {
      maxInputTokens: options.maxInputTokens ?? 256_000,
      maxToolRounds: options.maxToolRounds ?? 64,
      maxOutputBytes: options.maxOutputBytes ?? 2 * 1024 * 1024,
      maxToolResultBytes: options.maxToolResultBytes ?? 256 * 1024,
      maxRequestBytes: options.maxRequestBytes ?? 32 * 1024 * 1024,
    };
    if (!Object.values(this.limits).every(value => Number.isSafeInteger(value) && value > 0)) {
      throw new RangeError('Runtime budget limits must be positive integers.');
    }
  }

  fitMessages (messages: RuntimeContextMessage[], protectedMessage: RuntimeContextMessage, toolSchema?: unknown): RuntimeContextMessage[] {
    const retained = [...messages];
    const referenceKeys = [
      'proposalId', 'receipt', 'workflowId', 'actionId', 'stateVersion',
      'taskId', 'status', 'errorCode', 'outputOmitted', 'sessionId', 'briefVersion', 'interactionId',
    ];
    let lastToolIndex = -1;

    for (let index = retained.length - 1; index >= 0; index -= 1) {
      if (retained[index].role === 'tool') {
        lastToolIndex = index;

        break;
      }
    }

    const compactOlderThresholdBytes = Math.min(this.limits.maxToolResultBytes, 4 * 1024);

    for (let index = 0; index < retained.length; index += 1) {
      const message = retained[index];

      if (message.role !== 'tool' || typeof message.content !== 'string') {
        continue;
      }
      const byteLength = Buffer.byteLength(message.content, 'utf8');
      const threshold = index < lastToolIndex ? compactOlderThresholdBytes : this.limits.maxToolResultBytes;

      if (byteLength <= threshold) {
        continue;
      }
      try {
        const result = recordOf(JSON.parse(message.content));

        if (!result) {
          continue;
        }
        const compact = Object.fromEntries(referenceKeys.flatMap(key => result[key] === undefined ? [] : [[key, result[key]]]));

        if (Object.keys(compact).length > 0) {
          retained[index] = { ...message, content: JSON.stringify({ toolResultCompacted: true, ...compact }) };
        }
      } catch {
        // Non-JSON tool output is handled by the existing byte cap below.
      }
    }

    const schemaTokens = toolSchema === undefined ? 0 : Buffer.byteLength(JSON.stringify(toolSchema));
    const costs = new Map(retained.map(message => [message, estimateRuntimeTokens(message)]));
    let tokens = schemaTokens + retained.reduce((total, message) => total + costs.get(message)!, 0);
    const remove = (start: number, count: number): void => {
      for (const message of retained.splice(start, count)) {
        tokens -= costs.get(message)!;
      }
    };

    while (tokens > this.limits.maxInputTokens) {
      const protectedIndex = retained.indexOf(protectedMessage);
      const oldest = retained.findIndex(message => message.role !== 'system');

      if (oldest >= 0 && oldest < protectedIndex) {
        let end = oldest + 1;

        while (end < protectedIndex && retained[end].role !== 'user') {
          end += 1;
        }
        remove(oldest, end - oldest);
        continue;
      }
      const groups = completedToolGroups(retained, protectedIndex);

      if (protectedIndex >= 0 && groups.length > 1) {
        const group = groups[0];

        remove(group.start, group.end - group.start);
        continue;
      }
      throw new RuntimeBudgetError('CONTEXT_BUDGET_EXCEEDED', 'The current request and required context exceed the configured input budget. Reduce the request or context size.');
    }

    return retained;
  }

  toolRound (): void {
    if (this.toolRounds >= this.limits.maxToolRounds) {
      throw new RuntimeBudgetError('TOOL_ROUND_LIMIT', 'The run reached its configured tool-round limit.');
    }
    this.toolRounds += 1;
  }

  output (value: string): void {
    this.outputBytes += Buffer.byteLength(value);
    if (this.outputBytes > this.limits.maxOutputBytes) {
      throw new RuntimeBudgetError('OUTPUT_LIMIT_EXCEEDED', 'The run exceeded its configured output byte limit.');
    }
  }

  toolResult (value: unknown): string {
    const serialized = JSON.stringify(value);

    if (Buffer.byteLength(serialized) <= this.limits.maxToolResultBytes) {
      return serialized;
    }

    const marker = JSON.stringify({ outputOmitted: true, originalBytes: Buffer.byteLength(serialized), message: 'The tool output exceeded the context limit. Read a smaller page or narrower context; do not repeat a committed or paid action.' });
    const omitted = Buffer.byteLength(marker) <= this.limits.maxToolResultBytes ? marker : JSON.stringify({ outputOmitted: true });

    if (Buffer.byteLength(omitted) > this.limits.maxToolResultBytes) {
      throw new RuntimeBudgetError('TOOL_RESULT_LIMIT', 'The configured tool output limit cannot contain an omission marker.');
    }

    return omitted;
  }

  request (body: string): void {
    if (Buffer.byteLength(body) > this.limits.maxRequestBytes) {
      throw new RuntimeBudgetError('REQUEST_SIZE_LIMIT', 'The serialized model request exceeded its configured byte limit.');
    }
  }
}
