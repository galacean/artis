import { PROTOCOL_VERSION } from '../protocol';
import type {
  CanvasBounds,
  CanvasCapabilities,
  CanvasDocument,
  CanvasDocumentDiff,
  CanvasElement,
  CanvasSnapshot,
  JSONObject,
  JSONValue,
} from '../protocol';
import type { ArtisCanvasAdapter } from './canvas-bridge';

/** @hidden */
export type SnapshotDetail = 'summary' | 'full'

/** Collection options limiting snapshot size, resource URLs, and text contents. */
export type SnapshotOptions = {
  /** Allow the Agent to provide a list of resource domain names. The default list is an empty list. */
  allowedResourceDomains?: readonly string[];
  /** Parse and authorize the host project reference; return undefined to indicate that it is not recognized. The command retains the original reference, and is parsed by the canvas loader. */
  resolveProjectAssetURL?: (relativePath: string) => string | undefined;
  /** Maximum project resource paths retained in assets.projectPaths per snapshot; defaults to 8 (creative.references is limited per item). */
  maxAssetPaths?: number;
  /** The maximum number of elements collected in a single snapshot, by default, is 200. */
  maxElements?: number;
  /** In the detailed mode, the byte budget for individual element attributes is by default 16384. */
  maxFullPropertyBytes?: number;
  /** Maximum resource URLs retained in assets.resourceUrls per snapshot; defaults to 20 (creative.references is limited per item). */
  maxResourceUrls?: number;
  /** The byte budget for individual attribute values in the summary mode is by default 4096. */
  maxSummaryPropertyBytes?: number;
  /** The maximum length for element text attributes and prompts, among others, is 4000 (with some fields having their own independent upper limits). */
  maxTextLength?: number;
  now?: () => Date;
  readRuntimeLayers?: (effectRootId: string) => CanvasElement[];
}

/** @hidden */
export type SnapshotInput = {
  artis: ArtisCanvasAdapter;
  canvasRevision: number;
  capabilities: CanvasCapabilities;
  detail: SnapshotDetail;
  options: SnapshotOptions;
}

/** @hidden */
export type SnapshotFromSchemasInput = SnapshotInput & { schemas: unknown[] }

/** The option to filter canvas data by element ID or type and paginate the read operation. */
export type CanvasInspectionOptions = SnapshotOptions & {
  elementIds?: readonly string[];
  types?: readonly string[];
  offset?: number;
  limit?: number;
}

const DEFAULT_MAX_ELEMENTS = 200;
const DEFAULT_MAX_SUMMARY_PROPERTY_BYTES = 4_096;
const DEFAULT_MAX_FULL_PROPERTY_BYTES = 16_384;
const DEFAULT_MAX_RESOURCE_URLS = 20;
const DEFAULT_MAX_ASSET_PATHS = 8;
const DEFAULT_MAX_TEXT_LENGTH = 4_000;
const SENSITIVE_KEY_PATTERN = /(?:authorization|cookie|password|secret|signature|token)/i;
const RESOURCE_URL_KEYS = new Set(['effects', 'fontUrl', 'image', 'resourceUrl', 'video']);
const LARGE_CONTENT_KEYS = new Set(['html']);
const BASE_PROPERTY_KEYS = new Set(['position', 'rotation', 'scale', 'width', 'height']);
const PROPERTY_KEYS_BY_TYPE: Record<string, ReadonlySet<string>> = {
  shape: new Set(['shape', 'fill', 'stroke', 'strokeWidth']),
  pen: new Set(['path', 'fill', 'stroke', 'strokeWidth']),
  sprite: new Set(['colorAdjustment', 'sizeMode', 'frameAnimation']),
  text: new Set(['text', 'fontFamily', 'color', 'fontWeight', 'textAlign', 'fontSize', 'fontStyle', 'lineHeight', 'outlineColor', 'outlineWidth', 'outlineEnabled', 'letterSpacing']),
  richtext: new Set(['text', 'fontFamily', 'fontWeight', 'fontStyle', 'color', 'textAlign', 'textVerticalAlign', 'textOverflow', 'fontSize', 'lineHeight', 'letterSpacing', 'wrapEnabled', 'autoResize', 'useLegacyRichText', 'underline', 'underlineStyle']),
  video: new Set(['muted', 'transparent', 'playbackRate', 'volume', 'sizeMode']),
  group: new Set(),
  generator: new Set(['generatorType']),
  effects: new Set(['autoFit']),
  frame: new Set(['layoutMode', 'autoLayoutConfig', 'layoutInfos']),
  card: new Set(['cardType', 'autoHeight']),
};
const RESOURCE_KEYS_BY_TYPE: Record<string, string> = {
  sprite: 'image', text: 'fontUrl', richtext: 'fontUrl', video: 'video', generator: 'resourceUrl', effects: 'effects',
};

