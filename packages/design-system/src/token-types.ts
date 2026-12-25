/** The color scheme identifier generated from the seed color. */
export type DesignMdGeneratedColorThemeId =
  | 'fidelity'
  | 'tonalSpot'
  | 'vibrant'
  | 'expressive'
  | 'content';

/** Desired visual tone when choosing font combinations. */
export type DesignMdTypographyTone = 'neutral' | 'professional' | 'warm' | 'playful' | 'bold' | 'vintage' | 'futuristic';
/** Typography preference ranging from restrained to expressive. */
export type DesignMdTypographyExpression = 'restrained' | 'balanced' | 'distinctive';
/** Distinguish the purpose of interface text, long-form reading, and display titles. */
export type DesignMdTypographyReading = 'interface' | 'long-form' | 'display';
/** Choose the language identifier for Chinese or Latin text layout rules. */
export type DesignMdTypographyLanguage = 'zh-CN' | 'latin';
/** Choose the font family based on preference when selecting a font. */
export type DesignMdTypographyFamilyPreference = 'auto' | 'sans' | 'serif' | 'display' | 'mono' | 'handwriting';

export type DesignMdTypographyProfileToken = {
  tone: DesignMdTypographyTone;
  expression: DesignMdTypographyExpression;
  reading: DesignMdTypographyReading;
  language: DesignMdTypographyLanguage;
  familyPreference?: DesignMdTypographyFamilyPreference;
  customized?: boolean;
}

/** Tokens for typography properties such as font families, sizes, etc., are described in the documentation. */
export type DesignMdTypographyToken = {
  fontFamily?: string;
  fontSize?: string;
  fontWeight?: string;
  lineHeight?: string;
  letterSpacing?: string;
  [key: string]: string | undefined;
}

/** Design tokens for appearance properties such as color, layout, and other visual attributes for components. */
export type DesignMdComponentToken = Record<string, string>;

/** Read the color, font, spacing, and other original design tokens from DESIGN.md. */
export type DesignMdTokens = {
  name?: string;
  colors: Record<string, string>;
  typography: Record<string, DesignMdTypographyToken>;
  rounded: Record<string, string>;
  spacing: Record<string, string>;
  components: Record<string, DesignMdComponentToken>;
}
