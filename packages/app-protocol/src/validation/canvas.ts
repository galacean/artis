import * as v from 'valibot';
import { ProtocolValidationError, canvasCommandResultSchema } from '@galacean/artis-agent-sdk/protocol';
import { PREVIEW_REFERENCE_PATTERN, RESOURCE_REFERENCE_PATTERN } from '../resources';
import type { CanvasReadRequest, CanvasToolExportRequest, CanvasToolRenderRequest, SubmitCanvasExportResultRequest, SubmitCanvasRenderResultRequest, SubmitProposalResultRequest } from '../api';
import type { CanvasInspectRequest, PutCanvasRequest } from '../canvas-persistence';
import { nonEmptyString, protocolVersion, finiteNumber, nonNegativeInteger, stringArray, nullableHash, parseSchema } from './common';

const rawItemArray = v.array(v.record(v.string(), v.unknown()));

const submitProposalResultRequestSchema = v.object({
  protocolVersion,
  conversationId: nonEmptyString,
  result: canvasCommandResultSchema,
  canvasCommit: v.optional(v.object({
    protocolVersion,
    mutationId: nonEmptyString,
    expectedVersion: nonNegativeInteger,
    expectedHash: nullableHash,
    items: rawItemArray,
  })),
});

const canvasReadRequestSchema = v.union([
  v.object({ protocolVersion, name: v.picklist(['canvas_snapshot', 'canvas_layer_tree']) }),
  v.object({ protocolVersion, name: v.literal('canvas_geometry'), elementIds: v.optional(v.pipe(stringArray, v.maxLength(100))) }),
  v.object({
    protocolVersion, name: v.literal('canvas_inspect'),
    elementIds: v.optional(v.pipe(stringArray, v.maxLength(100))),
    types: v.optional(v.pipe(stringArray, v.maxLength(20))),
    offset: v.optional(nonNegativeInteger),
    limit: v.optional(v.pipe(nonNegativeInteger, v.minValue(1), v.maxValue(100))),
  }),
]);

/** Validate the canvas rendering request structure received by the host. */
export const canvasRenderRequestSchema = v.object({
  requestId: nonEmptyString,
  canvasRevision: nonNegativeInteger,
  snapshotId: nonEmptyString,
  background: v.optional(v.boolean()),
  itemIds: v.optional(v.pipe(stringArray, v.maxLength(20))),
  time: v.optional(v.pipe(finiteNumber, v.minValue(0))),
});

const canvasRenderResultSchema = v.object({
  requestId: nonEmptyString,
  canvasRevision: nonNegativeInteger,
  snapshotId: nonEmptyString,
  assetPath: v.optional(v.pipe(v.string(), v.regex(PREVIEW_REFERENCE_PATTERN))),
  errorCode: v.optional(v.pipe(nonEmptyString, v.maxLength(100))),
});

/** Validate the request structure for exporting the canvas received by the host. */
export const canvasExportRequestSchema = v.object({
  requestId: nonEmptyString,
  canvasRevision: nonNegativeInteger,
  snapshotId: nonEmptyString,
  format: v.picklist(['png', 'jpeg', 'webp', 'mp4', 'gif', 'ge', 'psd', 'zip']),
  itemIds: v.pipe(stringArray, v.minLength(1), v.maxLength(20)),
});

const canvasExportResultSchema = v.object({
  requestId: nonEmptyString,
  canvasRevision: nonNegativeInteger,
  snapshotId: nonEmptyString,
  asset: v.optional(v.object({
    path: v.pipe(v.string(), v.regex(RESOURCE_REFERENCE_PATTERN)),
    fileName: v.pipe(nonEmptyString, v.maxLength(255)), mimeType: nonEmptyString, size: v.pipe(nonNegativeInteger, v.minValue(1)),
  })),
  errorCode: v.optional(v.pipe(nonEmptyString, v.maxLength(100))),
});

const submitCanvasRenderResultRequestSchema = v.object({
  protocolVersion,
  conversationId: nonEmptyString,
  result: canvasRenderResultSchema,
});

