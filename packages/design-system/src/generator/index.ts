import type {
  DesignMdGenerationOptions,
  DesignMdGenerationResult,
  DesignSystemDefinition,
  DesignSystemDefinitionGenerationOptions,
  DesignSystemDefinitionGenerationResult,
} from './types';
import { DESIGN_MD_CORNER_RADIUS_THEME_OPTIONS } from '../theme';
import { generateDesignMdBody } from './body';
import { auditDesignMdContrast } from './contrast';
import {
  createNoopContrastRepairResult,
  repairDesignMdContrast,
} from './contrast-repair';
import { enrichDesignMdGenerationTokens } from './enrichment';
import { matchDesignMdPresets } from './matcher';
import {
  generateDesignMdFrontmatter,
  validateDesignMdGenerationTokens,
} from './tokens';

export type {
  DesignMdAestheticArchetype,
  DesignMdBodyVariant,
  DesignMdContrastAuditPair,
  DesignMdContrastPolicy,
  DesignMdContrastAuditResult,
  DesignMdContrastAuditSummary,
  DesignMdContrastRepairChange,
  DesignMdContrastRepairResult,
  DesignMdGenerationBodyOptions,
  DesignMdGenerationBodyPreset,
  DesignMdGenerationContext,
  DesignMdGenerationDensity,
  DesignMdGenerationDevice,
  DesignMdGenerationEnrichmentOptions,
  DesignMdGenerationExplorationIntensity,
  DesignMdGenerationLanguage,
  DesignMdGenerationOptions,
  DesignMdGenerationSource,
  DesignMdGenerationProductSurface,
  DesignMdGenerationResult,
  DesignMdSceneArchetype,
  DesignMdGenerationTokens,
  DesignMdGenerationTokenPreset,
  DesignMdGenerationTypographyEntry,
  DesignMdGenerationValidationResult,
  DesignMdGenerationVisualTone,
  DesignMdVariationLevel,
  DesignMdPresetMatch,
  DesignSystemDefinition,
  DesignSystemDefinitionColors,
  DesignSystemDefinitionContext,
  DesignSystemDefinitionGenerationOptions,
  DesignSystemDefinitionGenerationResult,
  DesignSystemDefinitionTypography,
  DesignSystemReferenceAnalysis,
  DesignSystemReferenceColorObservation,
  DesignSystemReferenceMaterial,
  DesignSystemReferencePicture,
  DesignSystemReferenceSection,
  DesignSystemReferenceSource,
  DesignSystemReport,
} from './types';
export { generateDesignMdBody } from './body';
export { auditDesignMdContrast } from './contrast';
export {
  createNoopContrastRepairResult,
  repairDesignMdContrast,
} from './contrast-repair';
export {
  BODY_FRAGMENT_DATASET,
  createBodyFragmentIndex,
  renderSelectedBodyFragments,
  selectBodyFragments,
} from './body-fragments';
export type {
  DesignMdBodyFragment,
  DesignMdBodyFragmentIndex,
  DesignMdBodyFragmentRenderContext,
  DesignMdBodyFragmentSection,
  DesignMdBodyFragmentSelectionOptions,
} from './body-fragments';
export { enrichDesignMdGenerationTokens } from './enrichment';
export { matchDesignMdPresets } from './matcher';
export {
  generateDesignMdFrontmatter,
  validateDesignMdGenerationTokens,
} from './tokens';

const DEFINITION_COLOR_TOKEN_NAMES = {
  secondary: 'secondary',
  tertiary: 'tertiary',
  accent: 'accent',
  background: 'background',
  surface: 'surface',
  onBackground: 'on-background',
  onSurface: 'on-surface',
  outline: 'outline',
  success: 'success',
  warning: 'warning',
  error: 'error',
} as const;

const SPACING_BY_DENSITY = {
  compact: { xs: '2px', sm: '6px', md: '12px', lg: '18px', xl: '24px' },
  comfortable: { xs: '4px', sm: '8px', md: '16px', lg: '24px', xl: '32px' },
  spacious: { xs: '6px', sm: '12px', md: '20px', lg: '32px', xl: '48px' },
} as const;

const typographyForDefinition = (definition: DesignSystemDefinition) => {
  const display = definition.typography.reading === 'display';
  const longForm = definition.typography.reading === 'long-form';

  return {
    heading: {
      fontSize: display ? '40px' : longForm ? '36px' : '32px',
      fontWeight: display ? 700 : 600,
      lineHeight: display ? 1.1 : 1.2,
      letterSpacing: '0px',
    },
    body: {
      fontSize: longForm ? '17px' : '16px',
      fontWeight: 400,
      lineHeight: longForm ? 1.7 : 1.5,
      letterSpacing: '0px',
    },
    label: {
      fontSize: '14px',
      fontWeight: 600,
      lineHeight: 1.2,
      letterSpacing: '0px',
    },
  };
};

