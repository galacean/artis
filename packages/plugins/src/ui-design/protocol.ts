import * as v from 'valibot';
import { toJsonSchema } from '@valibot/to-json-schema';
import { ProtocolValidationError } from '@galacean/artis-agent-sdk/protocol';
import type { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { RESOURCE_REFERENCE_PATTERN } from '@galacean/artis-app-protocol';
import type { HtmlQualityRuleId } from '@galacean/design-system/html-quality';
import type { HtmlQualityFinding } from '@galacean/design-system/html-quality';

export type { HtmlQualityFinding, HtmlQualityRuleId } from '@galacean/design-system/html-quality';

/** Check the source code for issues specific to a fixed HTML version, allowing users to choose the problems to address. */
export type UIHTMLQualityReport = {
  schemaVersion: 1;
  rulesetVersion: string;
  /** Calculate the SHA-256 hash of the result from `canonicalSerialize({ html, tokenCSS })` before publishing to identify and verify the corresponding content. */
  sourceHash: string;
  designSystem: DesignSystemRef;
  findings: HtmlQualityFinding[];
}

/** Import the available design system and its version. */
export type DesignSystemRef = {
  id: string;
  revision: number;
  contentHash: string;
}

/** The output target, device, and optional design reference to be used when designing the startup interface. */
export type UIDesignRequest = {
  output: 'html' | 'image' | 'design-system';
  device: 'desktop' | 'mobile';
  viewport?: { width: number; height: number };
  designSystem?: DesignSystemRef;
  /** Need to continue modifying existing works with their baseline revision numbers. */
  targetArtifact?: { id: string; revision: number };
  sourceWorkflowId?: string;
  /** Select to replace the selected version or create a new variant. */
  revisionMode?: 'replace-selected' | 'new-variant';
  /** Derived from the target work's corresponding version quality report, specify the issues to be modified this round. */
  qualityRevision?: { sourceHash: string; findingIndexes: number[] };
  /** Reference work IDs, without duplicates. */
  referenceArtifactIds?: string[];
  /** HTML only: reuse generated PNG assets in the project, referenced in pages as ui-asset:asset-N. */
  referenceAssetPaths?: string[];
}

/** Editor presets for output form, device, viewport, and design system; carrying preferences does not automatically start a design workflow. */
export type UIDesignPreferences = Pick<UIDesignRequest, 'output' | 'device' | 'viewport' | 'designSystem'>;

/** Locate references to generated works in the design task. */
export type UIArtifactRef = {
  id: string;
  revision: number;
  contentHash: string;
}

/** The ID, status, and preview information for card and history list items. */
export type UIArtifactSummary = UIArtifactRef & {
  kind: 'html' | 'image' | 'design-system';
  renderer: 'html' | 'image' | 'design-system';
  title: string;
  quality?: UIHTMLQualityReport;
}

/** Read the content of the document obtained from the specified interface version. */
export type UIArtifactDocumentResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  artifact: {
    artifactRef: UIArtifactRef;
    kind: 'html' | 'design-system';
    renderer: 'html' | 'design-system';
    title: string;
    entry?: string;
    files: Record<string, string>;
    quality?: UIHTMLQualityReport;
  };
}

/** List historical revisions of the same work with summaries. */
export type UIArtifactRevisionListResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  artifactId: string;
  revisions: UIArtifactSummary[];
}

/** Read the preview content returned when reading an unpublished interface draft. */
export type UIDraftPreviewResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  workflowId: string;
  status: 'running' | 'paused' | 'completed' | 'failed' | 'canceled';
  stateVersion: number;
  draftCursor: number;
  logicalViewport: { width: number; height: number };
  content: string;
  /** Target for revising an existing result in place; do not create a separate draft card on the canvas. */
  targetArtifact?: { id: string; revision: number };
}

/** Project-level interface design preferences and design system settings. */
export type UIProjectConfig = {
  schemaVersion: 1;
  configVersion: number;
  defaults: {
    output: UIDesignRequest['output'];
    device: UIDesignRequest['device'];
    designSystem?: DesignSystemRef;
  };
}

