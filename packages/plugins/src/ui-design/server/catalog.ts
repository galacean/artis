import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDesignSystemLintArtifactFromMarkdown, parseDesignMd } from '@galacean/design-system';
import { canonicalSerialize } from '@galacean/artis-app-protocol';

type CatalogEntry = {
  id: string;
  directory: string;
  revision: number;
}

type CatalogDocument = {
  schemaVersion: 1;
  systems: CatalogEntry[];
}

export type BuiltInDesignSystemManifest = {
  schemaVersion: 1;
  id: string;
  name: string;
  description: string;
  tags: string[];
  supportedDevices: ('desktop' | 'mobile')[];
  revision: number;
  files: ['DESIGN.md'];
  source: string;
  attribution: string;
}

export type DesignSystemContrastCheck = {
  foreground: string;
  background: string;
  ratio: number;
  pass: boolean;
}

export type BuiltInDesignSystem = {
  manifest: BuiltInDesignSystemManifest;
  markdown: string;
  contentHash: string;
  preview: {
    colors: {
      background: string;
      foreground: string;
      primary: string;
      onPrimary: string;
      secondary: string;
      tertiary: string;
      surface: string;
      onSurface: string;
      outline: string;
      outlineVariant: string;
    };
    fonts: {
      headline: string;
      body: string;
      label: string;
      systemFallback: boolean;
    };
    radius: string;
  };
  validation: {
    errors: number;
    warnings: number;
    contrast: DesignSystemContrastCheck[];
  };
}

export class BuiltInDesignSystemCatalogError extends Error {
  constructor (message: string) {
    super(message);
    this.name = 'BuiltInDesignSystemCatalogError';
  }
}

const BUILT_IN_COUNT = 7;
const ID_PATTERN = /^builtin:[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DIRECTORY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const COLOR_ALIASES = {
  ink: 'foreground',
  body: 'onSurfaceVariant',
  muted: 'onSurfaceVariant',
  hairline: 'outlineVariant',
  canvas: 'background',
} as const;
const CONTRAST_PAIRS = [
  ['foreground', 'background'],
  ['onPrimary', 'primary'],
  ['onSecondary', 'secondary'],
  ['onTertiary', 'tertiary'],
  ['onError', 'error'],
  ['onSurface', 'surface'],
  ['onSurfaceVariant', 'surfaceContainer'],
] as const;

function isRecord (value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJSON (raw: string, label: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);

    throw new BuiltInDesignSystemCatalogError(`${label} is not valid JSON: ${detail}`);
  }
}

function validateCatalog (value: unknown): CatalogDocument {
  if (!isRecord(value) || value.schemaVersion !== 1 || !Array.isArray(value.systems) || value.systems.length !== BUILT_IN_COUNT) {
    throw new BuiltInDesignSystemCatalogError(`catalog.json must declare schemaVersion 1 and exactly ${BUILT_IN_COUNT} systems.`);
  }
  const ids = new Set<string>();
  const directories = new Set<string>();
  const systems = value.systems.map((entry, index): CatalogEntry => {
    if (!isRecord(entry) ||
      typeof entry.id !== 'string' || !ID_PATTERN.test(entry.id) ||
      typeof entry.directory !== 'string' || !DIRECTORY_PATTERN.test(entry.directory) ||
      typeof entry.revision !== 'number' || !Number.isSafeInteger(entry.revision) || entry.revision < 1) {
      throw new BuiltInDesignSystemCatalogError(`catalog.json system ${index + 1} has an invalid id, directory, or revision.`);
    }
    if (ids.has(entry.id) || directories.has(entry.directory)) {
      throw new BuiltInDesignSystemCatalogError(`catalog.json contains a duplicate system id or directory.`);
    }
    ids.add(entry.id);
    directories.add(entry.directory);

    return { id: entry.id, directory: entry.directory, revision: entry.revision };
  });

  return { schemaVersion: 1, systems };
}