const submitCanvasExportResultRequestSchema = v.object({
  protocolVersion,
  conversationId: nonEmptyString,
  result: canvasExportResultSchema,
});

const canvasToolRenderRequestSchema = v.object({
  workspaceFile: v.optional(v.boolean()),
  protocolVersion,
  itemIds: v.optional(v.pipe(stringArray, v.minLength(1), v.maxLength(20))),
  time: v.optional(v.pipe(finiteNumber, v.minValue(0))),
});

const canvasToolExportRequestSchema = v.object({
  protocolVersion,
  format: v.picklist(['png', 'jpeg', 'webp', 'mp4', 'gif', 'ge', 'psd', 'zip']),
  itemIds: v.pipe(stringArray, v.minLength(1), v.maxLength(20)),
});

const putCanvasRequestSchema = v.object({
  protocolVersion,
  mutationId: nonEmptyString,
  expectedVersion: nonNegativeInteger,
  expectedHash: nullableHash,
  items: rawItemArray,
});

const canvasInspectRequestSchema = v.object({
  protocolVersion,
  elementIds: v.optional(v.pipe(stringArray, v.maxLength(100))),
  types: v.optional(v.pipe(stringArray, v.maxLength(20))),
  offset: v.optional(nonNegativeInteger),
  limit: v.optional(v.pipe(nonNegativeInteger, v.minValue(1), v.maxValue(100))),
});

/** The execution receipt for the command proposing the verification canvas operation. */
export function parseSubmitProposalResultRequest (input: unknown): SubmitProposalResultRequest {
  return parseSchema(submitProposalResultRequestSchema, input, 'SubmitProposalResultRequest') as SubmitProposalResultRequest;
}

/** Check the host's canvas rendering acknowledgment. */
export function parseSubmitCanvasRenderResultRequest (input: unknown): SubmitCanvasRenderResultRequest {
  const request = parseSchema(submitCanvasRenderResultRequestSchema, input, 'SubmitCanvasRenderResultRequest');

  if (Boolean(request.result.assetPath) === Boolean(request.result.errorCode)) {
    throw new ProtocolValidationError('CanvasRenderResult requires either assetPath or errorCode');
  }

  return request;
}

/** Check the host's canvas export confirmation. */
export function parseSubmitCanvasExportResultRequest (input: unknown): SubmitCanvasExportResultRequest {
  const request = parseSchema(submitCanvasExportResultRequestSchema, input, 'SubmitCanvasExportResultRequest');

  if (Boolean(request.result.asset) === Boolean(request.result.errorCode)) {
    throw new ProtocolValidationError('CanvasExportResult requires either asset or errorCode');
  }

  return request;
}

/** Validate the canvas rendering parameters submitted by the verification tool. */
export function parseCanvasToolRenderRequest (input: unknown): CanvasToolRenderRequest {
  return parseSchema(canvasToolRenderRequestSchema, input, 'CanvasToolRenderRequest');
}

/** Validate the export parameters submitted by the verification tool. */
export function parseCanvasToolExportRequest (input: unknown): CanvasToolExportRequest {
  return parseSchema(canvasToolExportRequestSchema, input, 'CanvasToolExportRequest');
}

/** Validate the canvas content and version of the pending write project. */
export function parsePutCanvasRequest (input: unknown): PutCanvasRequest {
  return parseSchema(putCanvasRequestSchema, input, 'PutCanvasRequest') as PutCanvasRequest;
}

/** Validate the filtering and pagination parameters for the canvas element check. */
export function parseCanvasInspectRequest (input: unknown): CanvasInspectRequest {
  return parseSchema(canvasInspectRequestSchema, input, 'CanvasInspectRequest');
}

/** Parse the canvas request to check the corresponding parameters by name. */
export function parseCanvasReadRequest (input: unknown): CanvasReadRequest {
  return parseSchema(canvasReadRequestSchema, input, 'CanvasReadRequest');
}