/** A single design system available for the current project. */
export type UIDesignSystemOption = {
  reference: DesignSystemRef;
  name: string;
  description: string;
  markdown: string;
  source: 'builtin' | 'project';
  readOnly: boolean;
  preview?: {
    background: string;
    foreground: string;
    primary: string;
    secondary: string;
    surface: string;
    radius: string;
    headline: string;
    body: string;
  };
}

/** List available design systems and their selection information. */
export type UIDesignSystemCatalogResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  designSystems: UIDesignSystemOption[];
  defaultDesignSystem?: DesignSystemRef;
}

/** Return the configuration and reference information that were restored during the project design context recovery. */
export type UIProjectContextResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  config: UIProjectConfig;
  designSystems: UIDesignSystemOption[];
}

/** Design workflow for users to choose to continue and their last progress. */
export type UIRecoverableWorkflowSummary = {
  workflowId: string;
  output: UIDesignRequest['output'];
  device: UIDesignRequest['device'];
  stage: string;
  draftCursor: number;
  updatedAt: string;
}

/** Retrieve a summary list of workflows that can continue execution within a project. */
export type UIRecoverableWorkflowsResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  workflows: UIRecoverableWorkflowSummary[];
  discardedWorkflowIds: string[];
}

/** Save the documentation and version information submitted during the project design system submission. */
export type SaveUIProjectDesignSystemRequest = {
  protocolVersion: typeof PROTOCOL_VERSION;
  designSystemId?: string;
  expectedRevision: number;
  markdown: string;
}

/** Return the project design system information after saving. */
export type SaveUIProjectDesignSystemResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  designSystem: UIDesignSystemOption;
}

const positiveInteger = v.pipe(v.number(), v.finite(), v.integer(), v.minValue(1));
const nonNegativeInteger = v.pipe(v.number(), v.finite(), v.integer(), v.minValue(0));
const sha256HexSchema = v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/));
const boundedString = v.pipe(v.string(), v.minLength(1), v.maxLength(200));
const designSystemRefSchema = v.strictObject({
  id: v.pipe(v.string(), v.regex(/^(builtin:[a-z0-9][a-z0-9-]{0,127}|project:[A-Za-z0-9][A-Za-z0-9._-]{0,127})$/)),
  revision: positiveInteger,
  contentHash: sha256HexSchema,
});

const text = v.pipe(v.string(), v.minLength(1), v.maxLength(1000));
const HTML_QUALITY_RULE_IDS = [
  'filler-copy',
  'metric-source',
  'image-alt',
  'control-label',
  'main-landmark',
  'heading-font',
  'token-colors',
  'cjk-leading',
  'css-syntax',
] as const satisfies readonly HtmlQualityRuleId[];

/** @hidden */
export const uiHTMLQualityReportSchema = v.strictObject({
  schemaVersion: v.literal(1),
  rulesetVersion: boundedString,
  sourceHash: sha256HexSchema,
  designSystem: designSystemRefSchema,
  findings: v.pipe(v.array(v.strictObject({
    ruleId: v.picklist(HTML_QUALITY_RULE_IDS),
    severity: v.picklist(['warning', 'suggestion']),
    message: text,
    suggestion: text,
    evidence: v.strictObject({ file: boundedString, snippet: v.pipe(v.string(), v.maxLength(240)) }),
  })), v.maxLength(27)),
});

/** Check if the input conforms to the HTML quality report structure. */
export function isUIHTMLQualityReport (value: unknown): value is UIHTMLQualityReport {
  return v.is(uiHTMLQualityReportSchema, value);
}

/** The maximum number of works that can be referenced by a single design request is allowed. */
export const MAX_UI_REFERENCE_ARTIFACTS = 10;

/** The maximum number of resources that a design request allows to be referenced. */
export const MAX_UI_REFERENCE_ASSETS = 6;

const uiReferenceAssetPath = v.pipe(v.string(), v.regex(RESOURCE_REFERENCE_PATTERN));

