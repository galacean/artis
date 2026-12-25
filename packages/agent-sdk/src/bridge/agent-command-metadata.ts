import type { CommandAgentMetadata } from './canvas-bridge';

const identifier = { type: 'string', minLength: 1 };
const number = { type: 'number' };
const positive = { type: 'number', exclusiveMinimum: 0 };
const boolean = { type: 'boolean' };
const object = { type: 'object', additionalProperties: true };
const name = { type: 'string', minLength: 1, pattern: '\\S' };
const vector = { type: 'array', minItems: 2, maxItems: 2, items: number };
// Snapshots store XYZ angles. Commands that edit existing items take a single Z angle.
const transformFields = {
  position: vector,
  rotation: { ...number, description: 'Z angle in degrees, e.g. 30. Do not copy the XYZ array from a snapshot.' },
  scale: vector,
};
const ids = (minimum = 1): Record<string, unknown> => ({ type: 'array', minItems: minimum, uniqueItems: true, items: identifier });
const shape = (properties: Record<string, unknown>, required = Object.keys(properties)): Record<string, unknown> => ({ type: 'object', additionalProperties: false, properties, required });
const richTextProperty = { ...object, description: 'Rich text properties. Markup in text must use the Artis rich-text syntax; use item.updateProperty for whole-item content and style changes.', properties: {
  text: { type: 'string' }, fontFamily: { type: 'string' }, fontUrl: { type: 'string' }, fontSize: positive,
  fontWeight: { type: 'string' }, fontStyle: { type: 'string' }, color: { type: 'array', minItems: 4, maxItems: 4, items: number },
  textAlign: { type: 'string' }, textVerticalAlign: { type: 'string' }, textOverflow: { type: 'string' },
  lineHeight: number, letterSpacing: number, wrapEnabled: boolean, autoResize: { type: 'string' },
  useLegacyRichText: boolean, underline: boolean, underlineStyle: object,
} };
const item = {
  type: 'object',
  required: ['type', 'property'],
  properties: {
    id: identifier, name, parentId: identifier,
    type: { ...identifier, description: 'Use richtext for formatted text, sprite for a generated image, and video for a generated video.' },
    property: { ...object, properties: { children: ids(0) } },
  },
  allOf: [
    { if: { properties: { type: { const: 'text' } } }, else: { required: ['name'] } },
    { if: { properties: { type: { const: 'richtext' } } }, then: { properties: { property: richTextProperty } } },
  ],
  additionalProperties: true,
};

