import type {
  DesignMdGenerationTokens,
  DesignMdGenerationValidationResult,
} from './types';

const DESIGN_MD_DIMENSION_NORMALIZATION = {
  typography: ['fontSize', 'letterSpacing'],
  tokenSections: ['rounded', 'spacing'],
  components: ['rounded', 'padding', 'size', 'height', 'width'],
} as const;

const COMPONENT_TEXT_KEYS = [
  'backgroundColor',
  'textColor',
  'typography',
];

const ALLOWED_COMPONENT_KEYS = new Set<string>([
  ...COMPONENT_TEXT_KEYS,
  ...DESIGN_MD_DIMENSION_NORMALIZATION.components,
]);

const TYPOGRAPHY_DIMENSION_KEYS = new Set<string>(DESIGN_MD_DIMENSION_NORMALIZATION.typography);
const DIMENSION_TOKEN_SECTIONS = new Set<string>(DESIGN_MD_DIMENSION_NORMALIZATION.tokenSections);
const DIMENSION_COMPONENT_KEYS = new Set<string>(DESIGN_MD_DIMENSION_NORMALIZATION.components);

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const HEX_COLOR_LENIENT_RE = /^#([0-9A-Fa-f]{3,8})$/;
const TOKEN_REF_RE = /\{([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+)\}/g;
const NUMERIC_DIMENSION_RE = /^-?(?:\d+|\d*\.\d+)$/;

function normalizeHexColor (value: string): string {
  const match = HEX_COLOR_LENIENT_RE.exec(value);

  if (!match) {
    return value;
  }
  const digits = match[1] ?? '';

  if (digits.length === 3) {
    return `#${digits[0]}${digits[0]}${digits[1]}${digits[1]}${digits[2]}${digits[2]}`.toUpperCase();
  }
  if (digits.length === 5) {
    return `#${digits}0`.toUpperCase();
  }
  if (digits.length === 7) {
    return `#${digits.slice(0, 6)}`.toUpperCase();
  }
  if (digits.length === 8) {
    return `#${digits.slice(0, 6)}`.toUpperCase();
  }

  return value.toUpperCase();
}

function isRecord (value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function requireRecord (value: unknown, path: string, errors: string[]): Record<string, unknown> | undefined {
  if (!isRecord(value)) {
    errors.push(`${path} must be a flat object`);

    return undefined;
  }

  return value;
}

function normalizeDimensionValue (value: string | number): string {
  if (typeof value === 'number') {
    return `${value}px`;
  }
  const trimmed = value.trim();

  return NUMERIC_DIMENSION_RE.test(trimmed) ? `${trimmed}px` : trimmed;
}

function normalizeTextValue (value: string): string {
  return value.trim();
}

function normalizeTokenSectionValue (section: string, value: string | number): string | number {
  return DIMENSION_TOKEN_SECTIONS.has(section)
    ? normalizeDimensionValue(value)
    : value;
}

function normalizeComponentValue (key: string, value: string | number): string {
  return DIMENSION_COMPONENT_KEYS.has(key)
    ? normalizeDimensionValue(value)
    : normalizeTextValue(String(value));
}

function extractReferences (value: string): { full: string; path: string }[] {
  const refs: { full: string; path: string }[] = [];
  const re = new RegExp(TOKEN_REF_RE.source, 'g');
  let match: RegExpExecArray | null;

  while ((match = re.exec(value)) !== null) {
    refs.push({ full: match[0], path: match[1] ?? '' });
  }

  return refs;
}

function buildTokenRegistry (designTokens: DesignMdGenerationTokens): Set<string> {
  const registry = new Set<string>();

  Object.keys(designTokens.colors).forEach(key => registry.add(`colors.${key}`));
  Object.keys(designTokens.typography).forEach(key => registry.add(`typography.${key}`));
  Object.keys(designTokens.rounded ?? {}).forEach(key => registry.add(`rounded.${key}`));
  Object.keys(designTokens.spacing ?? {}).forEach(key => registry.add(`spacing.${key}`));

  return registry;
}

function validateTokenReferences (designTokens: DesignMdGenerationTokens, registry: Set<string>): string[] {
  const errors: string[] = [];

  Object.entries(designTokens.components ?? {}).forEach(([component, subtokens]) => {
    Object.entries(subtokens).forEach(([key, value]) => {
      extractReferences(value).forEach(ref => {
        const parts = ref.path.split('.');

        if (parts[0] === 'colors' && parts.length > 2) {
          errors.push(`components.${component}.${key}: Nested color reference not allowed. Use {colors.${parts.slice(1).join('-')}} instead.`);

          return;
        }
        if (parts[0] === 'typography' && parts.length > 2) {
          errors.push(`components.${component}.${key}: Typography sub-property reference not allowed. Use {typography.${parts[1]}} instead.`);

          return;
        }
        if (!registry.has(ref.path)) {
          errors.push(`components.${component}.${key}: Unresolvable token reference. "${ref.path}" does not exist in the token registry.`);
        }
      });
    });
  });

  return errors;
}

/** Check if the token meets the requirements for generating the design document. */
export function validateDesignMdGenerationTokens (input: unknown): DesignMdGenerationValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const source = requireRecord(input, 'designTokens', errors);

  if (!source) {
    throw new Error(`Design token validation failed:\n${errors.map(error => `  - ${error}`).join('\n')}`);
  }

  if (typeof source.name !== 'string' || !source.name.trim()) {
    errors.push('name is required and must be a string');
  }
  const colors = requireRecord(source.colors, 'colors', errors);
  const typography = requireRecord(source.typography, 'typography', errors);
  const rounded = source.rounded === undefined ? undefined : requireRecord(source.rounded, 'rounded', errors);
  const spacing = source.spacing === undefined ? undefined : requireRecord(source.spacing, 'spacing', errors);
  const components = source.components === undefined ? undefined : requireRecord(source.components, 'components', errors);

  const normalized: DesignMdGenerationTokens = {
    name: typeof source.name === 'string' ? source.name.trim() : '',
    ...(typeof source.description === 'string' && source.description.trim() ? { description: source.description.trim() } : {}),
    ...(typeof source.version === 'string' && source.version.trim() ? { version: source.version.trim() } : {}),
    ...(typeof source.defaultFontFamily === 'string' && source.defaultFontFamily.trim() ? { defaultFontFamily: source.defaultFontFamily.trim() } : {}),
    colors: {},
    typography: {},
  };

  const colorThemes = ['fidelity', 'tonalSpot', 'vibrant', 'expressive', 'content'] as const;

  if (source.colorTheme !== undefined) {
    if (typeof source.colorTheme === 'string' && colorThemes.includes(source.colorTheme as typeof colorThemes[number])) {
      normalized.colorTheme = source.colorTheme as typeof colorThemes[number];
    } else {
      errors.push(`colorTheme: must be one of ${colorThemes.join(', ')}`);
    }
  }

  if (source.typographyProfile !== undefined) {
    const profile = requireRecord(source.typographyProfile, 'typographyProfile', errors);
    const allowed = {
      tone: ['neutral', 'professional', 'warm', 'playful', 'bold', 'vintage', 'futuristic'],
      expression: ['restrained', 'balanced', 'distinctive'],
      reading: ['interface', 'long-form', 'display'],
      familyPreference: ['auto', 'sans', 'serif', 'display', 'mono', 'handwriting'],
      language: ['zh-CN', 'latin'],
    };

    if (profile && Object.entries(allowed).every(([key, values]) => {
      const valid = typeof profile[key] === 'string' && values.includes(profile[key]);

      if (!valid) {
        errors.push(`typographyProfile.${key}: must be one of ${values.join(', ')}`);
      }

      return valid;
    })) {
      normalized.typographyProfile = profile as DesignMdGenerationTokens['typographyProfile'];
    }
  }

  if (colors) {
    Object.entries(colors).forEach(([key, value]) => {
      if (typeof value !== 'string') {
        errors.push(`colors.${key}: must be a string, got ${typeof value}`);

        return;
      }
      const color = value.startsWith('#') ? normalizeHexColor(value) : value;

      if (!HEX_COLOR_RE.test(color)) {
        errors.push(`colors.${key}: invalid hex color "${value}", must be #RRGGBB`);

        return;
      }
      normalized.colors[key] = color;
    });
    if (Object.keys(normalized.colors).length === 0) {
      errors.push('colors must have at least one entry');
    }
  }

  if (typography) {
    Object.entries(typography).forEach(([level, entry]) => {
      if (!isRecord(entry)) {
        errors.push(`typography.${level}: must be an object`);

        return;
      }
      const fontSize = entry.fontSize;
      const fontWeight = entry.fontWeight;
      const fontFamily = entry.fontFamily;
      const lineHeight = entry.lineHeight;
      const letterSpacing = entry.letterSpacing;

      if (fontSize === undefined || fontSize === null || (typeof fontSize !== 'string' && typeof fontSize !== 'number')) {
        errors.push(`typography.${level}: fontSize is required`);
      }
      if (typeof fontWeight !== 'number') {
        errors.push(`typography.${level}: fontWeight is required`);
      }
      if (fontFamily !== undefined && typeof fontFamily !== 'string') {
        errors.push(`typography.${level}: fontFamily must be a string`);
      }
      if (!fontFamily && !normalized.defaultFontFamily) {
        errors.push(`typography.${level}: fontFamily is required (no defaultFontFamily)`);
      }
      if (letterSpacing !== undefined && typeof letterSpacing !== 'string' && typeof letterSpacing !== 'number') {
        errors.push(`typography.${level}: letterSpacing must be a string or number (e.g. "0px"), got ${typeof letterSpacing}`);
      }
      if (lineHeight !== undefined && typeof lineHeight !== 'number' && typeof lineHeight !== 'string') {
        errors.push(`typography.${level}: lineHeight must be a number or string, got ${typeof lineHeight}`);
      }
      if ((typeof fontSize === 'string' || typeof fontSize === 'number') && typeof fontWeight === 'number') {
        normalized.typography[level] = {
          ...(typeof fontFamily === 'string' && fontFamily ? { fontFamily: normalizeTextValue(fontFamily) } : {}),
          fontSize: normalizeDimensionValue(fontSize),
          fontWeight,
          ...(lineHeight !== undefined && typeof lineHeight === 'number' ? { lineHeight } : {}),
          ...(lineHeight !== undefined && typeof lineHeight === 'string' ? { lineHeight: normalizeTextValue(lineHeight) } : {}),
          ...(typeof letterSpacing === 'string' || typeof letterSpacing === 'number'
            ? { letterSpacing: normalizeDimensionValue(letterSpacing) }
            : {}),
        };
        const normalizedTypographyEntry = normalized.typography[level] as unknown as Record<string, unknown>;

        TYPOGRAPHY_DIMENSION_KEYS.forEach(key => {
          const value = normalizedTypographyEntry[key];

          if (typeof value === 'string' || typeof value === 'number') {
            normalizedTypographyEntry[key] = normalizeDimensionValue(value);
          }
        });
      }
    });
    if (Object.keys(normalized.typography).length === 0) {
      errors.push('typography must have at least one entry');
    }
  }

  if (rounded) {
    normalized.rounded = {};
    Object.entries(rounded).forEach(([key, value]) => {
      if (typeof value !== 'string' && typeof value !== 'number') {
        errors.push(`rounded.${key}: must be a string or number (Dimension), got ${typeof value}`);

        return;
      }
      normalized.rounded![key] = normalizeTokenSectionValue('rounded', value) as string;
    });
  }

  if (spacing) {
    normalized.spacing = {};
    Object.entries(spacing).forEach(([key, value]) => {
      if (typeof value !== 'string' && typeof value !== 'number') {
        errors.push(`spacing.${key}: must be a string or number, got ${typeof value}`);

        return;
      }
      normalized.spacing![key] = normalizeTokenSectionValue('spacing', value);
    });
  }

  if (components) {
    normalized.components = {};
    Object.entries(components).forEach(([component, subtokens]) => {
      if (!isRecord(subtokens)) {
        errors.push(`components.${component}: must be an object`);

        return;
      }
      normalized.components![component] = {};
      Object.entries(subtokens).forEach(([key, value]) => {
        if (!ALLOWED_COMPONENT_KEYS.has(key)) {
          warnings.push(`components.${component}.${key}: unknown sub-token key (allowed: ${Array.from(ALLOWED_COMPONENT_KEYS).join(', ')})`);

          return;
        }
        if (typeof value === 'number' && DIMENSION_COMPONENT_KEYS.has(key)) {
          normalized.components![component][key] = normalizeComponentValue(key, value);

          return;
        }
        if (typeof value !== 'string') {
          errors.push(`components.${component}.${key}: must be a string, got ${typeof value}`);

          return;
        }
        normalized.components![component][key] = normalizeComponentValue(key, value);
      });
      if (Object.keys(normalized.components![component]).length === 0) {

        delete normalized.components![component];
      }
    });
  }

  if (errors.length > 0) {
    throw new Error(`Design token validation failed:\n${errors.map(error => `  - ${error}`).join('\n')}`);
  }

  const refErrors = validateTokenReferences(normalized, buildTokenRegistry(normalized));

  if (refErrors.length > 0) {
    throw new Error(`Design token reference validation failed:\n${refErrors.map(error => `  - ${error}`).join('\n')}`);
  }

  return { designTokens: normalized, warnings };
}

function yamlScalar (value: string): string {
  return JSON.stringify(value);
}

/** Serialize the design token sequence to DESIGN.md header. */
export function generateDesignMdFrontmatter (designTokensInput: DesignMdGenerationTokens): string {
  const { designTokens } = validateDesignMdGenerationTokens(designTokensInput);
  const defaultFont = designTokens.defaultFontFamily || '';
  const lines: string[] = [];

  lines.push('---');
  lines.push(`version: ${yamlScalar(designTokens.version || 'alpha')}`);
  lines.push(`name: ${yamlScalar(designTokens.name)}`);
  if (designTokens.description) {
    lines.push(`description: ${yamlScalar(designTokens.description)}`);
  }
  lines.push('colors:');
  Object.entries(designTokens.colors).forEach(([key, value]) => lines.push(`  ${key}: ${yamlScalar(value)}`));
  lines.push('typography:');
  Object.entries(designTokens.typography).forEach(([level, entry]) => {
    lines.push(`  ${level}:`);
    lines.push(`    fontFamily: ${yamlScalar(entry.fontFamily || defaultFont)}`);
    lines.push(`    fontSize: ${yamlScalar(entry.fontSize)}`);
    lines.push(`    fontWeight: ${entry.fontWeight}`);
    if (typeof entry.lineHeight === 'number') {
      lines.push(`    lineHeight: ${entry.lineHeight}`);
    } else if (typeof entry.lineHeight === 'string') {
      lines.push(`    lineHeight: ${yamlScalar(entry.lineHeight)}`);
    } else {
      lines.push('    lineHeight: 1.5');
    }
    lines.push(`    letterSpacing: ${yamlScalar(entry.letterSpacing || '0px')}`);
  });
  if (designTokens.rounded && Object.keys(designTokens.rounded).length > 0) {
    lines.push('rounded:');
    Object.entries(designTokens.rounded).forEach(([key, value]) => lines.push(`  ${key}: ${yamlScalar(value)}`));
  }
  if (designTokens.spacing && Object.keys(designTokens.spacing).length > 0) {
    lines.push('spacing:');
    Object.entries(designTokens.spacing).forEach(([key, value]) => {
      lines.push(typeof value === 'number' ? `  ${key}: ${value}` : `  ${key}: ${yamlScalar(value)}`);
    });
  }
  if (designTokens.components && Object.keys(designTokens.components).length > 0) {
    lines.push('components:');
    Object.entries(designTokens.components).forEach(([component, subtokens]) => {
      lines.push(`  ${component}:`);
      Object.entries(subtokens).forEach(([key, value]) => lines.push(`    ${key}: ${yamlScalar(value)}`));
    });
  }
  lines.push('---');

  return lines.join('\n');
}