function isRecord (value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPublicHostname (hostname: string): boolean {
  const normalized = hostname.toLowerCase();

  if (normalized === 'localhost' || normalized.endsWith('.localhost') || normalized === '::1') {
    return false;
  }
  const parts = normalized.split('.').map(Number);

  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true;
  }
  const [first, second] = parts;

  return first !== 10
    && first !== 127
    && !(first === 169 && second === 254)
    && !(first === 172 && second >= 16 && second <= 31)
    && !(first === 192 && second === 168);
}

function isAllowedResourceURL (value: unknown, allowedDomains: readonly string[]): value is string {
  if (typeof value !== 'string' || value.length > 2_048) {
    return false;
  }
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();

    return url.protocol === 'https:'
      && !url.username && !url.password && !url.search && !url.hash
      && isPublicHostname(hostname)
      && allowedDomains.some(domain => hostname === domain || hostname.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

function extractProjectAssetPath (value: unknown, resolveProjectAssetURL?: SnapshotOptions['resolveProjectAssetURL']): string | undefined {
  if (typeof value !== 'string' || value.length > 2_048) {
    return undefined;
  }

  return resolveProjectAssetURL?.(value) ? value : undefined;
}

function sanitizeValue (value: unknown, maxTextLength: number, omitted: Set<string>, depth = 0): JSONValue | undefined {
  if (depth > 8 || value === undefined || typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') {
    omitted.add(depth > 8 ? 'properties:depth-limit' : 'properties:unsupported');

    return undefined;
  }
  if (value === null || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      omitted.add('properties:unsupported');

      return undefined;
    }

    return value;
  }
  if (typeof value === 'string') {
    if (value.length > maxTextLength) {
      omitted.add('properties:text-limit');
    }

    return value.slice(0, maxTextLength);
  }
  if (Array.isArray(value)) {
    return value.map(entry => sanitizeValue(entry, maxTextLength, omitted, depth + 1)).filter((entry): entry is JSONValue => entry !== undefined);
  }
  if (!isRecord(value)) {
    return undefined;
  }
  const result: JSONObject = {};

  for (const key of Object.keys(value).sort()) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      omitted.add('properties:sensitive');
      continue;
    }
    if (RESOURCE_URL_KEYS.has(key)) {
      omitted.add('properties:resource-urls');
      continue;
    }
    if (LARGE_CONTENT_KEYS.has(key)) {
      omitted.add('properties:html');
      continue;
    }
    const sanitized = sanitizeValue(value[key], maxTextLength, omitted, depth + 1);

    if (sanitized !== undefined) {
      result[key] = sanitized;
    }
  }

  return result;
}

function boundedCreativeText (value: unknown, limit: number, reason: string, omitted: Set<string>): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  if (value.length > limit) {
    omitted.add(reason);
  }

  return value.slice(0, limit);
}

