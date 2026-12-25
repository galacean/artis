import * as v from 'valibot';
import { PROTOCOL_VERSION } from './canvas';
import type { CanvasCommandProposal, CanvasCommandResult, CanvasContextUpdate, CanvasSnapshot } from './canvas';

const nonEmptyString = v.pipe(v.string(), v.minLength(1));
const protocolVersion = v.literal(PROTOCOL_VERSION);
const finiteNumber = v.pipe(v.number(), v.finite());
const nonNegativeInteger = v.pipe(finiteNumber, v.integer(), v.minValue(0));
const jsonObject = v.record(v.string(), v.unknown());
const stringArray = v.array(nonEmptyString);

const boundsSchema = v.object({
  x: finiteNumber,
  y: finiteNumber,
  width: finiteNumber,
  height: finiteNumber,
});

const selectionSchema = v.object({
  selectedIds: stringArray,
  referencedIds: v.optional(stringArray),
  preselectedId: v.optional(nonEmptyString),
  focusedGroupId: v.optional(nonEmptyString),
  effectsEditRootId: v.optional(nonEmptyString),
});

const viewportSchema = v.object({
  zoom: finiteNumber,
  x: finiteNumber,
  y: finiteNumber,
});

const capabilitiesSchema = v.object({
  commands: stringArray,
  atomicCommands: v.optional(stringArray),
  readOnly: v.boolean(),
  maxCommands: nonNegativeInteger,
  resourceUrlPolicy: v.optional(v.object({ allowedDomains: stringArray })),
});

const elementSchema = v.object({
  id: nonEmptyString,
  type: nonEmptyString,
  name: v.optional(v.string()),
  parentId: v.optional(nonEmptyString),
  childrenIds: v.optional(stringArray),
  visible: v.boolean(),
  locked: v.boolean(),
  zIndex: v.optional(nonNegativeInteger),
  properties: jsonObject,
  bounds: v.optional(v.object({ canvas: v.optional(boundsSchema), view: v.optional(boundsSchema) })),
  assets: v.optional(v.object({ resourceUrls: v.optional(stringArray), projectPaths: v.optional(stringArray) })),
  creative: v.optional(v.object({
    prompt: v.optional(v.string()), model: v.optional(v.string()), references: v.optional(stringArray),
    duration: v.optional(finiteNumber), ratio: v.optional(v.string()), resolution: v.optional(v.string()), layerCount: v.optional(nonNegativeInteger),
  })),
  runtime: v.optional(v.object({
    source: v.picklist(['store', 'effects']), runtimeId: v.optional(nonEmptyString), effectRootId: v.optional(nonEmptyString),
    visible: v.optional(v.boolean()), editable: v.optional(v.boolean()), persistent: v.boolean(),
  })),
  omitted: v.optional(stringArray),
});

/** The Valibot pattern is used to validate the structure of a canvas snapshot. */
export const canvasSnapshotSchema = v.object({
  protocolVersion,
  canvasRevision: nonNegativeInteger,
  snapshotId: nonEmptyString,
  capturedAt: nonEmptyString,
  document: v.object({
    elements: v.array(elementSchema),
    runtimeLayers: v.optional(v.array(elementSchema)),
    truncated: v.optional(v.boolean()),
    totalElementCount: v.optional(nonNegativeInteger),
  }),
  selection: selectionSchema,
  viewport: viewportSchema,
  canvas: v.optional(v.object({
    readOnly: v.boolean(), playing: v.optional(v.boolean()), currentTime: v.optional(finiteNumber),
    background: v.optional(v.object({ type: nonEmptyString, value: v.optional(v.unknown()) })),
  })),
  history: v.optional(v.object({ canUndo: v.boolean(), canRedo: v.boolean() })),
  capabilities: capabilitiesSchema,
});

const deltaSchema = v.union([
  v.object({
    kind: v.literal('document.changed'),
    canvasRevision: nonNegativeInteger,
    snapshotId: nonEmptyString,
    affectedElementIds: stringArray,
    summary: v.string(),
    origin: v.picklist(['user', 'agent', 'history', 'system']),
  }),
  v.object({ kind: v.literal('selection.changed'), canvasRevision: nonNegativeInteger, snapshotId: nonEmptyString, selection: selectionSchema }),
  v.object({ kind: v.literal('viewport.changed'), canvasRevision: nonNegativeInteger, snapshotId: nonEmptyString, viewport: viewportSchema }),
  v.object({ kind: v.literal('session.changed'), canvasRevision: nonNegativeInteger, snapshotId: nonEmptyString, affectedElementIds: stringArray }),
  v.object({ kind: v.literal('canvas.availability'), available: v.boolean(), reason: v.optional(v.string()) }),
]);

const canvasCommandSchema = v.object({
  commandId: nonEmptyString,
  commandInstanceId: nonEmptyString,
  args: jsonObject,
  targetIds: v.optional(stringArray),
});

