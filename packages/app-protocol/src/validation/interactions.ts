import * as v from 'valibot';
import { toJsonSchema } from '@valibot/to-json-schema';
import { canvasSnapshotSchema, parseCanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import type { FieldAnswer, InteractionRequest, InteractionRequestDraft, InteractionResponse, InteractionResponseSubmission } from '../interaction';
import { finiteNumber, nonEmptyString, positiveInteger, protocolVersion, nonNegativeInteger, parseSchema } from './common';
import { SUPPORTED_LOCALE_IDS } from '../locale';

const MAX_INTERACTION_BYTES = 64 * 1024;
const MAX_INTERACTION_SUBMISSION_BYTES = 32 * 1024 * 1024;
const MAX_PAGES = 5;
const MAX_FIELDS = 15;
const MAX_OPTIONS = 20;
const identifier = v.pipe(nonEmptyString, v.maxLength(128));
const hash = v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/));
const optionSchema = v.strictObject({
  id: identifier,
  label: v.pipe(nonEmptyString, v.minLength(2), v.maxLength(300)),
  description: v.optional(v.pipe(v.string(), v.maxLength(1000))),
  recommended: v.optional(v.boolean()),
  value: v.optional(v.record(v.string(), v.unknown())),
});
const selectField = {
  options: v.pipe(v.array(optionSchema), v.maxLength(MAX_OPTIONS)),
  allowCustom: v.optional(v.boolean()),
};
const fieldBase = {
  fieldId: identifier,
  factKey: identifier,
  label: v.pipe(nonEmptyString, v.minLength(2), v.maxLength(300)),
  description: v.optional(v.pipe(v.string(), v.maxLength(1000))),
  required: v.boolean(),
};
const singleSelectFieldSchema = v.strictObject({ ...fieldBase, type: v.literal('single-select'), ...selectField });
const multiSelectFieldSchema = v.strictObject({
    ...fieldBase, type: v.literal('multi-select'), ...selectField,
    minSelected: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_OPTIONS))),
    maxSelected: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_OPTIONS))),
  });
const textFieldSchema = v.strictObject({
    ...fieldBase, type: v.picklist(['text', 'textarea']),
    minLength: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(16_000))),
    maxLength: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(16_000))),
  });
const numberFieldSchema = v.strictObject({
    ...fieldBase, type: v.literal('number'), min: v.optional(finiteNumber), max: v.optional(finiteNumber),
    step: v.optional(v.pipe(finiteNumber, v.minValue(Number.MIN_VALUE))),
  });
const booleanFieldSchema = v.strictObject({ ...fieldBase, type: v.literal('boolean') });
const contentReviewFieldSchema = v.strictObject({ ...fieldBase, type: v.literal('content-review'), maxLength: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(16_000))) });
const fieldSchema = v.union([singleSelectFieldSchema, multiSelectFieldSchema, textFieldSchema, numberFieldSchema, booleanFieldSchema, contentReviewFieldSchema]);
const interactionBase = {
  protocol: v.literal('artis-interaction'),
  version: v.literal(1),
  interactionId: identifier,
  interactionVersion: positiveInteger,
  sessionId: identifier,
  projectId: identifier,
  conversationId: identifier,
  sourceRunId: identifier,
  briefVersion: positiveInteger,
  title: v.pipe(nonEmptyString, v.minLength(2), v.maxLength(300)),
  description: v.optional(v.pipe(v.string(), v.maxLength(2000))),
};

/** @hidden */
export const interactionRequestSchema = v.strictObject({
  ...interactionBase,
  kind: v.literal('collect'),
  pages: v.pipe(v.array(v.strictObject({
    pageId: identifier,
    fields: v.pipe(v.array(fieldSchema), v.maxLength(MAX_FIELDS)),
  })), v.minLength(1), v.maxLength(MAX_PAGES)),
});
/** @hidden */
export const interactionRequestDraftSchema = v.strictObject({
  kind: v.literal('collect'),
  title: v.pipe(nonEmptyString, v.minLength(2), v.maxLength(300)),
  description: v.optional(v.pipe(v.string(), v.maxLength(2000))),
  pages: v.pipe(
    v.array(v.strictObject({ pageId: identifier, fields: v.pipe(v.array(fieldSchema), v.minLength(1), v.maxLength(MAX_FIELDS)) })),
    v.minLength(1),
    v.maxLength(MAX_PAGES),
  ),
});