function readCreative (schema: Record<string, unknown>, maxTextLength: number, allowedDomains: readonly string[], omitted: Set<string>, resolveProjectAssetURL?: SnapshotOptions['resolveProjectAssetURL']): CanvasElement['creative'] {
  const extension = isRecord(schema.extension) ? schema.extension : {};
  const creative = isRecord(extension.creative) ? extension.creative : {};
  const extInfo = isRecord(creative.extInfo) ? creative.extInfo : {};
  const output = isRecord(extInfo.customOutput) ? extInfo.customOutput : {};
  const references = Array.isArray(output.videoReference) ? output.videoReference : extension.references;
  const referenceValues = Array.isArray(references) ? references : undefined;
  const layers = Array.isArray(output.layers) ? output.layers : undefined;
  const safeReferences = referenceValues?.flatMap(value => {
    const projectPath = extractProjectAssetPath(value, resolveProjectAssetURL);

    return projectPath ? [projectPath] : isAllowedResourceURL(value, allowedDomains) ? [value] : [];
  });

  if (referenceValues && safeReferences && safeReferences.length < referenceValues.length) {
    omitted.add('creative:references-filtered');
  }
  if (safeReferences && safeReferences.length > 8) {
    omitted.add('creative:reference-limit');
  }
  const result = {
    prompt: boundedCreativeText(output.prompt, maxTextLength, 'creative:prompt-limit', omitted),
    model: boundedCreativeText(output.model, 200, 'creative:model-limit', omitted),
    references: safeReferences?.slice(0, 8),
    duration: typeof output.duration === 'number' && Number.isFinite(output.duration) ? output.duration : undefined,
    ratio: boundedCreativeText(extension.ratio, 50, 'creative:ratio-limit', omitted),
    resolution: boundedCreativeText(extension.resolution, 50, 'creative:resolution-limit', omitted),
    layerCount: layers?.length,
  };

  return Object.values(result).some(value => value !== undefined) ? result : undefined;
}

function readBounds (box: unknown): CanvasBounds | undefined {
  if (!isRecord(box) || !isRecord(box.min) || !isRecord(box.max)) {
    return undefined;
  }
  const { x, y } = box.min;
  const { x: maxX, y: maxY } = box.max;

  if (![x, y, maxX, maxY].every(value => typeof value === 'number' && Number.isFinite(value))) {
    return undefined;
  }
  if ((maxX as number) < (x as number) || (maxY as number) < (y as number)) {
    return undefined;
  }

  return { x: x as number, y: y as number, width: (maxX as number) - (x as number), height: (maxY as number) - (y as number) };
}

/** Only for snapshot comparison; not guaranteed to be format stable across versions. @hidden */
export function stableStringify (value: JSONValue): string {
  if (value === undefined) {
    return 'null';
  }
  if (value === null || typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }

  return `{${Object.keys(value)
    .filter(key => value[key] !== undefined)
    .sort()
    .map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
    .join(',')}}`;
}

/** Compare document contents by element ID between two snapshots, return a list of new, deleted, and modified items. */
export function diffCanvasDocuments (before: CanvasSnapshot, after: CanvasSnapshot): CanvasDocumentDiff {
  const previous = new Map(before.document.elements.map(element => [element.id, stableStringify(element as unknown as JSONValue)]));
  const current = new Map(after.document.elements.map(element => [element.id, stableStringify(element as unknown as JSONValue)]));

  return {
    createdIds: [...current.keys()].filter(id => !previous.has(id)),
    deletedIds: [...previous.keys()].filter(id => !current.has(id)),
    changedIds: [...current.keys()].filter(id => previous.has(id) && previous.get(id) !== current.get(id)),
    incomplete: [before, after].some(snapshot => snapshot.document.truncated === true
      || snapshot.document.elements.some(element => (element.omitted?.length ?? 0) > 0)),
  };
}