/** When using the Valibot pattern to validate command proposals, the combination of custom messages is used to verify the structure. */
export const canvasCommandProposalSchema = v.object({
  proposalId: nonEmptyString,
  runId: nonEmptyString,
  baseCanvasRevision: nonNegativeInteger,
  intent: nonEmptyString,
  risk: v.picklist(['low', 'medium', 'high']),
  requiresConfirmation: v.boolean(),
  commands: v.pipe(v.array(canvasCommandSchema), v.minLength(1)),
});

/** The Valibot pattern is used to validate the structure of the proposed execution result. */
export const canvasCommandResultSchema = v.object({
  proposalId: nonEmptyString,
  status: v.picklist(['applied', 'rejected', 'stale', 'failed', 'unsupported']),
  previousCanvasRevision: nonNegativeInteger,
  canvasRevision: nonNegativeInteger,
  persistent: v.optional(v.boolean()),
  commands: v.array(v.object({
    commandInstanceId: nonEmptyString,
    status: v.picklist(['applied', 'rejected', 'stale', 'failed', 'unsupported']),
    affectedElementIds: v.optional(stringArray),
    details: v.optional(jsonObject),
    errorCode: v.optional(nonEmptyString),
  })),
  affectedElementIds: stringArray,
  beforeSnapshot: v.optional(canvasSnapshotSchema),
  snapshot: canvasSnapshotSchema,
  documentDiff: v.optional(v.object({
    createdIds: stringArray,
    deletedIds: stringArray,
    changedIds: stringArray,
    incomplete: v.boolean(),
    includesLaterChanges: v.optional(v.boolean()),
  })),
  recovery: v.optional(v.object({ status: v.picklist(['rolled-back', 'incomplete']) })),
  errorCode: v.optional(nonEmptyString),
});

/** Canvas context structure validation mode. Use `parseCanvasContextUpdate` when validating version and payload consistency. */
export const canvasContextUpdateSchema = v.object({
  protocolVersion,
  runId: nonEmptyString,
  conversationId: nonEmptyString,
  canvasRevision: nonNegativeInteger,
  sequence: v.optional(nonNegativeInteger),
  kind: v.picklist(['delta', 'snapshot']),
  delta: v.optional(deltaSchema),
  snapshot: v.optional(canvasSnapshotSchema),
});

/** Errors thrown when the input does not match the canvas protocol or context constraints. */
export class ProtocolValidationError extends Error {
  constructor (message: string) {
    super(message);
    this.name = 'ProtocolValidationError';
  }
}

function parseSchema<TSchema extends v.BaseSchema<unknown, unknown, v.BaseIssue<unknown>>> (schema: TSchema, input: unknown, name: string): v.InferOutput<TSchema> {
  const result = v.safeParse(schema, input);

  if (!result.success) {
    throw new ProtocolValidationError(`${name} does not match protocol v${PROTOCOL_VERSION}`);
  }

  return result.output;
}

/**
 * Validate and parse the canvas snapshot.
 * @throws When the input does not conform to the protocol, a ProtocolValidationError is thrown.
 */
export function parseCanvasSnapshot (input: unknown): CanvasSnapshot {
  return parseSchema(canvasSnapshotSchema, input, 'CanvasSnapshot') as CanvasSnapshot;
}

/**
 * Validate and parse the command proposal. Before execution, the Bridge must still validate the canvas version and permissions.
 * @throws When the input does not conform to the protocol, a ProtocolValidationError is thrown.
 */
export function parseCanvasCommandProposal (input: unknown): CanvasCommandProposal {
  return parseSchema(canvasCommandProposalSchema, input, 'CanvasCommandProposal') as CanvasCommandProposal;
}

/**
 * Validate and parse the proposed execution result.
 * @throws When the input does not conform to the protocol, a ProtocolValidationError is thrown.
 */
export function parseCanvasCommandResult (input: unknown): CanvasCommandResult {
  return parseSchema(canvasCommandResultSchema, input, 'CanvasCommandResult') as CanvasCommandResult;
}

/**
 * Verify the message structure, payload type, and whether the snapshot payload is consistent with the outer canvas version.
 * @throws When the validation fails, a ProtocolValidationError is thrown.
 */
export function parseCanvasContextUpdate (input: unknown): CanvasContextUpdate {
  const update = parseSchema(canvasContextUpdateSchema, input, 'CanvasContextUpdate') as CanvasContextUpdate;

  if ((update.kind === 'delta') === (update.delta === undefined)) {
    throw new ProtocolValidationError('CanvasContextUpdate delta payload does not match its kind');
  }
  if ((update.kind === 'snapshot') === (update.snapshot === undefined)) {
    throw new ProtocolValidationError('CanvasContextUpdate snapshot payload does not match its kind');
  }
  if (update.snapshot && update.snapshot.canvasRevision !== update.canvasRevision) {
    throw new ProtocolValidationError('CanvasContextUpdate snapshot revision does not match its envelope');
  }

  return update;
}
