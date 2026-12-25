import type {
  DesignMdCornerRadiusThemeId,
  DesignMdGeneratedColorThemeId,
  DesignMdLintArtifact,
  DesignMdTypographyConstraints,
  DesignMdTypographyLanguage,
} from '../types';

/** Use content presets when generating the body. */
export type DesignMdGenerationBodyPreset = 'none' | 'auto' | 'compact' | 'full'
/** The acceptable formats for the main text of the same design theme. */
export type DesignMdBodyVariant =
  | 'balanced'
  | 'brand-led'
  | 'implementation-led'
  | 'audit-led'
  | 'exploration-led'
/** Control the level of variation among similar generated results. */
export type DesignMdVariationLevel = 'low' | 'medium' | 'high'
/** Reusable design token combinations. */
export type DesignMdGenerationTokenPreset = 'none' | 'semantic' | 'material3'
/** The source of input for the design document generation is identified. */
export type DesignMdGenerationSource = 'agent' | 'user'
/** Generate the language used for design documentation. */
export type DesignMdGenerationLanguage = 'en'
/** The target device for the design document. */
export type DesignMdGenerationDevice = 'mobile' | 'desktop'
/** Design the appropriate product interface type. */
export type DesignMdGenerationProductSurface =
  | 'dashboard'
  | 'marketing'
  | 'ecommerce'
  | 'documentation'
  | 'content'
  | 'webapp'
  | 'mobile-app'
/** Control the density of the generated layout. */
export type DesignMdGenerationDensity = 'compact' | 'comfortable' | 'spacious'
/** Visual tone guiding design generation. */
export type DesignMdGenerationVisualTone =
  | 'professional'
  | 'playful'
  | 'premium'
  | 'editorial'
  | 'technical'
  | 'warm'
  | 'bold'
/** Control the degree to which the generated scheme deviates from the reference style. */
export type DesignMdGenerationExplorationIntensity = 'none' | 'low' | 'medium' | 'high'
export type DesignMdInteractionRhythm = 'calm' | 'focused' | 'energetic' | 'urgent' | 'immersive' | 'ceremonial'
export type DesignMdNarrativeStyle = 'standard' | 'directive' | 'editorial' | 'technical' | 'concise'
export type DesignMdCompositionPattern =
  | 'task-flow'
  | 'dashboard-grid'
  | 'card-grid'
  | 'split-view'
  | 'editorial-scroll'
  | 'canvas'
  | 'feed'
export type DesignMdThemeColorStrategy = 'strict' | 'tonal' | 'accented'
/** Define the overall aesthetic style for the design document. */
export type DesignMdAestheticArchetype =
  | 'institutional'
  | 'artisan'
  | 'neon-gaming'
  | 'wellness'
  | 'brutalist'
  | 'high-contrast'
  | 'soft-minimal'
  | 'luxury'
  | 'material'
  | 'retro'
  | 'cyberpunk'
  | 'data-dense'
  | 'technical'
  | 'editorial'
  | 'culinary'
  | 'finance'
  | 'travel'
  | 'cloud-saas'
  | 'naturalist'
  | 'cinematic'
  | 'tactile'
  | 'glassmorphism'
  | 'ambient'
  | 'trustworthy'
  | 'warm'
  | 'industrial'
  | 'botanical'
  | 'playful-illustrative'
  | 'monochrome'
  | 'aurora'

/** Select typical use scenarios for the design presets. */
export type DesignMdSceneArchetype =
  | 'operations-command-center'
  | 'ai-workbench'
  | 'commerce-marketplace'
  | 'product-detail-commerce'
  | 'checkout-funnel'
  | 'developer-docs'
  | 'finance-ledger'
  | 'travel-planning'
  | 'wellness-coaching'
  | 'recipe-cooking'
  | 'editorial-publishing'
  | 'creative-portfolio'
  | 'gaming-arena'
  | 'learning-platform'
  | 'healthcare-care'
  | 'collaboration-workspace'
  | 'logistics-tracking'
  | 'crm-sales'
  | 'security-review'
  | 'event-ticketing'
  | 'real-estate-browsing'
  | 'media-streaming'
  | 'creator-studio'
  | 'iot-control'
  | 'project-management'
  | 'customer-support'
  | 'presentation-deck'
  | 'finance-reporting'
  | 'investment-research'
  | 'clinical-case-report'
  | 'hr-onboarding'
  | 'product-planning'
  | 'meeting-notes'
  | 'engineering-runbook'
  | 'email-campaign'
  | 'pricing-conversion'
  | 'social-community'
  | 'social-media-analytics'
  | 'education-course'
  | 'wireframe-exploration'
  | 'design-critique'
  | 'research-briefing'
  | 'market-trading'

/** Generate token settings for single-character styles in the token. */
export type DesignMdGenerationTypographyEntry = {
  fontFamily?: string;
  fontSize: string;
  fontWeight: number;
  lineHeight?: number | string;
  letterSpacing?: string;
}

