import { getFontFamily } from './catalog';
import type {
  FontSelection,
  FontStackOptions,
  FontStyle,
  WebFontLoadPlan,
} from './types';

/** Organize the used font in a list that can be loaded. */
export function createWebFontLoadPlan (
  input: FontSelection | readonly FontSelection[],
): WebFontLoadPlan {
  const selections = (Array.isArray(input) ? input : [input]) as readonly FontSelection[];
  const merged = new Map<
    string,
    { weights: Set<number>; styles: Set<FontStyle> }
  >();

  for (const selection of selections) {
    const font = getFontFamily(selection.family);

    if (!font) {
      continue;
    }

    const current = merged.get(font.family) ?? {
      weights: new Set<number>(),
      styles: new Set<FontStyle>(),
    };

    const requestedWeights: readonly number[] = selection.weights?.length ? selection.weights : [400];
    const requestedStyles: readonly FontStyle[] = selection.styles?.length ? selection.styles : ['normal'];
    const supportedWeights = requestedWeights.filter(weight => font.weights.includes(weight));
    const supportedStyles = requestedStyles.filter(style => font.styles.includes(style));

    for (const weight of supportedWeights.length ? supportedWeights : [font.weights.includes(400) ? 400 : font.weights[0]]) {
      if (weight !== undefined) {
        current.weights.add(weight);
      }
    }
    for (const style of supportedStyles.length ? supportedStyles : [font.styles.includes('normal') ? 'normal' as const : font.styles[0]]) {
      if (style !== undefined) {
        current.styles.add(style);
      }
    }

    merged.set(font.family, current);
  }

  return {
    families: Array.from(merged)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([family, value]) => ({
        family,
        weights: Array.from(value.weights).sort((a, b) => a - b),
        styles: Array.from(value.styles).sort(),
      })),
  };
}

/** Generate a list of style sheet addresses for the selected Web font. */
export function createFontStylesheetUrls (
  plan: WebFontLoadPlan,
  { endpoint }: { endpoint: string },
): string[] {
  return plan.families.map(entry => {
    const family = encodeURIComponent(entry.family).replace(/%20/g, '+');
    const weights = Array.from(new Set(entry.weights)).sort((left, right) => left - right);
    const styles = new Set(entry.styles);
    const variants = styles.has('italic')
      ? [
        ...(styles.has('normal') ? weights.map(weight => `0,${weight}`) : []),
        ...weights.map(weight => `1,${weight}`),
      ]
      : weights.map(String);
    const axis = styles.has('italic') ? 'ital,wght' : 'wght';

    return `${endpoint}?family=${family}:${axis}@${variants.join(';')}&display=swap`;
  });
}
/** Create a font stack for CSS by combining a font family and providing fallback options. */
export function createFontStack (options: FontStackOptions): string[] {
  const font = getFontFamily(options.family);
  const zh = options.language?.toLocaleLowerCase().startsWith('zh');

  if (font?.category === 'serif') {
    return Array.from(new Set([
      options.family,
      ...(zh ? ['Noto Serif SC', 'Songti SC', 'STSong'] : ['Georgia']),
      'serif',
    ]));
  }
  if (font?.category === 'monospace') {
    return [options.family, 'ui-monospace', 'monospace'];
  }

  return Array.from(new Set([
    options.family,
    ...(zh ? ['Noto Sans SC', 'PingFang SC', 'Microsoft YaHei'] : []),
    'system-ui',
    'sans-serif',
  ]));
}