const tokensFromDefinition = (
  definition: DesignSystemDefinition,
  context: DesignSystemDefinitionGenerationOptions['context'],
) => {
  const colorEntries: [string, string][] = [
    ['primary', definition.colors.primary],
    ...Object.entries(DEFINITION_COLOR_TOKEN_NAMES).flatMap(([field, tokenName]): [string, string][] => {
      const value = definition.colors[field as keyof typeof definition.colors];

      return typeof value === 'string' ? [[tokenName, value]] : [];
    }),
  ];
  const colors = Object.fromEntries(colorEntries);
  const cornerRadius = DESIGN_MD_CORNER_RADIUS_THEME_OPTIONS.find(
    option => option.id === definition.cornerRadius,
  )?.cornerRadius;

  if (!cornerRadius) {
    throw new Error(`Unknown design-system corner radius preset: ${definition.cornerRadius}`);
  }
  const { value: _value, full: _full, ...rounded } = cornerRadius;

  return {
    name: definition.name,
    description: definition.description,
    colorTheme: definition.colors.strategy,
    typographyProfile: {
      ...definition.typography,
      language: context.language,
    },
    colors,
    typography: typographyForDefinition(definition),
    rounded,
    spacing: { ...SPACING_BY_DENSITY[definition.density] },
  };
};

/** Generate DESIGN.md and report based on the structured design definition. */
export function generateDesignMdFromDefinition (
  options: DesignSystemDefinitionGenerationOptions,
): DesignSystemDefinitionGenerationResult {
  const { definition, context } = options;
  const generationContext = {
    device: context.device,
    productSurface: definition.productSurface,
    density: definition.density,
    visualTone: definition.visualDirection.tone,
    intent: definition.description,
    materialLanguage: definition.visualDirection.material,
    imageryStyle: definition.visualDirection.imagery,
    styleKeywords: definition.visualDirection.keywords,
    avoidStyleDirections: definition.visualDirection.avoid,
    coreModules: definition.coreModules,
  };

  return {
    ...generateDesignMd({
      designTokens: tokensFromDefinition(definition, context),
      source: 'agent',
      context: generationContext,
      bodyPreset: 'auto',
      bodyVariant: 'balanced',
      variationLevel: 'medium',
      tokenPreset: 'material3',
      contrastPolicy: 'repair',
      seed: JSON.stringify({ definition, context }),
    }),
    definition,
    context,
    generationContext,
  };
}

/**
 * Generate DESIGN.md based on design tokens, use cases, and presets.
 * @returns Complete documentation, standalone file headers, and contrast reports/warnings.
 * @throws An exception is thrown when the token format is invalid, the reference cannot be resolved, or the error policy is adopted and there are unverified color combinations.
 */
export function generateDesignMd (options: DesignMdGenerationOptions): DesignMdGenerationResult {
  const validation = options.tokenPreset
    ? enrichDesignMdGenerationTokens(options.designTokens, { tokenPreset: options.tokenPreset })
    : validateDesignMdGenerationTokens(options.designTokens);
  const source = options.source ?? 'agent';
  const contrastPolicy = options.contrastPolicy ?? (source === 'agent' ? 'repair' : 'warn');
  const repair = contrastPolicy === 'repair'
    ? repairDesignMdContrast(validation.designTokens)
    : undefined;
  const generationDesignTokens = repair?.designTokens ?? validation.designTokens;
  const bodyPreset = options.bodyPreset ?? 'auto';
  const presetMatch = matchDesignMdPresets(options.context);
  const contrastAudit = repair?.auditAfter ?? auditDesignMdContrast(generationDesignTokens);
  const contrastRepair = repair ?? createNoopContrastRepairResult(generationDesignTokens, contrastAudit);

  if (contrastPolicy === 'error' && contrastAudit.summary.failed > 0) {
    throw new Error(`WCAG contrast audit failed:\n${contrastAudit.warnings.map(warning => `  - ${warning}`).join('\n')}`);
  }
  const frontmatter = generateDesignMdFrontmatter(generationDesignTokens);
  const body = bodyPreset === 'none'
    ? ''
    : generateDesignMdBody({
      designTokens: generationDesignTokens,
      context: options.context,
      bodyPreset,
      bodyVariant: options.bodyVariant,
      variationLevel: options.variationLevel,
      contrastAudit,
      contrastRepair,
      seed: options.seed,
    });
  const warnings = [
    ...validation.warnings,
    ...contrastAudit.warnings,
    ...contrastRepair.warnings,
  ];

  return {
    designMd: body ? `${frontmatter}\n\n${body}` : `${frontmatter}\n`,
    frontmatter,
    body,
    designTokens: generationDesignTokens,
    warnings,
    contrastAudit,
    contrastRepair,
    presetMatch,
  };
}