const answerValueSchema = v.union([
  v.strictObject({ kind: v.literal('option'), optionId: identifier }),
  v.strictObject({ kind: v.literal('options'), optionIds: v.pipe(v.array(identifier), v.maxLength(MAX_OPTIONS)) }),
  v.strictObject({ kind: v.picklist(['custom', 'text']), value: v.pipe(v.string(), v.maxLength(16_000)) }),
  v.strictObject({ kind: v.literal('number'), value: finiteNumber }),
  v.strictObject({ kind: v.literal('boolean'), value: v.boolean() }),
]);
const responseBase = {
  protocol: v.literal('artis-interaction'),
  version: v.literal(1),
  interactionId: identifier,
  expectedInteractionVersion: positiveInteger,
  expectedBriefVersion: positiveInteger,
  clientRequestId: identifier,
};

/** @hidden */
export const interactionResponseSchema = v.union([
  v.strictObject({
    ...responseBase, action: v.literal('submit'),
    answers: v.pipe(v.array(v.strictObject({ fieldId: identifier, value: answerValueSchema })), v.maxLength(MAX_FIELDS)),
  }),
  v.strictObject({ ...responseBase, action: v.literal('revise'), message: v.pipe(nonEmptyString, v.maxLength(16_000)) }),
  v.strictObject({ ...responseBase, action: v.literal('cancel') }),
]);
/** @hidden */
export const interactionResponseSubmissionSchema = v.strictObject({
  protocolVersion,
  response: interactionResponseSchema,
  locale: v.optional(v.picklist(SUPPORTED_LOCALE_IDS)),
  canvasCapture: v.optional(v.pipe(v.strictObject({
    canvasRevision: nonNegativeInteger,
    canvasVersion: nonNegativeInteger,
    canvasContentHash: hash,
    canvasSnapshot: canvasSnapshotSchema,
  }), v.check(capture => capture.canvasSnapshot.canvasRevision === capture.canvasRevision))),
});

function assertBoundedSize (input: unknown, maximumBytes = MAX_INTERACTION_BYTES): void {
  if (new TextEncoder().encode(JSON.stringify(input)).byteLength > maximumBytes) {
    throw new Error(`Interaction payload exceeds ${maximumBytes} bytes.`);
  }
}

function assertUnique (values: string[], label: string): void {
  if (new Set(values).size !== values.length) {
    throw new Error(`${label} must be unique.`);
  }
}

/** Generate a complete JSON Schema with identifiers and version numbers. */
export function createInteractionRequestJSONSchema (): Record<string, unknown> {
  const { $schema: _schema, ...schema } = toJsonSchema(interactionRequestSchema, {
    target: 'draft-07',
    overrideAction: ({ valibotAction, jsonSchema }) => valibotAction.type === 'finite' ? jsonSchema : undefined,
  });

  return schema;
}

/** Generate an Interact Draft JSON Schema for model output, followed by the host filling in the version and identifier. */
export function createInteractionRequestDraftJSONSchema (): Record<string, unknown> {
  const { $schema: _schema, ...schema } = toJsonSchema(interactionRequestDraftSchema, {
    target: 'draft-07',
    overrideAction: ({ valibotAction, jsonSchema }) => valibotAction.type === 'finite' ? jsonSchema : undefined,
  });

  return schema;
}

/** Generate a JSON Schema for the Constraint Interactions Response Format. */
export function createInteractionResponseJSONSchema (): Record<string, unknown> {
  const { $schema: _schema, ...schema } = toJsonSchema(interactionResponseSchema, {
    target: 'draft-07',
    overrideAction: ({ valibotAction, jsonSchema }) => valibotAction.type === 'finite' ? jsonSchema : undefined,
  });

  return schema;
}