/** ID generation rules may change. Read CanvasSnapshot.snapshotId instead. @hidden */
export function createSnapshotId (document: CanvasDocument): string {
  const input = stableStringify(document);
  let hash = 2_166_136_261;

  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }

  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function extractElement (
  schema: unknown,
  allowedDomains: readonly string[],
  resolveProjectAssetURL: SnapshotOptions['resolveProjectAssetURL'],
  maxPropertyBytes: number,
  maxTextLength: number,
  remainingResourceUrls: number,
  remainingAssetPaths: number,
  zIndex: number,
  artis?: ArtisCanvasAdapter,
): CanvasElement | undefined {
  if (!isRecord(schema) || typeof schema.id !== 'string' || !schema.id || typeof schema.type !== 'string' || !schema.type || !isRecord(schema.property)) {
    return undefined;
  }
  const omitted = new Set<string>();
  const projectedProperty: Record<string, unknown> = {};
  const typePropertyKeys = PROPERTY_KEYS_BY_TYPE[schema.type];

  for (const [key, value] of Object.entries(schema.property)) {
    if (key === RESOURCE_KEYS_BY_TYPE[schema.type]) {
      omitted.add('properties:resource-urls');
    } else if (key === 'children' && (schema.type === 'group' || schema.type === 'frame' || schema.type === 'effects')) {
      continue;
    } else if (key === 'html' && schema.type === 'card') {
      omitted.add('properties:html');
    } else if (BASE_PROPERTY_KEYS.has(key) || typePropertyKeys?.has(key)) {
      projectedProperty[key] = value;
    } else {
      omitted.add('properties:unlisted');
    }
  }
  const property = sanitizeValue(projectedProperty, maxTextLength, omitted);

  if (!isRecord(property)) {
    return undefined;
  }
  const serializedProperties = stableStringify(property);
  const exceedsPropertyLimit = new TextEncoder().encode(serializedProperties).length > maxPropertyBytes;
  const properties = exceedsPropertyLimit ? {} : property;

  if (exceedsPropertyLimit) {
    omitted.add('properties:size-limit');
  }
  const allowedUrls: string[] = [];
  const projectPaths = new Set<string>();
  const file = isRecord(schema.extension) && isRecord(schema.extension.artisFile) ? schema.extension.artisFile : undefined;

  if (file) {
    const reference = extractProjectAssetPath(file.path, resolveProjectAssetURL);

    if (reference) { projectPaths.add(reference); }
  }

  for (const [key, value] of Object.entries(schema.property)) {
    if (key !== RESOURCE_KEYS_BY_TYPE[schema.type]) {
      continue;
    }
    const assetPath = extractProjectAssetPath(value, resolveProjectAssetURL);

    if (assetPath) {
      projectPaths.add(assetPath);
    } else if (isAllowedResourceURL(value, allowedDomains)) {
      allowedUrls.push(value);
    } else {
      omitted.add('assets:filtered');
    }
  }
  const resourceUrls = allowedUrls.slice(0, Math.max(0, remainingResourceUrls));
  const assetPaths = [...projectPaths].slice(0, Math.max(0, remainingAssetPaths));

  if (resourceUrls.length < allowedUrls.length) {
    omitted.add('assets:resource-url-limit');
  }
  if (assetPaths.length < projectPaths.size) {
    omitted.add('assets:project-path-limit');
  }
  let bounds: CanvasElement['bounds'];

  if (artis?.operations.getPixelBox && artis.operations.getViewBox) {
    try {
      const canvas = readBounds(artis.operations.getPixelBox(schema.id));
      const view = readBounds(artis.operations.getViewBox(schema.id));

      if (canvas || view) {
        bounds = { canvas, view };
      }
    } catch {
      // Some runtime elements are not ready until their media has loaded.
    }
  }
  if (!bounds) {
    omitted.add('bounds:runtime-unavailable');
  }
  const childrenIds = Array.isArray(schema.property.children)
    ? schema.property.children.filter((value): value is string => typeof value === 'string')
    : undefined;

  return {
    id: schema.id,
    type: schema.type,
    name: boundedCreativeText(schema.name, maxTextLength, 'name:text-limit', omitted),
    parentId: typeof schema.parentId === 'string' ? schema.parentId : undefined,
    childrenIds,
    visible: schema.visible !== false,
    locked: schema.isLocked === true,
    zIndex,
    properties,
    bounds,
    assets: resourceUrls.length || assetPaths.length ? { resourceUrls: resourceUrls.length ? resourceUrls : undefined, projectPaths: assetPaths.length ? assetPaths : undefined } : undefined,
    creative: readCreative(schema, maxTextLength, allowedDomains, omitted, resolveProjectAssetURL),
    runtime: { source: 'store', visible: schema.visible !== false, editable: schema.type !== 'effects' && schema.isLocked !== true && schema.isCoreEditable !== false, persistent: true },
    omitted: omitted.size ? [...omitted] : undefined,
  };
}

