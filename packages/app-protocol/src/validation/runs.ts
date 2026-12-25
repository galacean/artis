import * as v from 'valibot';
import { ProtocolValidationError, canvasSnapshotSchema, parseCanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import type { AgentId, CreateRunRequest, RunTask, UpsertProviderProfileRequest } from '../api';
import { nonEmptyString, boundedString, protocolVersion, finiteNumber, nonNegativeInteger, stringArray, parseSchema } from './common';
import { assetAttachments } from './media';
import { SUPPORTED_LOCALE_IDS } from '../locale';

const agentIdSchema = v.picklist(['agent', 'plugin']);

const providerMaxTokens = v.pipe(finiteNumber, v.integer(), v.minValue(1), v.maxValue(1_048_576));

const MAX_MESSAGE_LENGTH = 16_000;

const runtimeModelId = v.pipe(v.string(), v.minLength(1), v.maxLength(256), v.regex(/^[A-Za-z0-9][A-Za-z0-9._:/@-]*$/));

const runtimeReasoningId = v.pipe(v.string(), v.minLength(1), v.maxLength(64), v.regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/));

/** @hidden */
export const runTaskSchema = v.union([
  v.strictObject({
    kind: v.literal('agent'),
    pluginPreferences: v.optional(v.record(boundedString, v.unknown())),
    regenerateExport: v.optional(v.strictObject({
      format: v.picklist(['png', 'jpeg', 'webp', 'mp4', 'gif', 'ge', 'psd', 'zip']),
      itemIds: v.pipe(v.array(nonEmptyString), v.minLength(1), v.maxLength(20)),
    })),
  }),
  v.strictObject({
    kind: v.literal('plugin'),
    pluginId: boundedString,
    action: boundedString,
    input: v.record(nonEmptyString, v.unknown()),
  }),
]);

const agentTaskSchema = v.strictObject({
  agentId: agentIdSchema,
  task: runTaskSchema,
});

/** @hidden */
export const createRunRequestSchema = v.strictObject({
  protocolVersion,
  projectId: nonEmptyString,
  conversationId: nonEmptyString,
  clientRequestId: nonEmptyString,
  message: v.pipe(v.string(), v.maxLength(MAX_MESSAGE_LENGTH)),
  locale: v.optional(v.picklist(SUPPORTED_LOCALE_IDS)),
  attachments: v.optional(assetAttachments),
  runtimeId: nonEmptyString,
  agentId: agentIdSchema,
  task: runTaskSchema,
  canvasRevision: nonNegativeInteger,
  canvasVersion: nonNegativeInteger,
  canvasContentHash: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/)),
  canvasSnapshot: canvasSnapshotSchema,
  canvasElementIds: v.optional(v.pipe(stringArray, v.maxLength(100))),
  modelConfigRef: v.optional(nonEmptyString),
  runtimeModel: v.optional(v.object({
    model: v.optional(runtimeModelId),
    reasoning: v.optional(runtimeReasoningId),
  })),
});

const providerProfileInputSchema = v.object({
  id: nonEmptyString,
  displayName: nonEmptyString,
  protocol: v.literal('openai-compatible'),
  baseUrl: nonEmptyString,
  maxTokens: v.optional(providerMaxTokens),
  model: v.pipe(v.string(), v.maxLength(128)),
  presetId: v.optional(nonEmptyString),
  apiKey: v.optional(v.string()),
});

const upsertProviderProfileRequestSchema = v.object({
  protocolVersion,
  profile: providerProfileInputSchema,
});

/** Parse the general Agent task or specify the plugin action. */
export function parseRunTask (input: unknown): RunTask {
  return parseSchema(runTaskSchema, input, 'RunTask');
}

/** Validate the task executor identifier, accepting only agent or plugin. */
export function parseAgentId (input: unknown): AgentId {
  return parseSchema(agentIdSchema, input, 'AgentId');
}

/** Simultaneously validate the execution party and the task type. The plugin execution party must provide the plugin task. */
export function parseAgentTask (input: unknown): { agentId: AgentId; task: RunTask } {
  const selection = parseSchema(agentTaskSchema, input, 'AgentTask');

  if (selection.agentId === 'plugin' && selection.task.kind !== 'plugin') {
    throw new ProtocolValidationError('plugin agent requires a plugin task');
  }

  return selection;
}

/** Verify the new task and its canvas snapshot. An exception is thrown if the target element ID is duplicated or if the plugin execution is paired with a non-plugin task. */
export function parseCreateRunRequest (input: unknown): CreateRunRequest {
  const request = parseSchema(createRunRequestSchema, input, 'CreateRunRequest');

  parseAgentTask({ agentId: request.agentId, task: request.task });
  if (request.canvasElementIds && new Set(request.canvasElementIds).size !== request.canvasElementIds.length) {
    throw new ProtocolValidationError('canvasElementIds must not contain duplicates');
  }

  return { ...request, canvasSnapshot: parseCanvasSnapshot(request.canvasSnapshot) };
}

/** Verify the configuration of newly added or updated model service providers. */
export function parseUpsertProviderProfileRequest (input: unknown): UpsertProviderProfileRequest {
  return parseSchema(upsertProviderProfileRequestSchema, input, 'UpsertProviderProfileRequest');
}
