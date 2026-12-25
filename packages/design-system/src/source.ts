import { createDesignSystemLintArtifactFromMarkdown } from './design-markdown';
import { parseDesignMd } from './parser';
import {
  buildDesignMdTailwindConfig,
  designMdTokensWithTheme,
  withDesignMdThemeTailwindConfig,
  withDesignMdTailwindConfig,
} from './tailwind-config';
import type {
  DesignMdLintArtifact,
  DesignMdTheme,
} from './types';

type PlainRecord = Record<string, unknown>
type DesignSystemSerializedTokens = DesignMdLintArtifact['tokens']

/** Design the list of phases supported by the system card. */
export const DESIGN_SYSTEM_CARD_PHASES = ['prefill', 'patching', 'final'] as const;

/** The current design system handles the card's design stage. */
export type DesignSystemCardPhase = typeof DESIGN_SYSTEM_CARD_PHASES[number]

/** The initial phase for designing a new system card. */
export const DEFAULT_DESIGN_SYSTEM_CARD_PHASE: DesignSystemCardPhase = 'prefill';

/** Write the design tokens that are part of the DESIGN.md file header. */
export type DesignSystemFrontMatter = Partial<DesignSystemSerializedTokens>

/** Determine whether to replace the existing content with a patch or append it to the end. */
export type DesignSystemPatchMode = 'replace' | 'append'

/** An event to replace or append content in the design document incrementally. */
export type DesignSystemPatchEvent = {
  phase?: DesignSystemCardPhase;
  kind?: 'design-md-front-matter' | 'design-md-markdown-body' | 'design-md-full';
  artifactType?: 'design-system';
  mode?: 'replace';
  reset?: boolean;
  frontMatter?: DesignSystemFrontMatter;
  frontMatterMode?: 'merge' | 'replace';
  markdownBody?: string;
  markdownBodyMode?: DesignSystemPatchMode;
}

/** The host-provided design document content and stage information. */
export type DesignSystemSourceInput = {
  designMd?: unknown;
  frontMatter?: unknown;
  lint?: unknown;
  markdownBody?: unknown;
  phase?: unknown;
  theme?: unknown;
}

/** Update or add content and phases of the revised design document. */
export type DesignSystemSourceState = {
  phase: DesignSystemCardPhase;
  frontMatter: DesignSystemFrontMatter;
  lint: DesignMdLintArtifact;
  markdownBody: string;
  theme: DesignMdTheme;
}

const DEFAULT_TOKENS: DesignSystemSerializedTokens = {
  name: 'Design System Preview',
  colors: {
    primary: '#345DFF',
    'on-primary': '#FFFFFF',
    secondary: '#7C3AED',
    'on-secondary': '#FFFFFF',
    tertiary: '#08A750',
    'on-tertiary': '#FFFFFF',
    error: '#FF4D4F',
    'on-error': '#FFFFFF',
    background: '#F6F8FF',
    'on-background': '#19182A',
    surface: '#FFFFFF',
    'surface-dim': '#EEF2FF',
    'surface-container': '#EDF2FF',
    'surface-container-high': '#E2E8FF',
    'surface-container-highest': '#D8E0FF',
    'on-surface': '#19182A',
    'on-surface-variant': '#6B7280',
    outline: '#A8B3CF',
    'outline-variant': '#D5DDF2',
    'inverse-surface': '#19182A',
    'inverse-on-surface': '#FFFFFF',
  },
  typography: {
    'headline-lg': {
      fontFamily: 'Alibaba PuHuiTi',
      fontSize: '72px',
      fontWeight: '600',
      lineHeight: '80px',
    },
    'body-md': {
      fontFamily: 'Alibaba PuHuiTi',
      fontSize: '16px',
      fontWeight: '400',
      lineHeight: '24px',
    },
    'label-md': {
      fontFamily: 'Alibaba PuHuiTi',
      fontSize: '14px',
      fontWeight: '600',
      lineHeight: '20px',
    },
  },
  rounded: {
    sm: '8px',
    DEFAULT: '12px',
    md: '12px',
    lg: '16px',
    xl: '20px',
    full: '9999px',
  },
  spacing: {
    unit: '8px',
    gutter: '24px',
  },
  components: {},
};
const DEFAULT_MARKDOWN_BODY = '# Design System Preview';
const DEFAULT_FRONT_MATTER = tokensToFrontMatter(DEFAULT_TOKENS);