function readViewport (artis: ArtisCanvasAdapter): { zoom: number; x: number; y: number } {
  const translation = Array.isArray(artis.view.translation)
    ? artis.view.translation
    : artis.view.translation.toArray();

  return {
    zoom: artis.view.zoom,
    x: Number.isFinite(translation[0]) ? translation[0] : 0,
    y: Number.isFinite(translation[1]) ? translation[1] : 0,
  };
}

/** @hidden */
export function buildCanvasSnapshotFromSchemas ({ artis, canvasRevision, capabilities, detail, options, schemas }: SnapshotFromSchemasInput): CanvasSnapshot {
  const document = buildCanvasDocument(schemas, detail, options, artis);
  const backgroundConfig = artis.renderer?.background?.currentConfig;
  const background = backgroundConfig && typeof backgroundConfig.type === 'string'
    ? { type: backgroundConfig.type, ...(backgroundConfig.type === 'color' && typeof backgroundConfig.color === 'string' ? { value: backgroundConfig.color } : {}) }
    : undefined;
  const currentTime = artis.renderer?.time;

  return {
    protocolVersion: PROTOCOL_VERSION,
    canvasRevision,
    snapshotId: createSnapshotId(document),
    capturedAt: (options.now ?? (() => new Date()))().toISOString(),
    document,
    selection: { selectedIds: artis.operations.getActiveItemIds(), focusedGroupId: artis.operations.getFocusedGroupId?.(), effectsEditRootId: artis.operations.getEffectsEditRootId?.() },
    viewport: readViewport(artis),
    canvas: { readOnly: capabilities.readOnly, playing: artis.renderer?.playing, currentTime: typeof currentTime === 'number' && Number.isFinite(currentTime) ? currentTime : undefined, background },
    history: typeof artis.operations.canUndo === 'boolean' && typeof artis.operations.canRedo === 'boolean'
      ? { canUndo: artis.operations.canUndo, canRedo: artis.operations.canRedo }
      : undefined,
    capabilities,
  };
}

/** Construct the elements and version information needed to create a summary snapshot in an environment without an editor instance. */
export type RuntimeSnapshotInput = {
  schemas: unknown[];
  canvasRevision: number;
  capabilities: CanvasCapabilities;
  options?: SnapshotOptions;
  selectedIds?: string[];
}

/** Directly build an abstract snapshot from the element data. Use the unit scale and origin offset for the environment without a viewport. */
export function buildCanvasSnapshotForRuntime ({ schemas, canvasRevision, capabilities, options = {}, selectedIds = [] }: RuntimeSnapshotInput): CanvasSnapshot {
  const document = buildCanvasDocument(schemas, 'summary', options);

  return {
    protocolVersion: PROTOCOL_VERSION,
    canvasRevision,
    snapshotId: createSnapshotId(document),
    capturedAt: (options.now ?? (() => new Date()))().toISOString(),
    document,
    selection: { selectedIds },
    viewport: { zoom: 1, x: 0, y: 0 },
    capabilities,
  };
}

