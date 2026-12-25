import type {
  DesignMdContrastAuditPair,
  DesignMdContrastAuditResult,
  DesignMdGenerationTokens,
  DesignMdGenerationTypographyEntry,
} from './types';
import { validateDesignMdGenerationTokens } from './tokens';

const COLOR_REF_RE = /^\{colors\.([A-Za-z0-9_-]+)\}$/;
const TYPOGRAPHY_REF_RE = /^\{typography\.([A-Za-z0-9_-]+)\}$/;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

/** Check the contrast between foreground and background colors using the specified strategy. */
export function auditDesignMdContrast (designTokensInput: DesignMdGenerationTokens): DesignMdContrastAuditResult {
  const { designTokens } = validateDesignMdGenerationTokens(designTokensInput);
  const pairs = Object.entries(designTokens.components ?? {})
    .flatMap(([componentName, component]) => {
      const background = resolveColor(component.backgroundColor, designTokens);
      const text = resolveColor(component.textColor, designTokens);

      if (!background || !text) {
        return [];
      }
      const typography = resolveTypography(component.typography, designTokens);
      const textScale: DesignMdContrastAuditPair['textScale'] = isLargeText(typography.entry) ? 'large' : 'normal';
      const minimumRatio = textScale === 'large' ? 3 : 4.5;
      const ratio = roundContrast(contrastRatio(background.color, text.color));

      return [{
        componentName,
        backgroundToken: background.token,
        textToken: text.token,
        backgroundColor: background.color,
        textColor: text.color,
        ...(typography.token ? { typographyToken: typography.token } : {}),
        ratio,
        minimumRatio,
        pass: ratio >= minimumRatio,
        wcagLevel: 'AA' as const,
        textScale,
      }];
    });

  const warnings = pairs
    .filter(pair => !pair.pass)
    .map(contrastWarning);

  return {
    pairs,
    warnings,
    summary: {
      checked: pairs.length,
      passed: pairs.filter(pair => pair.pass).length,
      failed: pairs.filter(pair => !pair.pass).length,
      ...(pairs.length ? { worstRatio: Math.min(...pairs.map(pair => pair.ratio)) } : {}),
    },
  };
}

function resolveColor (
  value: string | undefined,
  designTokens: DesignMdGenerationTokens,
): { color: string; token?: string } | undefined {
  if (!value) {
    return undefined;
  }
  const ref = COLOR_REF_RE.exec(value);

  if (ref) {
    const token = ref[1] ?? '';
    const color = designTokens.colors[token];

    return color ? { color: normalizeHex(color), token } : undefined;
  }

  return HEX_RE.test(value) ? { color: normalizeHex(value) } : undefined;
}

function resolveTypography (
  value: string | undefined,
  designTokens: DesignMdGenerationTokens,
): { entry?: DesignMdGenerationTypographyEntry; token?: string } {
  if (!value) {
    return {};
  }
  const ref = TYPOGRAPHY_REF_RE.exec(value);

  if (!ref) {
    return {};
  }
  const token = ref[1] ?? '';
  const entry = designTokens.typography[token];

  return entry ? { entry, token } : { token };
}

function contrastWarning (pair: DesignMdContrastAuditPair): string {
  const background = pair.backgroundToken ? `{colors.${pair.backgroundToken}}` : pair.backgroundColor;
  const text = pair.textToken ? `{colors.${pair.textToken}}` : pair.textColor;

  return `wcag.contrast.components.${pair.componentName}: ${pair.ratio.toFixed(2)} contrast ratio for ${text} on ${background} is below WCAG 2.1 AA minimum ${pair.minimumRatio.toFixed(1)} for ${pair.textScale} text.`;
}

function contrastRatio (foreground: string, background: string): number {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);

  return (lighter + 0.05) / (darker + 0.05);
}

function relativeLuminance (hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(channel => {
    const value = channel / 255;

    return value <= 0.03928
      ? value / 12.92
      : ((value + 0.055) / 1.055) ** 2.4;
  });

  return (0.2126 * (r ?? 0)) + (0.7152 * (g ?? 0)) + (0.0722 * (b ?? 0));
}

function hexToRgb (hex: string): number[] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function isLargeText (entry: DesignMdGenerationTypographyEntry | undefined): boolean {
  if (!entry) {
    return false;
  }
  const fontSizePx = fontSizeToPx(entry.fontSize);

  if (fontSizePx >= 24) {
    return true;
  }

  return entry.fontWeight >= 700 && fontSizePx >= 18.66;
}

function fontSizeToPx (fontSize: string): number {
  const value = Number.parseFloat(fontSize);

  if (!Number.isFinite(value)) {
    return 0;
  }
  if (fontSize.endsWith('rem')) {
    return value * 16;
  }
  if (fontSize.endsWith('pt')) {
    return value * 1.333;
  }

  return value;
}

function normalizeHex (value: string): string {
  return value.toUpperCase();
}

function roundContrast (value: number): number {
  return Math.round(value * 100) / 100;
}
