import * as v from 'valibot';
import { PROTOCOL_VERSION, ProtocolValidationError } from '@galacean/artis-agent-sdk/protocol';

export const nonEmptyString = v.pipe(v.string(), v.minLength(1));

export const boundedString = v.pipe(nonEmptyString, v.maxLength(200));

export const protocolVersion = v.literal(PROTOCOL_VERSION);

export const finiteNumber = v.pipe(v.number(), v.finite());

export const nonNegativeInteger = v.pipe(finiteNumber, v.integer(), v.minValue(0));

export const positiveInteger = v.pipe(finiteNumber, v.integer(), v.minValue(1));

export const jsonObject = v.record(v.string(), v.unknown());

export const stringArray = v.array(nonEmptyString);

const tokenUsageDetailsSchema = v.object({
  textTokens: v.optional(nonNegativeInteger),
  imageTokens: v.optional(nonNegativeInteger),
  audioTokens: v.optional(nonNegativeInteger),
  videoTokens: v.optional(nonNegativeInteger),
  cachedTokens: v.optional(nonNegativeInteger),
});

export const tokenUsageSchema = v.object({
  unit: v.optional(v.literal('tokens')),
  inputTokens: v.optional(nonNegativeInteger),
  outputTokens: v.optional(nonNegativeInteger),
  totalTokens: v.optional(nonNegativeInteger),
  inputDetails: v.optional(tokenUsageDetailsSchema),
  outputDetails: v.optional(tokenUsageDetailsSchema),
  source: v.optional(v.picklist(['provider-reported', 'runtime-reported'])),
});

export const sha256HexSchema = v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/));

export const nullableHash = v.union([v.null(), sha256HexSchema]);

export type ParseResult<T> =
  | { success: true; output: T }
  | { success: false; issues: readonly unknown[] }

export function parseSchema<TSchema extends v.BaseSchema<unknown, unknown, v.BaseIssue<unknown>>> (schema: TSchema, input: unknown, name: string): v.InferOutput<TSchema> {
  const result = v.safeParse(schema, input);

  if (!result.success) {
    throw new ProtocolValidationError(`${name} does not match protocol v${PROTOCOL_VERSION}`);
  }

  return result.output;
}

export function safeParseSchema<TSchema extends v.BaseSchema<unknown, unknown, v.BaseIssue<unknown>>> (schema: TSchema, input: unknown): ParseResult<v.InferOutput<TSchema>> {
  const result = v.safeParse(schema, input);

  if (result.success) {
    return { success: true, output: result.output };
  }

  return { success: false, issues: result.issues };
}