/** Create the initial state using the built-in design document. */
export function createDefaultDesignSystemSourceState (): DesignSystemSourceState {
  const lint = createDesignSystemLintFromParts(DEFAULT_FRONT_MATTER, DEFAULT_MARKDOWN_BODY);
  const parsed = parseDesignMd(lint);

  return {
    phase: DEFAULT_DESIGN_SYSTEM_CARD_PHASE,
    frontMatter: DEFAULT_FRONT_MATTER,
    lint,
    markdownBody: DEFAULT_MARKDOWN_BODY,
    theme: parsed.theme,
  };
}

/** Convert the host-provided document content and phase into a state that can be further edited. */
export function resolveDesignSystemSourceState (
  input: DesignSystemSourceInput = {},
): DesignSystemSourceState {
  const designMd = typeof input.designMd === 'string' ? input.designMd : undefined;
  const hasDesignMd = designMd !== undefined;
  const inputLint = hasDesignMd
    ? createDesignSystemLintArtifactFromMarkdown(designMd)
    : input.lint;
  const frontMatter = resolveFrontMatter(
    hasDesignMd ? undefined : input.frontMatter,
    inputLint,
  );
  const markdownBody = resolveMarkdownBody(
    hasDesignMd ? undefined : input.markdownBody,
    inputLint,
  );
  const baseLint = isLintArtifact(inputLint)
    ? inputLint
    : createDesignSystemLintFromParts(frontMatter, markdownBody);
  const parsed = parseDesignMd(baseLint);
  const hasInputTheme = isDesignMdTheme(input.theme);
  const theme = hasInputTheme ? input.theme as DesignMdTheme : parsed.theme;
  const lint = hasInputTheme
    ? withDesignMdThemeTailwindConfig(baseLint, theme)
    : withDesignMdTailwindConfig(baseLint);

  return {
    phase: normalizeDesignSystemPhase(input.phase ?? (hasDesignMd ? 'final' : undefined)),
    frontMatter,
    lint,
    markdownBody,
    theme,
  };
}

/** Replace or append design documents in the patch mode and return the updated state. */
export function applyDesignSystemPatchToSourceState (
  current: DesignSystemSourceState,
  patch: unknown,
): DesignSystemSourceState | undefined {
  if (!isDesignSystemPatchEvent(patch)) {
    return undefined;
  }

  const phase = resolvePatchPhase(patch);
  const frontMatterMode = patch.frontMatterMode ?? (patch.mode === 'replace' ? 'replace' : undefined);
  const markdownBodyMode = patch.markdownBodyMode ?? patch.mode;
  const shouldReset = patch.reset === true;
  const nextFrontMatter = shouldReset
    ? {}
    : applyFrontMatterPatch(current.frontMatter, patch.frontMatter, frontMatterMode);
  const nextMarkdownBody = shouldReset
    ? ''
    : applyMarkdownBodyPatch(current.markdownBody, patch.markdownBody, markdownBodyMode);
  const baseLint = createDesignSystemLintFromParts(nextFrontMatter, nextMarkdownBody);
  const parsed = parseDesignMd(baseLint);
  const nextTheme = patch.frontMatter || shouldReset ? parsed.theme : current.theme;
  const nextLint = withDesignMdThemeTailwindConfig(baseLint, nextTheme);

  return {
    phase,
    frontMatter: nextFrontMatter,
    lint: nextLint,
    markdownBody: nextMarkdownBody,
    theme: nextTheme,
  };
}

/** Write the edited theme back to the design document state. */
export function applyDesignSystemThemeToSourceState (
  current: DesignSystemSourceState,
  theme: DesignMdTheme,
): DesignSystemSourceState {
  const nextFrontMatter = normalizeDesignMdTokens(
    designMdTokensWithTheme(current.lint.tokens, theme),
  );
  const baseLint = createDesignSystemLintFromParts(
    nextFrontMatter,
    current.markdownBody,
  );

  return {
    ...current,
    frontMatter: nextFrontMatter,
    lint: withDesignMdThemeTailwindConfig(baseLint, theme),
    theme,
  };
}

