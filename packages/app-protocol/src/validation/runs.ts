import * as v from 'valibot';
import { ProtocolValidationError, canvasSnapshotSchema, parseCanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import type { AgentId, CreateRunRequest, RunTask, UpsertProviderProfileRequest } from '../api';
import { nonEmptyString, boundedString, protocolVersion, finiteNumber, nonNegativeInteger, stringArray, parseSchema } from './common';
import { assetAttachments } from './media';
import { MAX_ATTACHMENT_FILES } from '../project-files';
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

export const MAX_ANNOTATIONS = 12;
export const MAX_NOTE_LENGTH = 500;
const noteCoordinate = v.pipe(finiteNumber, v.minValue(-1e8), v.maxValue(1e8));
const point = v.strictTuple([noteCoordinate, noteCoordinate]);
const annotationLabel = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200), v.regex(/^[^\p{Cc}\u202a-\u202e\u2066-\u2069]+$/u));
const unit = v.pipe(finiteNumber, v.minValue(0), v.maxValue(1));
const annotationScalar = v.union([v.pipe(v.string(), v.maxLength(256)), finiteNumber, v.boolean()]);
const annotationMetadata = v.pipe(
  v.record(v.pipe(v.string(), v.regex(/^[a-zA-Z][\w -]{0,63}$/), v.check(key => key !== 'constructor' && key !== 'prototype')),
    v.nullable(annotationScalar)),
  v.maxEntries(6),
  v.check(data => new TextEncoder().encode(JSON.stringify(data)).length <= 2048),
);
const subjectSchema = v.strictObject({
  surfaceId: annotationLabel, id: annotationLabel, label: v.optional(annotationLabel),
  role: v.optional(annotationLabel), metadata: v.optional(annotationMetadata), version: v.optional(annotationLabel),
  rect: v.optional(v.pipe(v.strictTuple([unit, unit, unit, unit]),
    v.check(([x, y, w, h]) => w > 0 && h > 0 && x + w <= 1.000001 && y + h <= 1.000001))),
});

export function parseAnnotationSubject(input: unknown) {
  return parseSchema(subjectSchema, input, 'AnnotationSubject');
}

const annotationControlChange = v.pipe(v.strictObject({
  id: annotationLabel, label: annotationLabel,
  reference: v.optional(v.pipe(v.string(), v.regex(/^[a-zA-Z0-9_./:@$#-]{1,80}$/))),
  previous: annotationScalar, value: annotationScalar,
}), v.check(change => typeof change.previous === typeof change.value && change.previous !== change.value));

const annotationContextFields = {
  subject: v.optional(subjectSchema),
  controls: v.optional(v.pipe(v.array(annotationControlChange), v.minLength(1), v.maxLength(12),
    v.check(changes => new Set(changes.map(change => change.id)).size === changes.length))),
};
const annotationContextSchema = v.strictObject(annotationContextFields);

export function isAnnotationContext(input: unknown): boolean {
  return v.is(annotationContextSchema, input);
}

export const annotationsSchema = v.strictObject({
  notes: v.pipe(v.array(v.strictObject({
    id: boundedString,
    text: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(MAX_NOTE_LENGTH)),
    space: v.picklist(['element', 'canvas']),
    elementIds: v.pipe(v.array(boundedString), v.maxLength(100)),
    points: v.union([v.strictTuple([point]), v.strictTuple([point, point, point, point])]),
    label: v.optional(v.pipe(v.string(), v.maxLength(240))),
    workId: v.optional(boundedString),
    generationId: v.optional(boundedString),
    ...annotationContextFields,
  })), v.minLength(1), v.maxLength(MAX_ANNOTATIONS)),
  schematic: v.optional(v.boolean()),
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
  annotations: v.optional(annotationsSchema),
  annotationPreview: v.optional(v.pipe(v.string(), v.maxLength(10_666_668), v.regex(/^iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/))),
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

  if (request.annotations) {
    const { notes } = request.annotations;
    const ids = new Set(request.canvasElementIds);
    const seen = new Set<string>();

    for (const note of notes) {
      if (!note.id.trim() || seen.has(note.id) || new Set(note.elementIds).size !== note.elementIds.length ||
        note.elementIds.some(id => !ids.has(id)) ||
        (note.space === 'element' && (note.elementIds.length !== 1 || note.points.flat().some(n => n < 0 || n > 1))) ||
        (note.controls && !note.subject) ||
        (note.space === 'canvas' && (note.subject || note.workId !== undefined || note.generationId !== undefined))) {
        throw new ProtocolValidationError('Invalid annotation target or duplicate annotation');
      }
      seen.add(note.id);
    }
  }
  if (request.annotationPreview !== undefined && (!request.annotations || (request.attachments?.length ?? 0) >= MAX_ATTACHMENT_FILES)) {
    throw new ProtocolValidationError('An annotation preview requires notes and one free attachment slot');
  }

  return { ...request, canvasSnapshot: parseCanvasSnapshot(request.canvasSnapshot) };
}

/** Verify the configuration of newly added or updated model service providers. */
export function parseUpsertProviderProfileRequest (input: unknown): UpsertProviderProfileRequest {
  return parseSchema(upsertProviderProfileRequestSchema, input, 'UpsertProviderProfileRequest');
}