/** Validate an interaction request that includes a session identifier and version. */
export function parseInteractionRequest (input: unknown): InteractionRequest {
  assertBoundedSize(input);
  const request = parseSchema(interactionRequestSchema, input, 'InteractionRequest');

  const fields = request.pages.flatMap(page => page.fields);

  if (fields.length > MAX_FIELDS) {
    throw new Error(`Interaction supports at most ${MAX_FIELDS} fields.`);
  }
  assertUnique(request.pages.map(page => page.pageId), 'pageId');
  assertUnique(fields.map(field => field.fieldId), 'fieldId');
  assertUnique(fields.map(field => field.factKey), 'factKey');
  for (const field of fields) {
    if ('options' in field) {
      assertUnique(field.options.map(option => option.id), 'option id');
      if (field.required && field.options.length === 0 && !field.allowCustom) {
        throw new Error(`Required field ${field.fieldId} needs options or a custom answer.`);
      }
    }
    if (field.type === 'multi-select' && field.minSelected !== undefined && field.maxSelected !== undefined && field.minSelected > field.maxSelected) {
      throw new Error('minSelected must not exceed maxSelected.');
    }
    if ((field.type === 'number' && field.min !== undefined && field.max !== undefined && field.min > field.max) ||
        (field.type === 'text' || field.type === 'textarea') && field.minLength !== undefined && field.maxLength !== undefined && field.minLength > field.maxLength) {
      throw new Error('Minimum value must not exceed maximum value.');
    }
  }

  return request;
}

/** Validate the draft of the interaction that has not been bound to a session or version. */
export function parseInteractionRequestDraft (input: unknown): InteractionRequestDraft {
  assertBoundedSize(input);
  if (input !== null && typeof input === 'object' && !Array.isArray(input)) {
    const pages = (input as Record<string, unknown>).pages;

    if (Array.isArray(pages)) {
      for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
        const page: unknown = (pages as unknown[])[pageIndex];
        const fields = page !== null && typeof page === 'object' && !Array.isArray(page)
          ? (page as Record<string, unknown>).fields
          : undefined;

        if (!Array.isArray(fields)) {
          continue;
        }
        if (fields.length === 0) {
          throw new Error(`InteractionRequestDraft invalid at pages/${pageIndex}/fields: Each page must include at least one complete field object; empty fields arrays are not valid. Example: {"fieldId":"purpose","factKey":"purpose","label":"页面主题","required":true,"type":"single-select","options":[{"id":"brand","label":"品牌介绍"}]}`);
        }
        for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
          const field: unknown = (fields as unknown[])[fieldIndex];

          if (field === null || typeof field !== 'object' || Array.isArray(field)) {
            continue;
          }
          const fieldRecord = field as Record<string, unknown>;
          const requiredProperties = ['fieldId', 'factKey', 'label', 'required', 'type'];

          if (fieldRecord.type === 'single-select' || fieldRecord.type === 'multi-select') {
            requiredProperties.push('options');
          }
          const missingProperties = requiredProperties.filter(property => !(property in fieldRecord));

          if (missingProperties.length > 0) {
            throw new Error(`InteractionRequestDraft invalid at pages/${pageIndex}/fields/${fieldIndex}: Missing required field properties: ${missingProperties.join(', ')}. Each field must be a complete field object; empty objects are not valid. Example: {"fieldId":"purpose","factKey":"purpose","label":"页面主题","required":true,"type":"single-select","options":[{"id":"brand","label":"品牌介绍"}]}`);
          }
        }
      }
    }
  }
  const parsed = v.safeParse(interactionRequestDraftSchema, input);

  if (!parsed.success) {
    const issue = parsed.issues[0];
    const path = issue.path?.map(segment => String(segment.key)).join('/') || '/';

    throw new Error(`InteractionRequestDraft invalid at ${path}: ${issue.message}`);
  }

  return parsed.output;
}

/** Analyze user responses specific to a particular interaction request. */
export function parseInteractionResponse (input: unknown): InteractionResponse {
  assertBoundedSize(input);
  const response = parseSchema(interactionResponseSchema, input, 'InteractionResponse');

  if (response.action === 'submit') {
    assertUnique(response.answers.map(answer => answer.fieldId), 'answer fieldId');
    for (const answer of response.answers) {
      if (answer.value.kind === 'options') {
        assertUnique(answer.value.optionIds, 'answer optionId');
      }
    }
  }

  return response;
}