function recordOf (value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function targets (args: Record<string, unknown>, fields: string[]): string[] {
  return fields.flatMap(field => {
    const value = field.split('.').reduce<unknown>((parent, key) => recordOf(parent)?.[key], args);

    return typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
  });
}

function metadata (argsSchema: Record<string, unknown>, fields: string[] = ['itemId'], extra: Partial<CommandAgentMetadata> = {}): CommandAgentMetadata {
  return { agentCallable: true, risk: 'low', changesDocument: true, requiresConfirmation: false,
    argsSchema, resolveTargetIds: args => targets(args, fields), ...extra };
}

function createTargets (args: Record<string, unknown>): string[] {
  const schemas = (Array.isArray(args.schemas) ? args.schemas : [args.schemas]).map(recordOf);
  const created = new Set(schemas.map(schema => schema?.id).filter((id): id is string => typeof id === 'string'));

  return schemas.flatMap(schema => schema ? targets(schema, ['parentId', 'property.children']) : []).filter(id => !created.has(id));
}

const BUILT_IN_AGENT_COMMANDS: Readonly<Record<string, CommandAgentMetadata>> = {
  'item.create': metadata(shape({ schemas: { anyOf: [item, { type: 'array', minItems: 1, maxItems: 1000, items: item }] } }), [], { resolveTargetIds: createTargets }),
  'item.delete': metadata({ ...shape({ itemId: identifier, itemIds: ids() }, []), oneOf: [{ required: ['itemId'], not: { required: ['itemIds'] } }, { required: ['itemIds'], not: { required: ['itemId'] } }] }, ['itemId', 'itemIds'], { risk: 'high', requiresConfirmation: true }),
  'item.transform': metadata(shape({ itemId: identifier, newTransform: { ...shape({ ...transformFields, width: positive, height: positive }, []), minProperties: 1 } })),
  'transform.move': metadata(shape({ itemIds: ids(), deltaPosition: { type: 'array', minItems: 2, maxItems: 2, items: number } }), ['itemIds']),
  'item.updateProperty': metadata(shape({ itemId: identifier, property: { ...object, minProperties: 1, properties: { children: ids(0), ...transformFields } } }), ['itemId', 'property.children'], {
    requiresConfirmation: args => {
      const property = recordOf(args.property);

      return property !== undefined && ('html' in property || 'visible' in property);
    },
  }),
  'item.updateExtension': metadata(shape({ itemId: identifier, extension: object, mode: { type: 'string', enum: ['merge', 'replace'] } }), ['itemId'], { risk: 'medium', requiresConfirmation: true }),
  'item.reorder': metadata(shape({ itemId: identifier, reorderType: { type: 'string', enum: ['bringToFront', 'sendToBack', 'moveUp', 'moveDown'] } })),
  'item.group': metadata(shape({ childrenIds: ids(2), name }), ['childrenIds']),
  'item.ungroup': metadata(shape({ groupId: identifier }), ['groupId'], { risk: 'medium', requiresConfirmation: true }),
  'item.align': metadata(shape({ itemIds: ids(2), alignType: { type: 'string', enum: ['left', 'right', 'horizontal-center', 'top', 'bottom', 'vertical-center'] } }), ['itemIds']),
  'item.distribute': metadata(shape({ itemIds: ids(3), distributeType: { type: 'string', enum: ['horizontal-spacing', 'vertical-spacing'] } }), ['itemIds']),
  'item.duplicate': metadata(shape({ itemIds: ids(), placement: { oneOf: [shape({ type: { const: 'auto' } }), shape({ type: { const: 'offset' }, delta: { type: 'array', minItems: 2, maxItems: 2, items: number } })] }, selectCreated: boolean }, ['itemIds']), ['itemIds']),
  'item.setFontFamily': metadata(shape({ itemId: identifier, fontFamily: identifier, fontUrl: identifier }, ['itemId', 'fontFamily'])),
  'item.setGeneratorResource': metadata(shape({ itemId: identifier, resourceUrl: identifier, mediaOverrides: shape({ name, extension: object }, []) }, ['itemId', 'resourceUrl'])),
  'item.setVisibility': metadata(shape({ itemIds: ids(), visible: boolean }), ['itemIds']),
  'sprite.setSource': metadata(shape({ itemId: identifier, newImageUrl: identifier, clearColorAdjustment: boolean }, ['itemId', 'newImageUrl']), ['itemId'], { risk: 'medium', requiresConfirmation: true }),
  'video.setSource': metadata(shape({ itemId: identifier, newVideoUrl: identifier }), ['itemId'], { risk: 'medium', requiresConfirmation: true }),
  'item.replaceSource': metadata(shape({ itemId: identifier, newUrl: identifier }), ['itemId'], { risk: 'medium', requiresConfirmation: true }),
  'asset.import': metadata(shape({ kind: { type: 'string', enum: ['image', 'video', 'effect'] }, source: shape({ type: { const: 'url' }, url: identifier }), schema: { ...object, properties: { name, parentId: identifier }, required: ['name'] }, select: boolean }, ['kind', 'source', 'schema']), ['schema.parentId']),
  'sprite.createFromCut': metadata(shape({ sourceItemId: identifier, cropBox: shape({ x: number, y: number, width: positive, height: positive }), gap: { type: 'number', minimum: 0 }, select: boolean }, ['sourceItemId', 'cropBox']), ['sourceItemId']),
  'frame.moveIn': metadata(shape({ itemIds: ids(), frameId: identifier }), ['itemIds', 'frameId']),
  'frame.moveOut': metadata(shape({ itemIds: ids(), frameId: identifier }, ['itemIds']), ['itemIds', 'frameId']),
  'frame.autoLayout': metadata(shape({ frameId: identifier, newLayoutInfos: object }, ['frameId']), [], {
    resolveTargetIds: args => [...targets(args, ['frameId']), ...Object.keys(recordOf(args.newLayoutInfos) ?? {})],
  }),
  'frame.layoutMode': metadata(shape({ frameId: identifier, targetMode: { type: 'string', enum: ['auto', 'free'] } }), ['frameId']),
  'page.autoLayout': metadata(shape({ param: { ...object, properties: { mode: { type: 'string', enum: ['adaptive', 'ordered'] }, ids: ids(), parentId: identifier, gap: number, focus: boolean }, required: ['mode', 'ids'] } }), ['param.ids', 'param.parentId']),
  'selection.set': metadata(shape({ newSelectedIds: ids(0) }), ['newSelectedIds'], { changesDocument: false }),
  'viewport.zoom': metadata(shape({ zoomDelta: number }), [], { changesDocument: false }),
  'viewport.setZoom': metadata(shape({ zoom: positive }), [], { changesDocument: false }),
  'viewport.move': metadata(shape({ deltaX: number, deltaY: number }), [], { changesDocument: false }),
  'viewport.fitToBox': metadata(shape({ box: shape({ x: number, y: number, width: positive, height: positive }) }), [], { changesDocument: false }),
  'viewport.fitToItems': metadata(shape({ itemIds: ids(0) }, []), ['itemIds'], { changesDocument: false }),
  'media.playback': metadata(shape({ itemId: identifier, action: { type: 'string', enum: ['play', 'pause', 'restart', 'seek'] }, time: { type: 'number', minimum: 0 } }, ['itemId', 'action']), ['itemId'], { changesDocument: false }),
};

/** List the built-in command IDs that the Agent is allowed to call. The subset of capabilities supported by the current canvas is based on the snapshot. */
export function getBuiltInAgentCommandIds (): string[] {
  return Object.keys(BUILT_IN_AGENT_COMMANDS).filter(id => BUILT_IN_AGENT_COMMANDS[id].agentCallable);
}

/** Read the authorization rules and parameter patterns for the specified built-in command. Return undefined for unknown commands. */
export function getBuiltInAgentCommandMetadata (commandId: string): CommandAgentMetadata | undefined {
  const declared = BUILT_IN_AGENT_COMMANDS[commandId];

  return declared !== undefined ? { ...declared, argsSchema: structuredClone(declared.argsSchema) } : undefined;
}

/** Read the built-in or custom rules by command ID. Return undefined if the unknown command is encountered, and custom rules cannot override the built-in rules. */
export function getAgentCommandMetadata (
  commandId: string,
  customMetadata?: Readonly<Record<string, CommandAgentMetadata>>,
): CommandAgentMetadata | undefined {
  if (Object.hasOwn(BUILT_IN_AGENT_COMMANDS, commandId) && customMetadata && Object.hasOwn(customMetadata, commandId)) {
    throw new Error(`Custom Agent metadata cannot override built-in command ${commandId}.`);
  }
  const declared = getBuiltInAgentCommandMetadata(commandId) ?? customMetadata?.[commandId];

  return declared ? { ...declared, argsSchema: structuredClone(declared.argsSchema) } : undefined;
}
