import {
  Hct,
  MaterialDynamicColors,
  SchemeContent,
  SchemeExpressive,
  SchemeFidelity,
  SchemeTonalSpot,
  SchemeVibrant,
  argbFromHex,
  customColor,
  hexFromArgb,
} from '@material/material-color-utilities';
import type { DynamicColor } from '@material/material-color-utilities';

import type {
  DesignMdGenerationEnrichmentOptions,
  DesignMdGenerationTokens,
  DesignMdGenerationValidationResult,
} from './types';
import { resolveTypographyConstraints } from '../typography-resolver';
import { validateDesignMdGenerationTokens } from './tokens';

type MaterialColorKey = keyof typeof MaterialDynamicColors

const MATERIAL_DYNAMIC_COLOR_KEYS: MaterialColorKey[] = [
  'background',
  'onBackground',
  'surface',
  'surfaceDim',
  'surfaceBright',
  'surfaceContainerLowest',
  'surfaceContainerLow',
  'surfaceContainer',
  'surfaceContainerHigh',
  'surfaceContainerHighest',
  'onSurface',
  'surfaceVariant',
  'onSurfaceVariant',
  'inverseSurface',
  'inverseOnSurface',
  'outline',
  'outlineVariant',
  'shadow',
  'scrim',
  'surfaceTint',
  'primary',
  'onPrimary',
  'primaryContainer',
  'onPrimaryContainer',
  'inversePrimary',
  'secondary',
  'onSecondary',
  'secondaryContainer',
  'onSecondaryContainer',
  'tertiary',
  'onTertiary',
  'tertiaryContainer',
  'onTertiaryContainer',
  'error',
  'onError',
  'errorContainer',
  'onErrorContainer',
  'primaryFixed',
  'primaryFixedDim',
  'onPrimaryFixed',
  'onPrimaryFixedVariant',
  'secondaryFixed',
  'secondaryFixedDim',
  'onSecondaryFixed',
  'onSecondaryFixedVariant',
  'tertiaryFixed',
  'tertiaryFixedDim',
  'onTertiaryFixed',
  'onTertiaryFixedVariant',
];

const SEMANTIC_CUSTOM_COLORS = [
  { name: 'success', value: '#2E7D32' },
  { name: 'warning', value: '#B26A00' },
];

/** Generate derived values for the base token to meet the requirements for the design document. */
export function enrichDesignMdGenerationTokens (
  designTokensInput: DesignMdGenerationTokens,
  options: DesignMdGenerationEnrichmentOptions = {},
): DesignMdGenerationValidationResult {
  const typography = typographyFromProfile(designTokensInput);
  const validation = validateDesignMdGenerationTokens({
    ...designTokensInput,
    ...typography,
  });
  const tokenPreset = options.tokenPreset ?? 'none';

  if (tokenPreset === 'none') {
    return validation;
  }

  const colors = tokenPreset === 'material3'
    ? materialColorExpansion(validation.designTokens.colors, validation.designTokens.colorTheme ?? 'fidelity')
    : semanticColorExpansion(validation.designTokens.colors);

  const enrichedDesignTokens: DesignMdGenerationTokens = {
    ...validation.designTokens,
    colors,
    components: generatedComponents({
      ...validation.designTokens,
      colors,
    }),
  };

  return validateDesignMdGenerationTokens(enrichedDesignTokens);
}

function typographyFromProfile (
  designTokens: DesignMdGenerationTokens,
): Pick<DesignMdGenerationTokens, 'defaultFontFamily' | 'typography'> {
  if (!designTokens.typographyProfile) {
    return {
      ...(designTokens.defaultFontFamily ? { defaultFontFamily: designTokens.defaultFontFamily } : {}),
      typography: designTokens.typography,
    };
  }
  const resolved = resolveTypographyConstraints(designTokens.typographyProfile);
  const hasExplicitRoleFont = Object.values(designTokens.typography).some(entry => Boolean(entry.fontFamily));
  const roleForToken = (name: string): keyof typeof resolved.font => {
    if (/headline|heading|display|title/i.test(name)) {
      return 'headline';
    }
    if (/label|caption|button|badge|nav/i.test(name)) {
      return 'label';
    }

    return 'body';
  };

  return {
    defaultFontFamily: hasExplicitRoleFont && designTokens.defaultFontFamily
      ? designTokens.defaultFontFamily
      : resolved.font.body,
    typography: Object.fromEntries(Object.entries(designTokens.typography).map(([name, entry]) => [
      name,
      entry.fontFamily ? entry : { ...entry, fontFamily: resolved.font[roleForToken(name)] },
    ])),
  };
}