function validateManifest (value: unknown, entry: CatalogEntry): BuiltInDesignSystemManifest {
  if (!isRecord(value) ||
    value.schemaVersion !== 1 ||
    value.id !== entry.id ||
    typeof value.name !== 'string' || !value.name.trim() ||
    typeof value.description !== 'string' || !value.description.trim() ||
    !Array.isArray(value.tags) || value.tags.length === 0 || value.tags.some(tag => typeof tag !== 'string' || !tag.trim()) ||
    !Array.isArray(value.supportedDevices) ||
    value.supportedDevices.length === 0 ||
    value.supportedDevices.some(device => device !== 'desktop' && device !== 'mobile') ||
    value.revision !== entry.revision ||
    !Array.isArray(value.files) || value.files.length !== 1 || value.files[0] !== 'DESIGN.md' ||
    typeof value.source !== 'string' || !value.source.trim() ||
    typeof value.attribution !== 'string' || !value.attribution.trim()) {
    throw new BuiltInDesignSystemCatalogError(`Manifest for ${entry.id} does not match the current catalog contract.`);
  }

  return {
    schemaVersion: 1,
    id: entry.id,
    name: value.name.trim(),
    description: value.description.trim(),
    tags: value.tags as string[],
    supportedDevices: value.supportedDevices as ('desktop' | 'mobile')[],
    revision: entry.revision,
    files: ['DESIGN.md'],
    source: value.source.trim(),
    attribution: value.attribution.trim(),
  };
}

function normalizeColor (value: string): string {
  return value.toLowerCase();
}

function contrastRatio (foreground: string, background: string): number {
  const luminance = (color: string): number => {
    const channels = [1, 3, 5].map(offset => Number.parseInt(color.slice(offset, offset + 2), 16) / 255);
    const [red, green, blue] = channels.map(channel => channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4);

    return 0.2126 * (red ?? 0) + 0.7152 * (green ?? 0) + 0.0722 * (blue ?? 0);
  };
  const first = luminance(foreground);
  const second = luminance(background);

  return Math.round(((Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)) * 100) / 100;
}

function buildSystem (manifest: BuiltInDesignSystemManifest, markdown: string): BuiltInDesignSystem {
  let lint;

  try {
    lint = createDesignSystemLintArtifactFromMarkdown(markdown);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);

    throw new BuiltInDesignSystemCatalogError(`${manifest.id} DESIGN.md could not be parsed: ${detail}`);
  }
  if (lint.summary.errors > 0) {
    const messages = (lint.findings ?? []).filter(finding => finding.severity.toLowerCase() === 'error').map(finding => finding.message);

    throw new BuiltInDesignSystemCatalogError(`${manifest.id} DESIGN.md has ${lint.summary.errors} lint error(s): ${messages.join('; ')}`);
  }
  const parsed = parseDesignMd(lint);
  const semantic = parsed.theme.semantic;
  const colors = {
    background: normalizeColor(semantic.background),
    foreground: normalizeColor(semantic.foreground),
    primary: normalizeColor(semantic.primary),
    onPrimary: normalizeColor(semantic.onPrimary),
    secondary: normalizeColor(semantic.secondary),
    onSecondary: normalizeColor(semantic.onSecondary),
    tertiary: normalizeColor(semantic.tertiary),
    onTertiary: normalizeColor(semantic.onTertiary),
    error: normalizeColor(semantic.error),
    onError: normalizeColor(semantic.onError),
    surface: normalizeColor(semantic.surface),
    onSurface: normalizeColor(semantic.onSurface),
    surfaceContainer: normalizeColor(semantic.surfaceContainer),
    onSurfaceVariant: normalizeColor(semantic.onSurfaceVariant),
    outline: normalizeColor(semantic.outline),
    outlineVariant: normalizeColor(semantic.outlineVariant),
  };

  for (const [alias, role] of Object.entries(COLOR_ALIASES)) {
    const aliasValue = parsed.tokens.colors[alias];

    if (!aliasValue || normalizeColor(aliasValue) !== colors[role as keyof typeof colors]) {
      throw new BuiltInDesignSystemCatalogError(`${manifest.id} color token ${alias} must map to the ${role} semantic role.`);
    }
  }
  const contrast = CONTRAST_PAIRS.map(([foreground, background]) => {
    const ratio = contrastRatio(colors[foreground], colors[background]);

    return { foreground, background, ratio, pass: ratio >= 4.5 };
  });
  const failedContrast = contrast.filter(check => !check.pass);

  if (failedContrast.length > 0) {
    throw new BuiltInDesignSystemCatalogError(`${manifest.id} fails WCAG AA contrast checks: ${failedContrast.map(check => `${check.foreground}/${check.background}=${check.ratio}`).join(', ')}.`);
  }
  const fonts = {
    headline: semantic.fontHeadline,
    body: semantic.fontBody,
    label: semantic.fontLabel,
  };
  const systemFallback = Object.values(fonts).every(font => /(?:system-ui|sans-serif|serif|monospace)/i.test(font));

  if (!systemFallback) {
    throw new BuiltInDesignSystemCatalogError(`${manifest.id} font stacks must include a system font fallback.`);
  }
  const contentHash = createHash('sha256').update(canonicalSerialize({
    manifest,
    files: { 'DESIGN.md': markdown },
  })).digest('hex');

  return {
    manifest,
    markdown,
    contentHash,
    preview: {
      colors: {
        background: colors.background,
        foreground: colors.foreground,
        primary: colors.primary,
        onPrimary: colors.onPrimary,
        secondary: colors.secondary,
        tertiary: colors.tertiary,
        surface: colors.surface,
        onSurface: colors.onSurface,
        outline: colors.outline,
        outlineVariant: colors.outlineVariant,
      },
      fonts: { ...fonts, systemFallback },
      radius: semantic.radius,
    },
    validation: {
      errors: lint.summary.errors,
      warnings: lint.summary.warnings,
      contrast,
    },
  };
}

