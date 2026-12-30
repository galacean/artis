import {
  createCreativeBriefJSONSchema,
  createInteractionRequestDraftJSONSchema,
} from '@galacean/artis-app-protocol';

export const CREATIVE_TOOL_ACTIONS = {
  creative_read: 'read',
  creative_update_brief: 'update_brief',
  interaction_request: 'request',
} as const;

export const CREATIVE_TOOL_RECOVERY_INSTRUCTION = 'Treat creative tool results and errorCode as authoritative. Never repeat an identical failed payload. For CREATIVE_SESSION_NOT_FOUND, call creative_read to get an active sessionId or create a session with creative_update_brief before retrying interaction_request. For INTERACTION_INVALID, use the validation path and message to rebuild the invalid request; every interaction field must include fieldId, factKey, label, required, and type, plus any properties required by that type. Never submit empty field objects. Correct an INTERACTION_INVALID request once; if it still fails, stop without replacing it with prose.';

type Scenario = { id: string; factKeys: string[]; factSchemas?: Record<string, Record<string, unknown>> };
const image: Scenario = { id: 'image', factKeys: ['subject', 'copy', 'size', 'aspectRatio', 'inputAssetIds'] };

function createScenarioCreativeBriefJSONSchema ({ id: scenarioId, factKeys, factSchemas }: Scenario): Record<string, unknown> {
  const schema = createCreativeBriefJSONSchema();
  const properties = schema.properties as Record<string, unknown>;
  const facts = properties.facts as Record<string, unknown>;
  const items = facts.items as Record<string, unknown>;
  const branches = items.anyOf as Record<string, unknown>[];
  const allowed = new Set(['goal', 'purpose', 'audience', 'visualDirection', 'contentFocus', 'constraints', 'referenceAssetIds', 'acceptanceCriteria', 'quantity', ...factKeys]);
  const allowedBranches = branches.flatMap(branch => {
    const branchProperties = branch.properties as Record<string, unknown>;
    const keySchema = branchProperties.key as Record<string, unknown>;

    if (keySchema.pattern && factSchemas) {
      return Object.entries(factSchemas).filter(([key]) => allowed.has(key)).map(([key, value]) => ({
        ...branch, properties: { ...branchProperties, key: { type: 'string', const: key }, value },
      }));
    }
    const allowedKeys = Array.isArray(keySchema.enum)
      ? keySchema.enum.filter((key): key is string => typeof key === 'string' && allowed.has(key))
      : typeof keySchema.const === 'string' && allowed.has(keySchema.const) ? [keySchema.const] : [];

    if (allowedKeys.length === 0) {
      return [];
    }

    return [{
      ...branch,
      properties: {
        ...branchProperties,
        key: Array.isArray(keySchema.enum) ? { ...keySchema, enum: allowedKeys } : keySchema,
      },
    }];
  });

  return {
    ...schema,
    properties: {
      ...properties,
      scenarioId: { type: 'string', const: scenarioId },
      facts: { ...facts, items: { ...items, anyOf: allowedBranches } },
    },
  };
}

// The use of the `anyOf` field type can cause some models to generate empty objects; the schema sent to the model is flattened into a single object, while the server still strictly validates it.
type JSONRecord = Record<string, unknown>;

function asRecord (value: unknown): JSONRecord | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JSONRecord : undefined;
}

function createModelFacingInteractionRequestSchema (): JSONRecord {
  const schema = createInteractionRequestDraftJSONSchema() as JSONRecord;
  const fields = asRecord(asRecord(asRecord(asRecord(asRecord(schema.properties)?.pages)?.items)?.properties)?.fields);
  const branches = asRecord(fields?.items)?.anyOf;

  if (!fields || !Array.isArray(branches) || branches.length === 0) {
    return schema;
  }
  const properties: JSONRecord = {};
  const types: unknown[] = [];

  for (const branch of branches) {
    for (const [key, value] of Object.entries(asRecord(asRecord(branch)?.properties) ?? {})) {
      if (key === 'type') {
        const typeSchema = asRecord(value);

        types.push(...(Array.isArray(typeSchema?.enum) ? typeSchema.enum as unknown[] : [typeSchema?.const]));
      } else if (!(key in properties)) {
        properties[key] = value;
      }
    }
  }
  properties.type = { type: 'string', enum: [...new Set(types)] };
  fields.items = {
    type: 'object',
    required: ['fieldId', 'factKey', 'label', 'required', 'type'],
    properties,
    additionalProperties: false,
  };

  return schema;
}

export function createCreativeTools (scenarios: readonly Scenario[] = []): Record<string, unknown>[] {
  return [
    {
      type: 'function',
      function: {
        name: 'creative_read',
        description: 'Read the current conversation creative sessions, briefs, and pending interaction from the host.',
        parameters: { type: 'object', additionalProperties: false, properties: {} },
      },
    },
    {
      type: 'function',
      function: {
        name: 'creative_update_brief',
        description: 'Create a versioned CreativeBrief only when this conversation has no active session. Supply brief; scenarioId and scenarioVersion are derived from it. To update, first creative_read and pass its exact sessionId plus expectedBriefVersion; a delivered, failed, or canceled session is not active, so omit sessionId to start a new session (including for a different scenario). The host binds project/conversation identity and never treats agent facts as confirmed.',
        parameters: {
          type: 'object', additionalProperties: false, required: ['brief'],
          properties: {
            sessionId: { type: 'string', minLength: 1, maxLength: 128 },
            expectedBriefVersion: { type: 'integer', minimum: 1 },
            brief: {
              oneOf: [createScenarioCreativeBriefJSONSchema(image), ...scenarios.map(createScenarioCreativeBriefJSONSchema)],
            },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'interaction_request',
        description: 'Requires an existing sessionId (from creative_read or creative_update_brief; if creative_read returned no active session, call creative_update_brief first to create one—never invent a placeholder sessionId) and request as a JSON object. Persist one structured question round for a discovering session and immediately suspend the current run with no follow-up assistant turn. Emit any user-facing narration or explanation before or alongside this tool call, and never call it when the user is only asking a question or requesting diagnosis. Never use empty field objects. Every field requires fieldId, factKey, label, required, and type; single-select and multi-select fields also require options, for example {"fieldId":"style","factKey":"visualDirection","label":"视觉风格","required":true,"type":"single-select","options":[{"id":"retro","label":"复古版画"}]}. Every field factKey must be unique across all pages; do not use visualDirection for multiple fields—combine those dimensions into one field or use another supported CreativeBrief fact key only when its semantics and value type match. For a delivered session, update its brief first using the latest expectedBriefVersion. Submitted answers update the brief.',
        parameters: {
          type: 'object', additionalProperties: false, required: ['sessionId', 'request'],
          properties: {
            sessionId: { type: 'string', minLength: 1, maxLength: 128 },
            request: createModelFacingInteractionRequestSchema(),
          },
        },
      },
    },
  ];
}

export function normalizeCreativeToolInput (name: keyof typeof CREATIVE_TOOL_ACTIONS, input: unknown): unknown {
  if (name !== 'creative_update_brief' || input === undefined || input === null || typeof input !== 'object' || Array.isArray(input)) {
    return input;
  }
  const record = input as Record<string, unknown>;

  if (record.brief !== undefined && record.brief !== null && typeof record.brief === 'object' && !Array.isArray(record.brief)) {
    const brief = record.brief as Record<string, unknown>;

    if (typeof brief.scenarioId === 'string' && brief.scenarioVersion === 1) {
      return { ...record, scenarioId: brief.scenarioId, scenarioVersion: brief.scenarioVersion };
    }
  }

  return input;
}