/** Check the foreground and background color combinations for readability. */
export type DesignMdContrastAuditPair = {
  componentName: string;
  backgroundToken?: string;
  textToken?: string;
  backgroundColor: string;
  textColor: string;
  typographyToken?: string;
  ratio: number;
  minimumRatio: number;
  pass: boolean;
  wcagLevel: 'AA';
  textScale: 'normal' | 'large';
}

/** SUMMARY OF COMPARISON CHECKS FOR MULTIPLE COLOR COMBINATIONS */
export type DesignMdContrastAuditSummary = {
  checked: number;
  passed: number;
  failed: number;
  worstRatio?: number;
}

/** Generate the contrast audit results for the entire token set, including all inspected color pairs, warnings, and summaries. */
export type DesignMdContrastAuditResult = {
  pairs: DesignMdContrastAuditPair[];
  warnings: string[];
  summary: DesignMdContrastAuditSummary;
}

/** Policy for insufficient contrast: audit only, warn, throw, or automatically repair. */
export type DesignMdContrastPolicy = 'audit' | 'warn' | 'error' | 'repair'

/** Fix a discrepancy in the contrast adjustment. */
export type DesignMdContrastRepairChange = {
  componentName: string;
  property: 'textColor';
  from: string;
  to: string;
  reason: string;
  beforeRatio: number;
  afterRatio: number;
  minimumRatio: number;
}

/** Record of design data and color changes after the repair. */
export type DesignMdContrastRepairResult = {
  applied: boolean;
  mode: 'safe';
  designTokens: DesignMdGenerationTokens;
  auditBefore: DesignMdContrastAuditResult;
  auditAfter: DesignMdContrastAuditResult;
  changes: DesignMdContrastRepairChange[];
  unresolved: DesignMdContrastAuditPair[];
  warnings: string[];
}

/** Generate file header and body using design tokens. */
export type DesignMdGenerationTokens = {
  name: string;
  description?: string;
  version?: string;
  colorTheme?: DesignMdGeneratedColorThemeId;
  typographyProfile?: DesignMdTypographyConstraints;
  colors: Record<string, string>;
  defaultFontFamily?: string;
  typography: Record<string, DesignMdGenerationTypographyEntry>;
  rounded?: Record<string, string>;
  spacing?: Record<string, string | number>;
  components?: Record<string, Record<string, string>>;
}

/** Define the colors and their roles in the design definition. */
export type DesignSystemDefinitionColors = {
  strategy: DesignMdGeneratedColorThemeId;
  primary: string;
  secondary?: string;
  tertiary?: string;
  accent?: string;
  background?: string;
  surface?: string;
  onBackground?: string;
  onSurface?: string;
  outline?: string;
  success?: string;
  warning?: string;
  error?: string;
}

/** Define the font and text hierarchy in the design definition. */
export type DesignSystemDefinitionTypography = Omit<DesignMdTypographyConstraints, 'language'>

/** It can serve as a structured design definition for input to a design document. */
export type DesignSystemDefinition = {
  name: string;
  description: string;
  colors: DesignSystemDefinitionColors;
  typography: DesignSystemDefinitionTypography;
  cornerRadius: DesignMdCornerRadiusThemeId;
  density: DesignMdGenerationDensity;
  productSurface: DesignMdGenerationProductSurface;
  visualDirection: {
    tone: DesignMdGenerationVisualTone;
    material: string;
    imagery: string;
    keywords: string[];
    avoid: string[];
  };
  coreModules: string[];
}

/** Define the product and context it applies to. */
export type DesignSystemDefinitionContext = {
  language: DesignMdTypographyLanguage;
  device: DesignMdGenerationDevice;
}

/** Additional options for generating documentation from structural design definitions. */
export type DesignSystemDefinitionGenerationOptions = {
  definition: DesignSystemDefinition;
  context: DesignSystemDefinitionContext;
}

/** Choose tokens and organization texts based on product and scenario information. */
export type DesignMdGenerationContext = {
  language?: DesignMdGenerationLanguage;
  device?: DesignMdGenerationDevice;
  productSurface?: DesignMdGenerationProductSurface;
  density?: DesignMdGenerationDensity;
  visualTone?: DesignMdGenerationVisualTone;
  explorationIntensity?: DesignMdGenerationExplorationIntensity;
  presetCategories?: string[];
  intent?: string;
  audience?: string;
  businessGoal?: string;
  visualMood?: string;
  styleInference?: string;
  sceneDescription?: string;
  atmosphere?: string;
  emotionalTone?: string;
  scenario?: string;
  narrativePremise?: string;
  experiencePromise?: string;
  signatureMoment?: string;
  designTension?: string;
  contentStrategy?: string;
  emotionalArc?: string[];
  narrativeStyle?: DesignMdNarrativeStyle;
  interactionRhythm?: DesignMdInteractionRhythm;
  compositionPattern?: DesignMdCompositionPattern;
  materialLanguage?: string;
  imageryStyle?: string;
  themeColorStrategy?: DesignMdThemeColorStrategy;
  styleKeywords?: string[];
  brandMetaphors?: string[];
  userJourney?: string[];
  avoidStyleDirections?: string[];
  coreModules?: string[];
  fixedAssets?: string[];
  constraints?: string[];
  assumptions?: string[];
}