export function resolveBuiltInDesignSystemsDirectory (): string {
  const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));
  const bundledDirectory = path.resolve(moduleDirectory, '../design-system-resources');
  const sourceDirectory = path.resolve(moduleDirectory, '../../../../../apps/design-systems');

  return existsSync(path.join(bundledDirectory, 'catalog.json')) ? bundledDirectory : sourceDirectory;
}

export async function loadBuiltInDesignSystems (directory = resolveBuiltInDesignSystemsDirectory()): Promise<BuiltInDesignSystem[]> {
  const catalogPath = path.join(directory, 'catalog.json');
  const catalogStat = await stat(catalogPath).catch(() => undefined);

  if (!catalogStat?.isFile()) {
    throw new BuiltInDesignSystemCatalogError(`Built-in design system catalog is unavailable at ${directory}.`);
  }
  const catalog = validateCatalog(parseJSON(await readFile(catalogPath, 'utf8'), 'catalog.json'));
  const systems: BuiltInDesignSystem[] = [];

  for (const entry of catalog.systems) {
    const systemDirectory = path.join(directory, entry.directory);
    const manifestPath = path.join(systemDirectory, 'manifest.json');
    const markdownPath = path.join(systemDirectory, 'DESIGN.md');
    const [manifestRaw, markdownStat] = await Promise.all([
      readFile(manifestPath, 'utf8').catch(() => {
        throw new BuiltInDesignSystemCatalogError(`Manifest for ${entry.id} is missing.`);
      }),
      stat(markdownPath).catch(() => undefined),
    ]);

    if (!markdownStat?.isFile()) {
      throw new BuiltInDesignSystemCatalogError(`${entry.id} is missing DESIGN.md.`);
    }
    const manifest = validateManifest(parseJSON(manifestRaw, `${entry.id}/manifest.json`), entry);

    systems.push(buildSystem(manifest, await readFile(markdownPath, 'utf8')));
  }
  const actualDirectories = (await readdir(directory, { withFileTypes: true }))
    .filter(item => item.isDirectory())
    .map(item => item.name)
    .sort();
  const expectedDirectories = catalog.systems.map(item => item.directory).sort();

  if (canonicalSerialize(actualDirectories) !== canonicalSerialize(expectedDirectories)) {
    throw new BuiltInDesignSystemCatalogError('Built-in design system directories must match catalog.json exactly.');
  }

  return systems;
}