/** Combine the separated document content and tokens into the check product. */
export function createDesignSystemLintFromParts (
  frontMatter: DesignSystemFrontMatter,
  markdownBody: string,
): DesignMdLintArtifact {
  const tokens = normalizeDesignMdTokens(frontMatter);
  const content = [
    serializeFrontMatter(tokens),
    markdownBody.trim(),
  ].filter(Boolean).join('\n\n');

  return {
    summary: {
      errors: 0,
      warnings: 0,
      infos: 1,
    },
    sections: inferMarkdownSections(markdownBody),
    documentSections: [
      {
        heading: '',
        content,
      },
    ],
    tokens,
    tailwindConfig: buildDesignMdTailwindConfig(tokens),
  };
}

/** Convert the external stage value to a supported card stage. */
export function normalizeDesignSystemPhase (value: unknown): DesignSystemCardPhase {
  return value === 'patching' || value === 'final' || value === 'prefill'
    ? value
    : DEFAULT_DESIGN_SYSTEM_CARD_PHASE;
}

/** Check if the input is a design document patch event. */
export function isDesignSystemPatchEvent (value: unknown): value is DesignSystemPatchEvent {
  if (!isPlainRecord(value)) {
    return false;
  }

  const hasValidPhase =
    value.phase === undefined || normalizeDesignSystemPhase(value.phase) === value.phase;
  const hasValidArtifactType =
    value.artifactType === undefined || value.artifactType === 'design-system';
  const hasValidMode =
    value.mode === undefined || value.mode === 'replace';
  const hasNoLegacyRawDesignMd =
    value.designMd === undefined && value.designMdPath === undefined;
  const hasPatchContent =
    value.reset === true ||
    value.frontMatter !== undefined ||
    value.markdownBody !== undefined;

  if (!hasValidPhase || !hasValidArtifactType || !hasValidMode || !hasNoLegacyRawDesignMd) {
    return false;
  }

  if (value.kind === undefined) {
    return hasPatchContent;
  }

  if (value.kind === 'design-md-front-matter') {
    return value.reset === true || value.frontMatter !== undefined;
  }

  if (value.kind === 'design-md-markdown-body') {
    return value.reset === true || value.markdownBody !== undefined;
  }

  return value.kind === 'design-md-full' && hasPatchContent;
}

function resolvePatchPhase (patch: DesignSystemPatchEvent): DesignSystemCardPhase {
  if (patch.phase) {
    return patch.phase;
  }

  return patch.kind === 'design-md-full' ? 'final' : 'patching';
}

function resolveFrontMatter (
  frontMatter: unknown,
  lint: unknown,
): DesignSystemFrontMatter {
  if (isPlainRecord(frontMatter)) {
    return normalizeDesignMdTokens(frontMatter);
  }

  if (isLintArtifact(lint)) {
    return tokensToFrontMatter(lint.tokens);
  }

  return DEFAULT_FRONT_MATTER;
}

function resolveMarkdownBody (
  markdownBody: unknown,
  lint: unknown,
): string {
  if (typeof markdownBody === 'string') {
    return markdownBody;
  }

  const content = isLintArtifact(lint)
    ? lint.documentSections?.map(section => section.content).join('\n') ?? ''
    : DEFAULT_MARKDOWN_BODY;

  return stripMarkdownFrontMatter(content);
}

function applyFrontMatterPatch (
  current: DesignSystemFrontMatter,
  patch: DesignSystemFrontMatter | undefined,
  mode: 'merge' | 'replace' = 'merge',
): DesignSystemFrontMatter {
  if (!patch) {
    return current;
  }

  if (mode === 'replace') {
    return normalizeDesignMdTokens(patch);
  }

  return normalizeDesignMdTokens(deepMerge(current, patch));
}

