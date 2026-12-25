import type { LintArtifact } from './lint-artifact';
import type { WebFontLoadPlan } from './fonts/types';
import type {
  DesignMdComponentToken,
  DesignMdGeneratedColorThemeId,
  DesignMdTypographyExpression,
  DesignMdTypographyFamilyPreference,
  DesignMdTypographyLanguage,
  DesignMdTypographyReading,
  DesignMdTypographyTone,
  DesignMdTokens,
} from './token-types';

export type {
  DesignMdComponentToken,
  DesignMdGeneratedColorThemeId,
  DesignMdTokens,
  DesignMdTypographyToken,
  DesignMdTypographyExpression,
  DesignMdTypographyFamilyPreference,
  DesignMdTypographyLanguage,
  DesignMdTypographyReading,
  DesignMdTypographyTone,
} from './token-types';

/** Extract named colors and their values from the document. */
export type DesignMdColorToken = {
  name: string;
  value: string;
  role?: string;
  source: 'tokens';
}

/** Check individual issues in the design document report. */
export type DesignMdLintFinding = {
  severity: string;
  path?: string;
  message: string;
}

/** Design documents are divided into sections by headings. */
export type DesignMdDocumentSection = {
  heading: string;
  content: string;
}

/** The document contains the original token and the check result, which is provided to the `parseDesignMd` function for parsing. */
export type DesignMdLintArtifact = LintArtifact;

/** Previewing with semantic tokens using CSS variables. Read colors and fonts using roles like primary, surface, and fontBody, without relying on the original names. */
export type DesignMdSemanticTokens = {
  /** Set the background color of the page or canvas. */
  background: string;
  /** Background foreground color. */
  foreground: string;
  /** Brand and main operation colors. */
  primary: string;
  /** Text and icon colors on the main color. */
  onPrimary: string;
  /** Highlight the container background for the main content. */
  primaryContainer: string;
  /** Text and icon colors on the main container. */
  onPrimaryContainer: string;
  /** Highlighting the emphasis color. */
  secondary: string;
  /** Text and icon colors on the auxiliary color. */
  onSecondary: string;
  /** Container for auxiliary content. */
  secondaryContainer: string;
  /** Set the colors of the text and icons on the auxiliary container. */
  onSecondaryContainer: string;
  /** Used to distinguish other content. */
  tertiary: string;
  /** Text and icon colors on the third color. */
  onTertiary: string;
  /** Set the background of the third color container. */
  tertiaryContainer: string;
  /** Text and icon colors on the third color container. */
  onTertiaryContainer: string;
  /** The brand emphasizes its own color system independently of the primary color scheme. */
  accent: string;
  /** The text and icons on the brand's highlight colors. */
  onAccent: string;
  /** Generate a neutral color gradient or low saturation interface. */
  neutral: string;
  /** Success status color. */
  success: string;
  /** Color of the text and icon on the success status. */
  onSuccess: string;
  /** Warning color. */
  warning: string;
  /** Set the text and icon colors on the warning status. */
  onWarning: string;
  /** The color used for errors or destructive operations. */
  error: string;
  /** Text and icon colors on the error state. */
  onError: string;
  /** Base surface color for cards and panels. */
  surface: string;
  /** Used for the background of cards behind the main content. */
  surfaceDim: string;
  /** Highlight the background surface color. */
  surfaceBright: string;
  /** The surface color of the lowest-level container. */
  surfaceContainerLowest: string;
  /** Surface color of a lower-level container. */
  surfaceContainerLow: string;
  /** Default container surface color. */
  surfaceContainer: string;
  /** The surface color of the higher-level container. */
  surfaceContainerHigh: string;
  /** Surface color of the highest-level container. */
  surfaceContainerHighest: string;
  /** Use the surface color for both the stroke and the low-saturation fill. */
  surfaceVariant: string;
  /** Base surface colors for text and icons. */
  onSurface: string;
  /** Make the text and icon colors on the variant surface less intense. */
  onSurfaceVariant: string;
  /** Highlight the border color of the outline. */
  outline: string;
  /** Reduce the color of the border and the separator. */
  outlineVariant: string;
  /** Use high-contrast backgrounds for the inverse control. */
  inverseSurface: string;
  /** Text and icon colors on reversed surfaces. */
  inverseOnSurface: string;
  /** The main color on the reverse side. */
  inversePrimary: string;
  /** The main color container background should remain unchanged in dark and light modes. */
  primaryFixed: string;
  /** Dark background for a fixed main color container. */
  primaryFixedDim: string;
  /** Set the text and icon colors on the main color. */
  onPrimaryFixed: string;
  /** Set the background color to the last used color for both text and icons. */
  onPrimaryFixedVariant: string;
  /** Container background remains unchanged in light/dark mode. */
  secondaryFixed: string;
  /** Darkened fixed auxiliary color container background. */
  secondaryFixedDim: string;
  /** Set the colors of the text and icons on the auxiliary color. */
  onSecondaryFixed: string;
  /** Set the background color of the fixed auxiliary color to match the text and icon colors. */
  onSecondaryFixedVariant: string;
  /** The background of the third color container remains unchanged in light and dark modes. */
  tertiaryFixed: string;
  /** Dark fixed third color background container. */
  tertiaryFixedDim: string;
  /** Set the color of the text and icons on the third color. */
  onTertiaryFixed: string;
  /** Set the color of the third text and icon to the previous one. */
  onTertiaryFixedVariant: string;
  /** Default rounded corners. */
  radius: string;
  /** Round corners. */
  radiusSm: string;
  /** Medium rounded corners. */
  radiusMd: string;
  /** Use a rounded corner for the card. */
  radiusLg: string;
  /** Large rounded corners. */
  radiusXl: string;
  /** Round corners for capsules and circles. */
  radiusFull: string;
  /** Font family for the main title and display text. */
  fontHeadline: string;
  /** The font family. */
  fontBody: string;
  /** Font family for labels, buttons, and compact interfaces. */
  fontLabel: string;
}