function materialColorExpansion (
  sourceColors: Record<string, string>,
  colorTheme: NonNullable<DesignMdGenerationTokens['colorTheme']>,
): Record<string, string> {
  const source = seedColor(sourceColors);
  const sourceColor = Hct.fromInt(argbFromHex(source));
  const scheme = colorTheme === 'tonalSpot'
    ? new SchemeTonalSpot(sourceColor, false, 0)
    : colorTheme === 'vibrant'
      ? new SchemeVibrant(sourceColor, false, 0)
      : colorTheme === 'expressive'
        ? new SchemeExpressive(sourceColor, false, 0)
        : colorTheme === 'content'
          ? new SchemeContent(sourceColor, false, 0)
          : new SchemeFidelity(sourceColor, false, 0);
  const materialColors = Object.fromEntries(
    MATERIAL_DYNAMIC_COLOR_KEYS.map(key => [
      kebabCase(key),
      normalizeHex(hexFromArgb(scheme.getArgb(MaterialDynamicColors[key] as DynamicColor))),
    ]),
  );

  return {
    ...materialColors,
    ...semanticColorExpansion(sourceColors),
    ...sourceColors,
  };
}

function semanticColorExpansion (sourceColors: Record<string, string>): Record<string, string> {
  const source = argbFromHex(seedColor(sourceColors));
  const semanticColors = Object.fromEntries(
    SEMANTIC_CUSTOM_COLORS.flatMap(color => {
      const group = customColor(source, {
        name: color.name,
        value: argbFromHex(color.value),
        blend: true,
      });

      return [
        [color.name, normalizeHex(hexFromArgb(group.light.color))],
        [`on-${color.name}`, normalizeHex(hexFromArgb(group.light.onColor))],
        [`${color.name}-container`, normalizeHex(hexFromArgb(group.light.colorContainer))],
        [`on-${color.name}-container`, normalizeHex(hexFromArgb(group.light.onColorContainer))],
      ];
    }),
  );

  return {
    ...semanticColors,
    ...sourceColors,
  };
}