/** Validate the interaction response data submitted to the service. */
export function parseInteractionResponseSubmission (input: unknown): InteractionResponseSubmission {
  assertBoundedSize(input, MAX_INTERACTION_SUBMISSION_BYTES);
  const submission = parseSchema(interactionResponseSubmissionSchema, input, 'InteractionResponseSubmission');
  const base = {
    protocolVersion: submission.protocolVersion,
    response: parseInteractionResponse(submission.response),
    ...(submission.locale ? { locale: submission.locale } : {}),
  };

  if (!submission.canvasCapture) {
    return base;
  }
  const canvasCapture: NonNullable<InteractionResponseSubmission['canvasCapture']> = {
    canvasRevision: submission.canvasCapture.canvasRevision,
    canvasVersion: submission.canvasCapture.canvasVersion,
    canvasContentHash: submission.canvasCapture.canvasContentHash,
    canvasSnapshot: parseCanvasSnapshot(submission.canvasCapture.canvasSnapshot),
  };

  return {
    ...base,
    canvasCapture,
  };
}

/** Compare the interaction request against the validation of the answer and field correspondence and value constraints. Failures result in exceptions. */
export function validateInteractionAnswers (request: InteractionRequest, answers: FieldAnswer[]): void {
  const fields = new Map(request.pages.flatMap(page => page.fields).map(field => [field.fieldId, field]));
  const submitted = new Map(answers.map(answer => [answer.fieldId, answer.value]));

  for (const [fieldId, value] of submitted) {
    const field = fields.get(fieldId);

    if (!field) {
      throw new Error(`Unknown fieldId: ${fieldId}.`);
    }
    if ('options' in field) {
      const isCustom = value.kind === 'custom';
      const validOptionShape = field.type === 'single-select'
        ? value.kind === 'option' || isCustom
        : value.kind === 'options' || isCustom;
      const optionIds = value.kind === 'option' ? [value.optionId] : value.kind === 'options' ? value.optionIds : [];
      const knownOptions = new Set(field.options.map(option => option.id));

      if (!validOptionShape || optionIds.some(id => !knownOptions.has(id)) || (isCustom && !field.allowCustom)) {
        throw new Error(`Invalid option answer for fieldId: ${fieldId}.`);
      }
      if (isCustom) {
        if (field.required && value.value.trim().length === 0) {
          throw new Error(`Required field is empty: ${fieldId}.`);
        }
        continue;
      }
      if (field.type === 'single-select' && optionIds.length > 1) {
        throw new Error(`Field ${fieldId} accepts only one option.`);
      }
      const minimum = field.type === 'multi-select' ? Math.max(field.required ? 1 : 0, field.minSelected ?? 0) : 0;

      if (field.type === 'multi-select' && (optionIds.length < minimum || optionIds.length > (field.maxSelected ?? MAX_OPTIONS))) {
        throw new Error(`Option count is invalid for fieldId: ${fieldId}.`);
      }
      continue;
    }
    const validType = (field.type === 'text' || field.type === 'textarea' || field.type === 'content-review')
      ? value.kind === 'text' || value.kind === 'custom'
      : field.type === 'number' ? value.kind === 'number'
        : field.type === 'boolean' ? value.kind === 'boolean' : false;

    if (!validType) {
      throw new Error(`Answer type does not match fieldId: ${fieldId}.`);
    }
    if ((field.type === 'text' || field.type === 'textarea' || field.type === 'content-review') && (value.kind === 'text' || value.kind === 'custom')) {
      const minLength = field.type === 'content-review' ? 0 : field.minLength ?? 0;
      const maxLength = field.maxLength ?? 16_000;

      if (field.required && value.value.trim().length === 0) {
        throw new Error(`Required field is empty: ${fieldId}.`);
      }
      if (value.value.length < minLength || value.value.length > maxLength) {
        throw new Error(`Text length is invalid for fieldId: ${fieldId}.`);
      }
    }
    if (field.type === 'number' && value.kind === 'number' && ((field.min !== undefined && value.value < field.min) || (field.max !== undefined && value.value > field.max))) {
      throw new Error(`Number is out of range for fieldId: ${fieldId}.`);
    }
    if (field.type === 'number' && value.kind === 'number' && field.step !== undefined) {
      const base = field.min ?? 0;
      const steps = (value.value - base) / field.step;

      if (Math.abs(steps - Math.round(steps)) > 1e-9) {
        throw new Error(`Number does not match step for fieldId: ${fieldId}.`);
      }
    }
  }
  for (const field of fields.values()) {
    if (field.required && !submitted.has(field.fieldId)) {
      throw new Error(`Required field is missing: ${field.fieldId}.`);
    }
  }
}