/** The matching result between the scenario and the candidate generation preset. */
export type DesignMdPresetMatch = {
  productSurface: DesignMdGenerationProductSurface;
  categories: string[];
  componentPresets: string[];
  density: DesignMdGenerationDensity;
  visualTone: DesignMdGenerationVisualTone;
  explorationIntensity: DesignMdGenerationExplorationIntensity;
  surfaceScores: Record<DesignMdGenerationProductSurface, number>;
  matchReasons: string[];
  aestheticArchetypes: DesignMdAestheticArchetype[];
  sceneArchetypes: DesignMdSceneArchetype[];
}

/** Generate DESIGN.md with the provided scenarios, design preferences, and optional presets. */
export type DesignMdGenerationOptions = {
  designTokens: DesignMdGenerationTokens;
  source?: DesignMdGenerationSource;
  context?: DesignMdGenerationContext;
  bodyPreset?: DesignMdGenerationBodyPreset;
  bodyVariant?: DesignMdBodyVariant;
  variationLevel?: DesignMdVariationLevel;
  tokenPreset?: DesignMdGenerationTokenPreset;
  /** Contrast check strategy. By default, attempts to fix the issue when the source is an agent, and reports a warning for other sources. */
  contrastPolicy?: DesignMdContrastPolicy;
  seed?: string;
}

/** Control options for generating chapters and body content. */
export type DesignMdGenerationBodyOptions = {
  designTokens: DesignMdGenerationTokens;
  context?: DesignMdGenerationContext;
  bodyPreset?: DesignMdGenerationBodyPreset;
  bodyVariant?: DesignMdBodyVariant;
  variationLevel?: DesignMdVariationLevel;
  contrastAudit?: DesignMdContrastAuditResult;
  contrastRepair?: DesignMdContrastRepairResult;
  seed?: string;
}

/** Generate options for adding a foundation design token. */
export type DesignMdGenerationEnrichmentOptions = {
  tokenPreset?: DesignMdGenerationTokenPreset;
}

/** Design the validation conclusion and the list of questions. */
export type DesignMdGenerationValidationResult = {
  designTokens: DesignMdGenerationTokens;
  warnings: string[];
}

/** Generate a design document along with the tokens and presets used. */
export type DesignMdGenerationResult = {
  designMd: string;
  frontmatter: string;
  body: string;
  designTokens: DesignMdGenerationTokens;
  warnings: string[];
  contrastAudit: DesignMdContrastAuditResult;
  contrastRepair: DesignMdContrastRepairResult;
  presetMatch: DesignMdPresetMatch;
}

/** Generate documentation and reports based on the design definition. */
export type DesignSystemDefinitionGenerationResult = DesignMdGenerationResult & {
  definition: DesignSystemDefinition;
  context: DesignSystemDefinitionContext;
  generationContext: DesignMdGenerationContext;
}

/** Extract a set of color features from reference materials. */
export type DesignSystemReferenceColorObservation = {
  hex: string;
  role: string;
  evidence: string;
}

/** Reference image information for design reference. */
export type DesignSystemReferencePicture = {
  pictureId: string;
  sectionId: string;
  role: string;
  description: string;
  aspectRatio?: number;
  treatment?: string;
}

/** Partition the content sections according to the themes as described in the reference analysis. */
export type DesignSystemReferenceSection = {
  sectionId: string;
  label: string;
  order: number;
}

/** Generate a reference for the materials and explanations available during the generation process. */
export type DesignSystemReferenceMaterial = {
  kind: 'brand-logo' | 'content-image' | 'icon' | 'decoration';
  description: string;
  fit: 'contain' | 'cover' | 'natural';
}

/** Record the sources of design references. */
export type DesignSystemReferenceSource = {
  referenceId: string;
  summary: string;
  sections?: DesignSystemReferenceSection[];
  pictures?: DesignSystemReferencePicture[];
  material?: DesignSystemReferenceMaterial;
}

/** Analyze the design features of the reference material. */
export type DesignSystemReferenceAnalysis = {
  analysisId: string;
  referenceIds: string[];
  summary: string;
  colors?: DesignSystemReferenceColorObservation[];
  fontFamily?: string;
  shapeScale?: 'sharp' | 'soft' | 'rounded';
  spacingDensity?: 'compact' | 'comfortable' | 'spacious';
  visualTone?: 'professional' | 'playful' | 'premium' | 'editorial' | 'technical' | 'warm' | 'bold';
  materialLanguage?: string;
  imageryStyle?: string;
  sources: DesignSystemReferenceSource[];
  uncertainties?: string[];
}

export type DesignSystemImageStyleContext = {
  colors?: Record<string, string>;
  fontFamily?: string;
  rounded?: Record<string, string>;
  density?: string;
  visualTone?: string;
  materialLanguage?: string;
  imageryStyle?: string;
  styleKeywords?: string[];
  avoidStyleDirections?: string[];
}

/** Create a versioning report that records both the generation results and design references. */
export type DesignSystemReport = {
  artifactVersion: 1;
  designMd: string;
  imageStyleContext?: DesignSystemImageStyleContext;
  lint: DesignMdLintArtifact;
}
