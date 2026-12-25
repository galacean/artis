import type { CSSProperties } from 'react';
import type {
  DesignMdColorPaletteKey,
  DesignMdGeneratedColorThemeId,
  DesignMdCornerRadiusThemeId,
  DesignMdThemeCornerRadius,
  DesignMdFontRole,
  DesignMdPaletteToken,
  DesignMdTheme,
  ParsedDesignMd,
} from '@galacean/design-system';
import type { FontFamily, WebFontLoadPlan } from '@galacean/design-system/fonts';

/** Preview and use theme data from the palette. */
export type DesignSystemPreviewTheme = DesignMdTheme

/** Set the language of the built-in interface text. */
export type DesignSystemUiLanguage = 'en' | 'zh'

type DesignSystemPreviewBaseProps = {
  language?: DesignSystemUiLanguage;
  theme?: DesignSystemPreviewTheme;
  /** Convert the theme's font loading plan to a stylesheet URL for components to load as needed during preview. */
  resolveFontStylesheetUrls?: (plan: WebFontLoadPlan) => readonly string[];
  className?: string;
  style?: CSSProperties;
}

/** Use `designMd` to provide the original text, or reuse the parsed result from `parsed`. You can only choose one of the two inputs. */
export type DesignSystemPreviewProps = DesignSystemPreviewBaseProps & (
  | { designMd: string; parsed?: never }
  | { designMd?: never; parsed: ParsedDesignMd }
)

/** Panel properties for controlling current theme, candidate solution, and theme changes. */
export type DesignSystemThemePaletteProps = {
  language?: DesignSystemUiLanguage;
  theme: DesignSystemPreviewTheme;
  /** The event is triggered when a user requests to reset the theme, and the host restores the original theme. */
  onReset: () => void;
  onThemeChange: (theme: DesignSystemPreviewTheme) => void;
  resolveFontStylesheetUrls?: (plan: WebFontLoadPlan) => readonly string[];
  onSave?: (theme: DesignSystemPreviewTheme) => void;
  onSaveAndApply?: (theme: DesignSystemPreviewTheme) => void;
  className?: string;
}

/** Previewing tokens for displaying styled text. */
export type DesignSystemTypographyToken = {
  fontFamily?: string;
  fontSize?: string;
  fontWeight?: string;
  lineHeight?: string;
  letterSpacing?: string;
}

/** Define the role and display information for the palette organization line. */
export type DesignSystemPaletteRowMeta = {
  label: string;
  detail: string;
}

/** Identify and specify the identifier and color value of a color role in the palette. */
export type DesignSystemPaletteEntry = [
  DesignMdColorPaletteKey,
  DesignMdPaletteToken,
]

/** Generate candidate color palettes and display information based on the theme. */
export type DesignSystemGeneratedColorThemeOption = {
  id: DesignMdGeneratedColorThemeId;
  name: string;
  colors: string[];
}

export type DesignSystemFontRoleOption = {
  role: DesignMdFontRole;
  family: FontFamily;
}

export type DesignSystemCornerRadiusThemeOption = {
  id: DesignMdCornerRadiusThemeId;
  name: string;
  radius: string;
  cornerRadius: DesignMdThemeCornerRadius;
}

declare global {
  interface Window {
    /**
     * @description brush methods
     */
    __HM_HTML_STREAM_BRUSH__?: {
      captureHandoff?: () => { x: number; y: number } | null;
      commitChunk?: () => void;
      complete?: () => void;
      dispose?: () => void;
      enqueue?: (element: Element) => void;
      finalize?: () => void;
    };
  }
}