function applyMarkdownBodyPatch (
  current: string,
  patch: string | undefined,
  mode: DesignSystemPatchMode = 'replace',
): string {
  if (patch === undefined) {
    return current;
  }

  if (mode === 'append') {
    return [current.trim(), patch.trim()].filter(Boolean).join('\n\n');
  }

  return patch;
}

function normalizeDesignMdTokens (value: unknown): DesignSystemSerializedTokens {
  const record = isPlainRecord(value) ? value : {};

  return {
    name: typeof record.name === 'string' ? record.name : undefined,
    colors: stringMap(record.colors),
    typography: typographyMap(record.typography),
    rounded: stringMap(record.rounded),
    spacing: stringMap(record.spacing),
    components: componentMap(record.components),
  };
}

function tokensToFrontMatter (tokens: DesignSystemSerializedTokens): DesignSystemFrontMatter {
  return normalizeDesignMdTokens({
    name: tokens.name,
    colors: tokens.colors,
    typography: tokens.typography,
    rounded: tokens.rounded,
    spacing: tokens.spacing,
    components: tokens.components,
  });
}

function stripMarkdownFrontMatter (markdown: string): string {
  return markdown.replace(/^---\s*\n[\s\S]*?\n---\s*/m, '').trim();
}

function serializeFrontMatter (tokens: DesignSystemSerializedTokens): string {
  return `---\n${serializeYamlRecord(tokens).trim()}\n---`;
}

function serializeYamlRecord (record: PlainRecord, indent = 0): string {
  const space = ' '.repeat(indent);

  return Object.entries(record)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => {
      if (isPlainRecord(value)) {
        const children = serializeYamlRecord(value, indent + 2);

        return children ? `${space}${key}:\n${children}` : `${space}${key}: {}`;
      }

      return `${space}${key}: ${serializeYamlScalar(value)}`;
    })
    .join('\n');
}

function serializeYamlScalar (value: unknown): string {
  if (typeof value !== 'string') {
    return JSON.stringify(value);
  }
  if (!value || /[:#{}[\],&*?|<>=!%@`-]/.test(value) || /^\s|\s$/.test(value)) {
    return JSON.stringify(value);
  }

  return value;
}

function inferMarkdownSections (markdownBody: string): string[] {
  return markdownBody
    .split('\n')
    .map(line => /^#{1,6}\s+(.+?)\s*$/.exec(line)?.[1])
    .filter((heading): heading is string => !!heading);
}

function stringMap (value: unknown): Record<string, string> {
  if (!isPlainRecord(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value).flatMap(([key, rawValue]) => (
      typeof rawValue === 'string' ? [[key, rawValue]] : []
    )),
  );
}

function typographyMap (value: unknown): DesignSystemSerializedTokens['typography'] {
  if (!isPlainRecord(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value).flatMap(([key, rawValue]) => (
      isPlainRecord(rawValue)
        ? [[key, stringMap(rawValue)]]
        : []
    )),
  );
}

function componentMap (value: unknown): DesignSystemSerializedTokens['components'] {
  if (!isPlainRecord(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value).flatMap(([key, rawValue]) => (
      isPlainRecord(rawValue)
        ? [[key, stringMap(rawValue)]]
        : []
    )),
  );
}

function deepMerge (base: unknown, patch: unknown): PlainRecord {
  const baseRecord = isPlainRecord(base) ? base : {};
  const patchRecord = isPlainRecord(patch) ? patch : {};
  const merged: PlainRecord = { ...baseRecord };

  Object.entries(patchRecord).forEach(([key, value]) => {
    merged[key] = isPlainRecord(value) && isPlainRecord(baseRecord[key])
      ? deepMerge(baseRecord[key], value)
      : value;
  });

  return merged;
}

function isPlainRecord (value: unknown): value is PlainRecord {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isLintArtifact (value: unknown): value is DesignMdLintArtifact {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const artifact = value as Partial<DesignMdLintArtifact>;

  return !!artifact.tokens && typeof artifact.tokens === 'object';
}

function isDesignMdTheme (value: unknown): value is DesignMdTheme {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const theme = value as Partial<DesignMdTheme>;

  return !!theme.semantic && !!theme.colorPalette && typeof theme.seedColor === 'string';
}
