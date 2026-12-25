import type { DesignMdSemanticTokens } from './types';

export type SemanticColorTokenKey = Exclude<
  keyof DesignMdSemanticTokens,
  | 'fontBody'
  | 'fontHeadline'
  | 'fontLabel'
  | 'radius'
  | 'radiusFull'
  | 'radiusLg'
  | 'radiusMd'
  | 'radiusSm'
  | 'radiusXl'
>

export type SemanticColorTokenEntry = readonly [SemanticColorTokenKey, string]

export const SEMANTIC_COLOR_TOKEN_MAP: readonly SemanticColorTokenEntry[] = [
  ['primary', 'primary'],
  ['onPrimary', 'on-primary'],
  ['primaryContainer', 'primary-container'],
  ['onPrimaryContainer', 'on-primary-container'],
  ['secondary', 'secondary'],
  ['onSecondary', 'on-secondary'],
  ['secondaryContainer', 'secondary-container'],
  ['onSecondaryContainer', 'on-secondary-container'],
  ['tertiary', 'tertiary'],
  ['onTertiary', 'on-tertiary'],
  ['tertiaryContainer', 'tertiary-container'],
  ['onTertiaryContainer', 'on-tertiary-container'],
  ['accent', 'accent'],
  ['onAccent', 'on-accent'],
  ['neutral', 'neutral'],
  ['success', 'success'],
  ['onSuccess', 'on-success'],
  ['warning', 'warning'],
  ['onWarning', 'on-warning'],
  ['error', 'error'],
  ['onError', 'on-error'],
  ['background', 'background'],
  ['foreground', 'on-background'],
  ['surface', 'surface'],
  ['surfaceDim', 'surface-dim'],
  ['surfaceBright', 'surface-bright'],
  ['surfaceContainerLowest', 'surface-container-lowest'],
  ['surfaceContainerLow', 'surface-container-low'],
  ['surfaceContainer', 'surface-container'],
  ['surfaceContainerHigh', 'surface-container-high'],
  ['surfaceContainerHighest', 'surface-container-highest'],
  ['surfaceVariant', 'surface-variant'],
  ['onSurface', 'on-surface'],
  ['onSurfaceVariant', 'on-surface-variant'],
  ['outline', 'outline'],
  ['outlineVariant', 'outline-variant'],
  ['inverseSurface', 'inverse-surface'],
  ['inverseOnSurface', 'inverse-on-surface'],
  ['inversePrimary', 'inverse-primary'],
  ['primaryFixed', 'primary-fixed'],
  ['primaryFixedDim', 'primary-fixed-dim'],
  ['onPrimaryFixed', 'on-primary-fixed'],
  ['onPrimaryFixedVariant', 'on-primary-fixed-variant'],
  ['secondaryFixed', 'secondary-fixed'],
  ['secondaryFixedDim', 'secondary-fixed-dim'],
  ['onSecondaryFixed', 'on-secondary-fixed'],
  ['onSecondaryFixedVariant', 'on-secondary-fixed-variant'],
  ['tertiaryFixed', 'tertiary-fixed'],
  ['tertiaryFixedDim', 'tertiary-fixed-dim'],
  ['onTertiaryFixed', 'on-tertiary-fixed'],
  ['onTertiaryFixedVariant', 'on-tertiary-fixed-variant'],
];

export const SEMANTIC_COLOR_TOKEN_NAMES = SEMANTIC_COLOR_TOKEN_MAP.map(([, tokenName]) => tokenName);
