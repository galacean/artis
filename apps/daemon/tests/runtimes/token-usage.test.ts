import { describe, expect, it } from 'vitest';
import { normalizeOpenAITokenUsage, subtractTokenUsage, sumTokenUsage } from '@galacean/artis-app-server/usage/openai-token-usage';

describe('OpenAI-compatible token usage normalization', () => {
  it('keeps usage unavailable when the provider did not return token counts', () => {
    expect(normalizeOpenAITokenUsage(undefined, 'provider-reported')).toBeUndefined();
    expect(normalizeOpenAITokenUsage({ total_tokens: -1, prompt_tokens: 2.5 }, 'provider-reported')).toBeUndefined();
  });

  it('preserves total-only usage and derives total only when both sides are present', () => {
    expect(normalizeOpenAITokenUsage({ total_tokens: 221 }, 'provider-reported')).toEqual({
      unit: 'tokens', source: 'provider-reported', totalTokens: 221,
    });
    expect(normalizeOpenAITokenUsage({ prompt_tokens: 25, completion_tokens: 196 }, 'provider-reported')).toEqual({
      unit: 'tokens', source: 'provider-reported', inputTokens: 25, outputTokens: 196, totalTokens: 221,
    });
  });

  it('keeps cache and modality details as breakdowns without adding them to totals', () => {
    const first = normalizeOpenAITokenUsage({
      input_tokens: 25, output_tokens: 196, total_tokens: 221,
      input_tokens_details: { text_tokens: 10, image_tokens: 15, cached_input_tokens: 4 },
      output_tokens_details: { text_tokens: 196 },
    }, 'runtime-reported');

    expect(first).toEqual({
      unit: 'tokens', source: 'runtime-reported', inputTokens: 25, outputTokens: 196, totalTokens: 221,
      inputDetails: { textTokens: 10, imageTokens: 15, cachedTokens: 4 }, outputDetails: { textTokens: 196 },
    });
    const second = normalizeOpenAITokenUsage({ input_tokens: 5, output_tokens: 2, input_tokens_details: { cached_tokens: 3 } }, 'runtime-reported');

    expect(sumTokenUsage(first, second)).toMatchObject({
      inputTokens: 30, outputTokens: 198, totalTokens: 228, inputDetails: { cachedTokens: 7 },
    });
  });

  it('keeps cached usage unknown instead of inventing zero or a partial count', () => {
    expect(normalizeOpenAITokenUsage({ input_tokens: 25, input_tokens_details: { text_tokens: 25 } }, 'provider-reported')).toEqual({
      unit: 'tokens', source: 'provider-reported', inputTokens: 25,
      inputDetails: { textTokens: 25 },
    });

    const unknown = { unit: 'tokens' as const, source: 'runtime-reported' as const, inputTokens: 100, inputDetails: { textTokens: 100 } };
    const cached = { unit: 'tokens' as const, source: 'runtime-reported' as const, inputTokens: 120, inputDetails: { textTokens: 120, cachedTokens: 20 } };

    expect(sumTokenUsage(unknown, cached)?.inputDetails).not.toHaveProperty('cachedTokens');
    expect(subtractTokenUsage(cached, unknown).inputDetails).not.toHaveProperty('cachedTokens');
  });

  it('converts a cumulative snapshot into an increment', () => {
    const baseline = { unit: 'tokens' as const, source: 'runtime-reported' as const, inputTokens: 100, outputTokens: 10, totalTokens: 110 };
    const current = { unit: 'tokens' as const, source: 'runtime-reported' as const, inputTokens: 180, outputTokens: 14, totalTokens: 194 };

    expect(subtractTokenUsage(current, baseline)).toEqual({ unit: 'tokens', source: 'runtime-reported', inputTokens: 80, outputTokens: 4, totalTokens: 84 });
    expect(subtractTokenUsage(current, undefined)).toBe(current);
  });
});