function buildCanvasDocument (schemas: unknown[], detail: SnapshotDetail, options: SnapshotOptions, artis?: ArtisCanvasAdapter): CanvasDocument {
  const maxElements = options.maxElements ?? DEFAULT_MAX_ELEMENTS;
  const maxPropertyBytes = detail === 'full'
    ? options.maxFullPropertyBytes ?? DEFAULT_MAX_FULL_PROPERTY_BYTES
    : options.maxSummaryPropertyBytes ?? DEFAULT_MAX_SUMMARY_PROPERTY_BYTES;
  const maxTextLength = options.maxTextLength ?? DEFAULT_MAX_TEXT_LENGTH;
  const maxResourceUrls = options.maxResourceUrls ?? DEFAULT_MAX_RESOURCE_URLS;
  const maxAssetPaths = options.maxAssetPaths ?? DEFAULT_MAX_ASSET_PATHS;
  const allowedDomains = options.allowedResourceDomains ?? [];
  const elements: CanvasElement[] = [];
  let remainingResourceUrls = maxResourceUrls;
  let remainingAssetPaths = maxAssetPaths;
  const siblingIndices = new Map<string, number>();

  for (const schema of schemas.slice(0, maxElements)) {
    const parentKey = isRecord(schema) && typeof schema.parentId === 'string' ? schema.parentId : '';
    const zIndex = siblingIndices.get(parentKey) ?? 0;

    siblingIndices.set(parentKey, zIndex + 1);
    const element = extractElement(schema, allowedDomains, options.resolveProjectAssetURL, maxPropertyBytes, maxTextLength, remainingResourceUrls, remainingAssetPaths, zIndex, artis);

    if (element) {
      elements.push(element);
      remainingResourceUrls -= element.assets?.resourceUrls?.length ?? 0;
      remainingAssetPaths -= element.assets?.projectPaths?.length ?? 0;
    }
  }
  const document: CanvasDocument = {
    elements,
    truncated: schemas.length > elements.length,
    totalElementCount: schemas.length,
  };

  if (artis && options.readRuntimeLayers) {
    const runtimeLayers: CanvasElement[] = [];

    for (const element of elements) {
      if (element.type !== 'effects' || runtimeLayers.length >= 100) {
        continue;
      }
      try {
        runtimeLayers.push(...options.readRuntimeLayers(element.id).slice(0, 100 - runtimeLayers.length));
      } catch { /* Effects may still be loading. */ }
    }
    if (runtimeLayers.length) {
      document.runtimeLayers = runtimeLayers;
    }
  }

  return document;
}

/** @hidden */
export function buildCanvasSnapshot (input: SnapshotInput): CanvasSnapshot {
  return buildCanvasSnapshotFromSchemas({ ...input, schemas: input.artis.operations.getItemSchemas() });
}

/** Extract documents from element data based on conditions, which can be done on the server side without creating a canvas instance. */
export function inspectCanvasSchemas (schemas: unknown[], options: CanvasInspectionOptions = {}): CanvasDocument {
  const ids = options.elementIds ? new Set(options.elementIds) : undefined;
  const types = options.types ? new Set(options.types) : undefined;
  const siblingIndices = new Map<string, number>();
  const matching = schemas.flatMap(schema => {
    if (!isRecord(schema)) {
      return [];
    }
    const parentKey = typeof schema.parentId === 'string' ? schema.parentId : '';
    const zIndex = siblingIndices.get(parentKey) ?? 0;

    siblingIndices.set(parentKey, zIndex + 1);

    return (!ids || ids.has(String(schema.id))) && (!types || types.has(String(schema.type))) ? [{ schema, zIndex }] : [];
  });
  const offset = Math.max(0, options.offset ?? 0);
  const limit = Math.min(100, Math.max(1, options.limit ?? 50));
  const selected = matching.slice(offset, offset + limit);
  const elements: CanvasElement[] = [];
  let remainingResourceUrls = options.maxResourceUrls ?? DEFAULT_MAX_RESOURCE_URLS;
  let remainingAssetPaths = options.maxAssetPaths ?? DEFAULT_MAX_ASSET_PATHS;

  for (const { schema, zIndex } of selected) {
    const element = extractElement(schema, options.allowedResourceDomains ?? [], options.resolveProjectAssetURL, options.maxFullPropertyBytes ?? DEFAULT_MAX_FULL_PROPERTY_BYTES, options.maxTextLength ?? DEFAULT_MAX_TEXT_LENGTH, remainingResourceUrls, remainingAssetPaths, zIndex);

    if (element) {
      elements.push(element);
      remainingResourceUrls -= element.assets?.resourceUrls?.length ?? 0;
      remainingAssetPaths -= element.assets?.projectPaths?.length ?? 0;
    }
  }

  return { elements, totalElementCount: matching.length, truncated: offset + selected.length < matching.length };
}