/** Color tokens with hue information from the palette. */
export type DesignMdPaletteToken = {
  label: string;
  value: string;
  foreground: string;
  tones: ToneStep[];
}

/** Determine the theme mode for light or dark appearance. */
export type DesignMdThemeMode = 'light' | 'dark';

/** Determine the confidence of the theme seed color inference from the document. */
export type DesignMdSeedColorConfidence = 'high' | 'medium' | 'low';

/** This identifier is used to save and switch color schemes. */
export type DesignMdColorThemeId = DesignMdGeneratedColorThemeId | 'custom';

/** Identify the source of the current color. */
export type DesignMdColorThemeSource = 'tokens' | 'generated' | 'fallback' | 'manual';

/** Generate a theme color set from a seed color or an existing palette. */
export type DesignMdColorTheme = {
  id: DesignMdColorThemeId;
  name: string;
  source: DesignMdColorThemeSource;
}

/** Display and apply candidate palettes in the color selector. */
export type DesignMdColorThemeOption = {
  id: DesignMdGeneratedColorThemeId;
  name: string;
}

/** Set the font settings for a specific font role in the theme. */
export type DesignMdThemeFont = {
  headline: string;
  body: string;
  label: string;
}

/** The font plays a role in titles, body text, and other scenarios. */
export type DesignMdFontRole = keyof DesignMdThemeFont;

/** The identifier used for the rounded corner preset. */
export type DesignMdCornerRadiusThemeId = 'sharp' | 'subtle' | 'rounded' | 'soft';

/** Available rounded corner presets with their display information. */
export type DesignMdCornerRadiusThemeOption = {
  id: DesignMdCornerRadiusThemeId;
  name: string;
  cornerRadius: DesignMdThemeCornerRadius;
}

