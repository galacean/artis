import * as v from 'valibot';
import { ProtocolValidationError } from '@galacean/artis-agent-sdk/protocol';
import type { CreateMediaTaskRequest, UpdateMediaConfigRequest, UploadProjectAssetRequest } from '../media';
import { PREVIEW_REFERENCE_PATTERN, RESOURCE_REFERENCE_PATTERN } from '../resources';
import { nonEmptyString, protocolVersion, finiteNumber, nonNegativeInteger, tokenUsageSchema, jsonObject, stringArray, parseSchema } from './common';
import { MAX_ATTACHMENT_FILES } from '../project-files';

const assetAttachmentSchema = v.object({
  path: v.pipe(nonEmptyString, v.regex(RESOURCE_REFERENCE_PATTERN)),
  fileName: nonEmptyString,
  mimeType: nonEmptyString,
  size: nonNegativeInteger,
});

/** Check the file information and quantity limit of the verification project attachment list. */
export const assetAttachments = v.pipe(v.array(assetAttachmentSchema), v.maxLength(MAX_ATTACHMENT_FILES));

const mediaSurfaceModelsSchema = v.object({
  image: v.optional(nonEmptyString),
  video: v.optional(nonEmptyString),
  audio: v.optional(nonEmptyString),
});

const mediaProviderConfigInputSchema = v.object({
  providerId: v.picklist(['custom-image', 'custom-gateway', 'volcengine']),
  apiKey: v.optional(v.object({
    action: v.picklist(['preserve', 'replace', 'clear']),
    value: v.optional(v.string()),
  })),
  baseUrl: nonEmptyString,
  models: v.optional(mediaSurfaceModelsSchema),
});

const updateMediaConfigRequestSchema = v.object({
  protocolVersion,
  providers: v.pipe(v.array(mediaProviderConfigInputSchema), v.minLength(1)),
});

/** @hidden */
export const createMediaTaskRequestSchema = v.strictObject({
  protocolVersion,
  clientRequestId: nonEmptyString,
  surface: v.picklist(['image', 'video', 'audio']),
  providerId: v.picklist(['custom-image', 'custom-gateway', 'volcengine']),
  model: nonEmptyString,
  prompt: v.pipe(v.string(), v.minLength(1), v.maxLength(20_000)),
  assetName: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(128), v.regex(/\S/))),
  inputAssetPaths: v.optional(v.array(v.union([v.pipe(nonEmptyString, v.regex(RESOURCE_REFERENCE_PATTERN)), v.pipe(nonEmptyString, v.regex(PREVIEW_REFERENCE_PATTERN))]))),
  maskAssetPath: v.optional(v.pipe(nonEmptyString, v.regex(RESOURCE_REFERENCE_PATTERN))),
  options: v.optional(jsonObject),
});

const uploadProjectAssetRequestSchema = v.object({
  protocolVersion,
  fileName: v.pipe(v.string(), v.minLength(1), v.maxLength(255)),
  mimeType: v.pipe(v.string(), v.regex(/^(?:image|video)\/[a-z0-9.+-]+$|^application\/json$/i)),
  dataBase64: v.pipe(v.string(), v.minLength(4), v.maxLength(400_000_000), v.regex(/^[A-Za-z0-9+/]+={0,2}$/)),
});

/** @hidden */
export const mediaTaskSchema = v.object({
  id: nonEmptyString,
  projectId: nonEmptyString,
  clientRequestId: nonEmptyString,
  status: v.picklist(['queued', 'running', 'done', 'failed', 'interrupted', 'cancelled']),
  surface: v.picklist(['image', 'video', 'audio']),
  providerId: v.picklist(['custom-image', 'custom-gateway', 'volcengine']),
  model: nonEmptyString,
  request: v.object({
    prompt: v.string(),
    assetName: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(128), v.regex(/\S/))),
    inputAssetPaths: v.optional(stringArray),
    maskAssetPath: v.optional(nonEmptyString),
    options: v.optional(jsonObject),
  }),
  progress: v.array(v.object({ occurredAt: nonEmptyString, message: v.string(), stage: v.picklist(['queued', 'running', 'done', 'failed', 'interrupted', 'cancelled']), percent: v.optional(finiteNumber), externalTaskId: v.optional(v.pipe(v.string(), v.minLength(1))) })),
  usage: v.optional(tokenUsageSchema),
  file: v.optional(v.object({ path: v.pipe(nonEmptyString, v.regex(RESOURCE_REFERENCE_PATTERN)), mimeType: nonEmptyString, size: nonNegativeInteger })),
  error: v.optional(v.object({ code: nonEmptyString, message: v.string() })),
  startedAt: nonEmptyString,
  endedAt: v.optional(nonEmptyString),
  createdAt: nonEmptyString,
  updatedAt: nonEmptyString,
});

/** Analyze Media Service Provider Settings and Model Selection Changes. */
export function parseUpdateMediaConfigRequest (input: unknown): UpdateMediaConfigRequest {
  const request = parseSchema(updateMediaConfigRequestSchema, input, 'UpdateMediaConfigRequest');
  const ids = request.providers.map(provider => provider.providerId);

  if (new Set(ids).size !== ids.length) {
    throw new ProtocolValidationError('UpdateMediaConfigRequest contains duplicate providers');
  }
  for (const provider of request.providers) {
    if (provider.apiKey?.action === 'replace' && (provider.apiKey.value?.trim() ?? '') === '') {
      throw new ProtocolValidationError('UpdateMediaConfigRequest replacement key must not be empty');
    }
  }

  return request;
}

/** Verify the generation target, service provider, and model parameters for the media task. */
export function parseCreateMediaTaskRequest (input: unknown): CreateMediaTaskRequest {
  return parseSchema(createMediaTaskRequestSchema, input, 'CreateMediaTaskRequest');
}

/** Validate the file information of the uploaded project resources. */
export function parseUploadProjectAssetRequest (input: unknown): UploadProjectAssetRequest {
  return parseSchema(uploadProjectAssetRequestSchema, input, 'UploadProjectAssetRequest');
}
