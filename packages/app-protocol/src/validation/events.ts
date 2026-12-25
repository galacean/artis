import * as v from 'valibot';
import { canvasCommandProposalSchema } from '@galacean/artis-agent-sdk/protocol';
import type { AgentRunEventPayload, RunSSEEvent } from '../events';
import {
  nonEmptyString,
  boundedString,
  protocolVersion,
  finiteNumber,
  nonNegativeInteger,
  positiveInteger,
  tokenUsageSchema,
  parseSchema,
  safeParseSchema,
} from './common';
import type { ParseResult } from './common';
import { canvasRenderRequestSchema, canvasExportRequestSchema } from './canvas';
import { mediaTaskSchema } from './media';
import { interactionRequestSchema } from './interactions';

/** @hidden */
export const agentRunEventPayloadSchema = v.union([
  v.object({ type: v.literal('text_delta'), delta: v.string() }),
  v.object({ type: v.literal('thinking_delta'), delta: v.string() }),
  v.object({ type: v.literal('tool_use'), toolUseId: nonEmptyString, name: nonEmptyString, input: v.unknown() }),
  v.object({ type: v.literal('canvas_command_proposal'), proposal: canvasCommandProposalSchema }),
  v.object({ type: v.literal('plugin_check_request'), requestId: boundedString }),
  v.object({ type: v.literal('canvas_render_request'), request: canvasRenderRequestSchema }),
  v.object({ type: v.literal('canvas_export_request'), request: canvasExportRequestSchema }),
  v.object({ type: v.literal('tool_result'), toolUseId: nonEmptyString, content: v.unknown(), isError: v.optional(v.boolean()) }),
  v.object({ type: v.literal('media_task'), task: mediaTaskSchema, workflowId: v.optional(boundedString) }),
  v.strictObject({ type: v.literal('work_results'), results: v.strictObject({
    confirmed: v.boolean(),
    items: v.pipe(v.array(v.strictObject({
      workId: boundedString, title: v.pipe(nonEmptyString, v.maxLength(256)),
      status: v.picklist(['saved', 'removed', 'invalid', 'conflict', 'unsaved', 'failed', 'unknown']),
      generationId: v.optional(boundedString), revision: v.optional(nonNegativeInteger),
      itemIds: v.array(boundedString), hasSavedVersion: v.boolean(),
      pluginPackage: v.optional(v.strictObject({ hash: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/)), size: nonNegativeInteger })),
      diagnostics: v.pipe(v.array(v.strictObject({ code: boundedString, message: v.pipe(nonEmptyString, v.maxLength(2000)), file: v.optional(v.pipe(nonEmptyString, v.maxLength(512))) })), v.maxLength(20)),
    })), v.maxLength(256)),
  }) }),
  v.strictObject({ type: v.literal('interaction_requested'), interaction: interactionRequestSchema }),
  v.strictObject({
    type: v.literal('interaction_resolved'), interactionId: nonEmptyString, interactionVersion: positiveInteger,
    state: v.picklist(['answered', 'superseded', 'canceled']), responseId: v.optional(nonEmptyString),
  }),
  v.strictObject({
    type: v.literal('creative_session_updated'), sessionId: nonEmptyString, briefVersion: positiveInteger,
    state: nonEmptyString, pendingInteractionId: v.optional(nonEmptyString),
  }),
  v.strictObject({
    type: v.literal('plugin'), pluginId: boundedString, version: positiveInteger,
    name: boundedString, summary: nonEmptyString, data: v.record(v.string(), v.unknown()),
  }),
  v.object({ type: v.literal('status'), status: nonEmptyString, message: v.optional(v.string()) }),
  v.object({
    type: v.literal('usage'),
    usageId: v.optional(nonEmptyString),
    durationMs: v.optional(nonNegativeInteger),
    usage: v.optional(tokenUsageSchema),
  }),
  v.object({
    type: v.literal('model_request'),
    request: v.object({
      runtimeId: nonEmptyString,
      model: v.optional(v.string()),
      reasoning: v.optional(v.string()),
      providerProfileId: v.optional(v.string()),
      canvasRevision: v.optional(finiteNumber),
      systemPrompt: v.optional(v.string()),
      prompt: v.optional(v.string()),
      promptTruncated: v.optional(v.boolean()),
      messagesTruncated: v.optional(v.boolean()),
      messages: v.optional(v.array(v.object({ role: nonEmptyString, content: v.unknown() }))),
      tools: v.optional(v.array(v.object({ name: nonEmptyString, description: v.optional(v.string()), schema: v.optional(v.unknown()) }))),
      contextStats: v.optional(v.object({
        mode: v.picklist(['seed', 'resume', 'update', 'receipt', 'reseed', 'api']),
        resumeInvalidationReason: v.optional(nonEmptyString),
        nativeSessionReused: v.boolean(), stableIncluded: v.boolean(), stableHash: nonEmptyString,
        bootstrapBytes: nonNegativeInteger, turnContextBytes: nonNegativeInteger,
        transcriptBytes: nonNegativeInteger, skillBodyBytes: nonNegativeInteger,
        schemaBytes: nonNegativeInteger, requestBytes: nonNegativeInteger,
      })),
    }),
  }),
]);

/** @hidden */
export const runSSEEventSchema = v.union([
  v.object({
    protocolVersion,
    eventId: nonNegativeInteger,
    occurredAt: nonEmptyString,
    runId: nonEmptyString,
    type: v.literal('start'),
    payload: v.object({ conversationId: nonEmptyString, runtimeId: nonEmptyString }),
  }),
  v.object({
    protocolVersion,
    eventId: nonNegativeInteger,
    occurredAt: nonEmptyString,
    runId: nonEmptyString,
    type: v.literal('agent'),
    payload: agentRunEventPayloadSchema,
  }),
  v.object({
    protocolVersion,
    eventId: nonNegativeInteger,
    occurredAt: nonEmptyString,
    runId: nonEmptyString,
    type: v.literal('diagnostic'),
    payload: v.object({ code: nonEmptyString, message: nonEmptyString }),
  }),
  v.object({
    protocolVersion,
    eventId: nonNegativeInteger,
    occurredAt: nonEmptyString,
    runId: nonEmptyString,
    type: v.literal('error'),
    payload: v.object({ code: nonEmptyString, message: nonEmptyString, retryable: v.optional(v.boolean()) }),
  }),
  v.object({
    protocolVersion,
    eventId: nonNegativeInteger,
    occurredAt: nonEmptyString,
    runId: nonEmptyString,
    type: v.literal('end'),
    payload: v.object({ reason: v.picklist(['suspended', 'completed', 'failed', 'canceled']) }),
  }),
]);

/** Parse the business payload from the task event. Throw an exception when encountering an event that does not conform to the protocol. */
export function parseAgentRunEventPayload (input: unknown): AgentRunEventPayload {
  return parseSchema(agentRunEventPayloadSchema, input, 'AgentRunEventPayload') as AgentRunEventPayload;
}

/** Attempt to parse task flow events. Read `output` or `issues` when `success` is read from the event. Format errors do not throw exceptions. */
export function safeParseRunSSEEvent (input: unknown): ParseResult<RunSSEEvent> {
  return safeParseSchema(runSSEEventSchema, input) as ParseResult<RunSSEEvent>;
}