/** The font parsing should be constrained by the language and reading scenario. */
export type DesignMdTypographyConstraints = {
  tone: DesignMdTypographyTone;
  expression: DesignMdTypographyExpression;
  reading: DesignMdTypographyReading;
  language?: DesignMdTypographyLanguage;
  familyPreference?: DesignMdTypographyFamilyPreference;
}

/** Parse the layout settings based on language and role. */
export type DesignMdResolvedTypography = {
  constraints: DesignMdTypographyConstraints & { language: DesignMdTypographyLanguage };
  selections: Record<DesignMdFontRole, string>;
  font: DesignMdThemeFont;
  fontLoadPlan: WebFontLoadPlan;
}

/** Used to match the language, reading scenario, and style preferences of the font. */
export type DesignMdTypographyProfile = DesignMdTypographyConstraints & {
  language: DesignMdTypographyLanguage;
  customized: boolean;
}

/** This identifier is used to save and switch layout schemes. */
export type DesignMdTypographyThemeId =
  | 'neutral'
  | 'professional'
  | 'humanist'
  | 'editorial'
  | 'expressive'
  | 'playful'
  | 'futuristic'
  | 'handwritten';

/** The theme includes the combinations of font roles. */
export type DesignMdTypographyTheme = DesignMdTypographyThemeId | 'custom';

/** The preset available for application in the layout selector. */
export type DesignMdTypographyThemeOption = {
  id: DesignMdTypographyThemeId;
  name: string;
  profile: DesignMdTypographyConstraints;
}

/** Default radius for all sizes. */
export type DesignMdThemeCornerRadius = {
  value: string;
  sm: string;
  md: string;
  lg: string;
  xl: string;
  full: string;
}

/** Adjustable default corner radius or size increments. */
export type DesignMdEditableCornerRadiusKey = Exclude<keyof DesignMdThemeCornerRadius, 'full'>;

/** Organize themes by color roles. */
export type DesignMdColorPalette = {
  primary: DesignMdPaletteToken;
  secondary: DesignMdPaletteToken;
  tertiary: DesignMdPaletteToken;
  neutral: DesignMdPaletteToken;
}

/** Select a key from a palette containing a set of tones. */
export type DesignMdColorPaletteKey = keyof DesignMdColorPalette;

/** Common color, font, rounded corners, and semantic tokens used for editing and exporting. */
export type DesignMdTheme = {
  mode: DesignMdThemeMode;
  seedColor: string;
  seedColorSource: string;
  seedColorConfidence: DesignMdSeedColorConfidence;
  colorTheme: DesignMdColorTheme;
  colorPalette: DesignMdColorPalette;
  typographyProfile: DesignMdTypographyProfile;
  typographyTheme: DesignMdTypographyTheme;
  font: DesignMdThemeFont;
  cornerRadius: DesignMdThemeCornerRadius;
  semantic: DesignMdSemanticTokens;
}

/** Parse the design document to retain original tokens and check results, while providing semantic tokens and sections needed for preview. */
export type ParsedDesignMd = {
  /** Prioritize `tokens.name`, then use the first level heading, and fall back to the default title. */
  title: string;
  /** Extract the summary from the first non-empty paragraph of the body text. */
  subtitle: string;
  /** Create a Markdown document by concatenating sections. */
  markdownBody: string;
  /** The reference to the component has not been expanded yet. */
  tokens: DesignMdTokens;
  /** Generate a list of display items from color tokens, ignoring invalid hexadecimal color values. */
  colors: DesignMdColorToken[];
  /** Editable theme with semantic tokens, palette, and CSS variables. */
  theme: DesignMdTheme;
  /** Parsed simple color, rounded corners, and spacing references for component tokens. */
  components: Record<string, DesignMdComponentToken>;
  /** Generate the original check product that produced the current result. */
  lint: DesignMdLintArtifact;
  /** Collection of sections for lint.sections. */
  sections: string[];
  /** document sections corresponding to the lint.documentSections. */
  documentSections: DesignMdDocumentSection[];
}

/** The hue value in the color bar corresponds to the color. */
export type ToneStep = {
  tone: number;
  value: string;
}