function generatedComponents (designTokens: DesignMdGenerationTokens): Record<string, Record<string, string>> {
  const typographyLabel = tokenName(designTokens.typography, ['label-md', 'label', 'body-md', 'body']);
  const typographyBody = tokenName(designTokens.typography, ['body-md', 'body', typographyLabel]);
  const roundedDefault = tokenName(designTokens.rounded ?? {}, ['md', 'DEFAULT', 'sm']);
  const spacingDefault = tokenName(designTokens.spacing ?? {}, ['md', 'base', 'sm']);
  const spacingSmall = tokenName(designTokens.spacing ?? {}, ['sm', spacingDefault]);
  const spacingLarge = tokenName(designTokens.spacing ?? {}, ['lg', spacingDefault]);
  const components: Record<string, Record<string, string>> = {
    ...(designTokens.components ?? {}),
  };

  setIfMissing(components, 'button-primary', {
    backgroundColor: colorRef(designTokens.colors, 'primary'),
    textColor: colorRef(designTokens.colors, 'on-primary', 'on-surface'),
    typography: typographyRef(typographyLabel),
    rounded: roundedRef(roundedDefault),
    padding: spacingRef(spacingDefault),
  });
  setIfMissing(components, 'button-primary-hover', {
    backgroundColor: colorRef(designTokens.colors, 'primary-container', 'primary'),
    textColor: colorRef(designTokens.colors, 'on-primary-container', 'on-primary', 'on-surface'),
    typography: typographyRef(typographyLabel),
    rounded: roundedRef(roundedDefault),
    padding: spacingRef(spacingDefault),
  });
  setIfMissing(components, 'button-primary-active', {
    backgroundColor: colorRef(designTokens.colors, 'primary'),
    textColor: colorRef(designTokens.colors, 'on-primary', 'on-surface'),
    typography: typographyRef(typographyLabel),
    rounded: roundedRef(roundedDefault),
    padding: spacingRef(spacingDefault),
  });
  setIfMissing(components, 'button-primary-disabled', {
    backgroundColor: colorRef(designTokens.colors, 'surface-container-highest', 'surface-muted', 'surface'),
    textColor: colorRef(designTokens.colors, 'on-surface-variant', 'on-surface-muted', 'on-surface'),
    typography: typographyRef(typographyLabel),
    rounded: roundedRef(roundedDefault),
    padding: spacingRef(spacingDefault),
  });
  setIfMissing(components, 'button-primary-focus', {
    backgroundColor: colorRef(designTokens.colors, 'primary'),
    textColor: colorRef(designTokens.colors, 'on-primary', 'on-surface'),
    typography: typographyRef(typographyLabel),
    rounded: roundedRef(roundedDefault),
    padding: spacingRef(spacingDefault),
  });
  setIfMissing(components, 'input', {
    backgroundColor: colorRef(designTokens.colors, 'surface'),
    textColor: colorRef(designTokens.colors, 'on-surface'),
    typography: typographyRef(typographyBody),
    rounded: roundedRef(roundedDefault),
    padding: spacingRef(spacingDefault),
  });
  setIfMissing(components, 'nav-item', {
    backgroundColor: colorRef(designTokens.colors, 'surface'),
    textColor: colorRef(designTokens.colors, 'on-surface-variant', 'on-surface'),
    typography: typographyRef(typographyLabel),
    rounded: roundedRef(roundedDefault),
    padding: spacingRef(spacingSmall),
  });
  setIfMissing(components, 'tab-active', {
    backgroundColor: colorRef(designTokens.colors, 'secondary-container', 'primary-container', 'surface'),
    textColor: colorRef(designTokens.colors, 'on-secondary-container', 'on-primary-container', 'on-surface'),
    typography: typographyRef(typographyLabel),
    rounded: roundedRef(roundedDefault),
    padding: spacingRef(spacingSmall),
  });
  setIfMissing(components, 'badge-success', {
    backgroundColor: colorRef(designTokens.colors, 'success-container', 'secondary-container', 'surface'),
    textColor: colorRef(designTokens.colors, 'on-success-container', 'on-secondary-container', 'on-surface'),
    typography: typographyRef(typographyLabel),
    rounded: roundedRef(roundedDefault),
    padding: spacingRef(spacingSmall),
  });
  setIfMissing(components, 'badge-warning', {
    backgroundColor: colorRef(designTokens.colors, 'warning-container', 'tertiary-container', 'surface'),
    textColor: colorRef(designTokens.colors, 'on-warning-container', 'on-tertiary-container', 'on-surface'),
    typography: typographyRef(typographyLabel),
    rounded: roundedRef(roundedDefault),
    padding: spacingRef(spacingSmall),
  });
  setIfMissing(components, 'card-elevated', {
    backgroundColor: colorRef(designTokens.colors, 'surface-container-low', 'surface'),
    textColor: colorRef(designTokens.colors, 'on-surface'),
    typography: typographyRef(typographyBody),
    rounded: roundedRef(roundedDefault),
    padding: spacingRef(spacingLarge),
  });
  setIfMissing(components, 'surface-muted-panel', {
    backgroundColor: colorRef(designTokens.colors, 'surface-muted', 'surface-container-low', 'surface'),
    textColor: colorRef(designTokens.colors, 'on-surface-muted', 'on-surface-variant', 'on-surface'),
    typography: typographyRef(typographyBody),
    rounded: roundedRef(roundedDefault),
    padding: spacingRef(spacingDefault),
  });
  setIfMissing(components, 'table-row-selected', {
    backgroundColor: colorRef(designTokens.colors, 'primary-container', 'surface-muted', 'surface'),
    textColor: colorRef(designTokens.colors, 'on-primary-container', 'on-surface'),
    typography: typographyRef(typographyBody),
    rounded: roundedRef(roundedDefault),
    padding: spacingRef(spacingSmall),
  });
  setIfMissing(components, 'modal-scrim', {
    backgroundColor: colorRef(designTokens.colors, 'scrim', 'inverse-surface'),
    textColor: colorRef(designTokens.colors, 'inverse-on-surface', 'surface'),
    typography: typographyRef(typographyBody),
    rounded: roundedRef(roundedDefault),
    padding: spacingRef(spacingDefault),
  });
  setIfMissing(components, 'shadow-swatch', {
    backgroundColor: colorRef(designTokens.colors, 'shadow', 'outline'),
    textColor: colorRef(designTokens.colors, 'surface'),
    typography: typographyRef(typographyLabel),
    rounded: roundedRef(roundedDefault),
    padding: spacingRef(spacingSmall),
  });

  return components;
}

function seedColor (colors: Record<string, string>): string {
  return colors.primary ?? colors.brand ?? colors.accent ?? Object.values(colors)[0] ?? '#000000';
}

function tokenName<T> (record: Record<string, T>, preferred: string[]): string {
  for (const name of preferred) {
    if (name && record[name] !== undefined) {
      return name;
    }
  }

  return Object.keys(record)[0] ?? preferred[0] ?? 'md';
}

function colorRef (colors: Record<string, string>, ...preferred: string[]): string {
  return `{colors.${tokenName(colors, preferred)}}`;
}

function typographyRef (name: string): string {
  return `{typography.${name}}`;
}

function roundedRef (name: string): string {
  return `{rounded.${name}}`;
}

function spacingRef (name: string): string {
  return `{spacing.${name}}`;
}

function setIfMissing (
  components: Record<string, Record<string, string>>,
  name: string,
  value: Record<string, string>,
): void {
  if (!components[name]) {
    components[name] = value;
  }
}

function kebabCase (key: string): string {
  return key.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
}

function normalizeHex (value: string): string {
  return value.toUpperCase();
}
