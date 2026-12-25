import type {
  DesignSystemFrontMatter,
  DesignSystemPatchEvent,
} from '@galacean/design-system';
import type { HtmlPatchContent } from '@galacean/design-system-ui';
import type { HtmlIntentPage } from './demo-html-prototype';
import type { UIAgentCardPhase } from './constants';

export const UI_AGENT_CARD_EXTENSION_KEY = 'uiAgentCard';
export const UI_GENERATOR_ARTIFACT_EXTENSION_KEY = 'uiGeneratorArtifact';

export type AgentArtifactPhase = 'prefill' | 'patch' | 'final'
export type AgentArtifactInputPhase = AgentArtifactPhase | UIAgentCardPhase
export type AgentArtifactType = 'design-system' | 'html'

export type AgentPageLayout = {
  shell?: string;
  header?: string;
  footer?: string;
  sidebar?: string;
  sharedRegions?: string[];
  contentRegions?: string[];
}

export type AgentArtifactMetadata = {
  width: number;
  height: number;
  layoutBlueprint?: HtmlIntentPage['layoutBlueprint'];
  layout?: AgentPageLayout;
  pageCount?: number;
  pageIndex?: number;
  pageTitle?: string;
  [key: string]: unknown;
}

export type UiAgentCardExtension = {
  id: string;
  requirementId: string;
  artifactType: AgentArtifactType;
  pageId?: string;
}

export type UiGeneratorArtifactExtension = {
  requirementId: string;
  artifactType: AgentArtifactType;
  phase: AgentArtifactPhase;
  metadata: AgentArtifactMetadata;
  pageId?: string;
  patchContent?: AgentPatchContent;
}

export type AgentPatchContent =
  | {
    kind: 'design-md-front-matter';
    artifactType: 'design-system';
    mode: 'replace';
    frontMatter: DesignSystemFrontMatter;
  }
  | {
    kind: 'design-md-markdown-body';
    artifactType: 'design-system';
    mode: 'replace';
    markdownBody: string;
  }
  | {
    kind: 'design-md-full';
    artifactType: 'design-system';
    mode: 'replace';
    frontMatter: DesignSystemFrontMatter;
    markdownBody: string;
  }
  | HtmlPatchContent

export type AgentHtmlPage = HtmlIntentPage

export type RuntimeDesignSystemPatchEvent = Pick<DesignSystemPatchEvent, 'phase'> & {
  patchContent: AgentPatchContent;
}

type PlainRecord = Record<string, unknown>

function isPlainRecord (value: unknown): value is PlainRecord {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function getExtensionStringField (
  item: { getExtension: (key: string) => unknown },
  extensionKey: string,
  field: string,
): string | undefined {
  const extension = item.getExtension(extensionKey);

  if (!isPlainRecord(extension)) {
    return undefined;
  }
  const value = extension[field];

  return typeof value === 'string' ? value : undefined;
}

export function toAgentArtifactPhase (
  phase: AgentArtifactInputPhase,
): AgentArtifactPhase {
  return phase === 'patching' ? 'patch' : phase;
}

export function toUiAgentCardPhase (
  phase: AgentArtifactInputPhase,
): UIAgentCardPhase {
  return phase === 'patch' ? 'patching' : phase;
}

export function getUiAgentRequirementId (
  item: { getExtension: (key: string) => unknown } | undefined,
): string | undefined {
  if (!item) {
    return undefined;
  }

  return (
    getExtensionStringField(item, UI_AGENT_CARD_EXTENSION_KEY, 'requirementId') ??
    getExtensionStringField(item, UI_GENERATOR_ARTIFACT_EXTENSION_KEY, 'requirementId')
  );
}

export function createAgentArtifactExtension ({
  artifactType,
  metadata,
  pageId,
  patchContent,
  phase,
  requirementId,
}: {
  artifactType: AgentArtifactType;
  metadata: AgentArtifactMetadata;
  phase: AgentArtifactInputPhase;
  requirementId: string;
  pageId?: string;
  patchContent?: AgentPatchContent;
}): UiGeneratorArtifactExtension {
  return {
    artifactType,
    metadata,
    phase: toAgentArtifactPhase(phase),
    requirementId,
    ...(pageId ? { pageId } : {}),
    ...(patchContent ? { patchContent } : {}),
  };
}

export function createUiAgentCardExtension ({
  artifactType,
  id,
  pageId,
  requirementId,
}: UiAgentCardExtension): UiAgentCardExtension {
  return {
    artifactType,
    id,
    requirementId,
    ...(pageId ? { pageId } : {}),
  };
}

export function createAgentExtension ({
  artifactType,
  id,
  metadata,
  pageId,
  patchContent,
  phase,
  requirementId,
}: {
  artifactType: AgentArtifactType;
  id: string;
  metadata: AgentArtifactMetadata;
  phase: AgentArtifactInputPhase;
  requirementId: string;
  pageId?: string;
  patchContent?: AgentPatchContent;
}) {
  return {
    source: 'agent',
    [UI_AGENT_CARD_EXTENSION_KEY]: createUiAgentCardExtension({
      artifactType,
      id,
      pageId,
      requirementId,
    }),
    [UI_GENERATOR_ARTIFACT_EXTENSION_KEY]: createAgentArtifactExtension({
      artifactType,
      metadata,
      pageId,
      patchContent,
      phase,
      requirementId,
    }),
  };
}