const uiIdentifier = v.pipe(v.string(), v.regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/));

/** @hidden */
export const uiDesignRequestSchema = v.strictObject({
  output: v.picklist(['html', 'image', 'design-system']),
  device: v.picklist(['desktop', 'mobile']),
  viewport: v.optional(v.strictObject({
    width: v.pipe(positiveInteger, v.maxValue(8192)),
    height: v.pipe(positiveInteger, v.maxValue(8192)),
  })),
  designSystem: v.optional(designSystemRefSchema),
  targetArtifact: v.optional(v.strictObject({
    id: uiIdentifier,
    revision: positiveInteger,
  })),
  sourceWorkflowId: v.optional(uiIdentifier),
  revisionMode: v.optional(v.picklist(['replace-selected', 'new-variant'])),
  qualityRevision: v.optional(v.strictObject({
    sourceHash: sha256HexSchema,
    findingIndexes: v.pipe(v.array(v.pipe(nonNegativeInteger, v.maxValue(26))), v.minLength(1), v.maxLength(27)),
  })),
  referenceArtifactIds: v.optional(v.pipe(v.array(uiIdentifier), v.maxLength(MAX_UI_REFERENCE_ARTIFACTS))),
  referenceAssetPaths: v.optional(v.pipe(v.array(uiReferenceAssetPath), v.maxLength(MAX_UI_REFERENCE_ASSETS))),
});

/** Generate a JSON Schema for a user interface design request that constrains or defines the input for a model or tool. */
export function createUIDesignRequestJSONSchema (): Record<string, unknown> {
  const { $schema: _schema, ...schema } = toJsonSchema(uiDesignRequestSchema, {
    target: 'draft-07',
    overrideAction: ({ valibotAction, jsonSchema }) => valibotAction.type === 'finite' ? jsonSchema : undefined,
  });
  const references = schema.properties?.referenceArtifactIds;

  if (typeof references === 'object' && references !== null) {
    references.uniqueItems = true;
  }
  const assets = schema.properties?.referenceAssetPaths;

  if (typeof assets === 'object' && assets !== null) {
    assets.uniqueItems = true;
  }
  const qualityRevision = schema.properties?.qualityRevision;

  if (typeof qualityRevision === 'object' && qualityRevision !== null && 'properties' in qualityRevision) {
    const findingIndexes = (qualityRevision.properties as Record<string, unknown> | undefined)?.findingIndexes;

    if (typeof findingIndexes === 'object' && findingIndexes !== null) {
      (findingIndexes as Record<string, unknown>).uniqueItems = true;
    }
  }

  return schema;
}

/** Validate and parse the interface design request, throwing an exception if the fields do not conform to the protocol. */
export function parseUIDesignRequest (input: unknown): UIDesignRequest {
  const parsed = v.safeParse(uiDesignRequestSchema, input);

  if (!parsed.success) { throw new ProtocolValidationError('UIDesignRequest does not match the design plugin schema.'); }
  const request = parsed.output;

  if (request.referenceArtifactIds && new Set(request.referenceArtifactIds).size !== request.referenceArtifactIds.length) {
    throw new ProtocolValidationError('referenceArtifactIds must not contain duplicates');
  }
  if (request.referenceAssetPaths && new Set(request.referenceAssetPaths).size !== request.referenceAssetPaths.length) {
    throw new ProtocolValidationError('referenceAssetPaths must not contain duplicates');
  }
  if (request.referenceAssetPaths?.length && request.output !== 'html') {
    throw new ProtocolValidationError('referenceAssetPaths is only supported for html output');
  }
  if (request.qualityRevision && (request.output !== 'html' || !request.targetArtifact || request.revisionMode !== 'replace-selected')) {
    throw new ProtocolValidationError('qualityRevision requires an html target and replace-selected revision mode');
  }
  if (request.qualityRevision && new Set(request.qualityRevision.findingIndexes).size !== request.qualityRevision.findingIndexes.length) {
    throw new ProtocolValidationError('qualityRevision findingIndexes must not contain duplicates');
  }

  return request;
}
