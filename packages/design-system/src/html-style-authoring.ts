/** Declare the source of zone branch internal styles, style rules, and tool classes. */
export type HtmlStyleAuthoringSource = 'inline' | 'tailwind';
/** Support reading and writing of HTML or SVG elements. */
export type HtmlStyleElement = Element & { style: CSSStyleDeclaration };
/** Set the responsive breakpoint for the Tailwind utility class to limit its width. */
export type TailwindAuthoringBreakpoint = 'base' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
/** Record the conditions under which Tailwind CSS styles are applied during editing. */
export type TailwindAuthoringState = 'default' | 'hover' | 'focus' | 'active' | 'disabled';

/** Configuring and rewriting Tailwind class names with breakpoints. */
export interface TailwindAuthoringContext {
  breakpoint?: TailwindAuthoringBreakpoint;
  state?: TailwindAuthoringState;
}

/** Associate CSS properties with corresponding Tailwind utility classes. */
export interface TailwindStyleBinding {
  authoredValue: string;
  breakpoint: TailwindAuthoringBreakpoint;
  classToken: string;
  designToken?: string;
  property: string;
  state: TailwindAuthoringState;
  utilityToken: string;
  variants: readonly string[];
}

/** Tailwind tokens and values available for replacing target styles. */
export interface TailwindTokenCandidate {
  classToken: string;
  token: string;
  value: string;
}

/** Add and remove class names between two tool classes. */
export interface TailwindClassDiff {
  added: readonly string[];
  after: string;
  before: string;
  removed: readonly string[];
}

/** Calculate the conditions for class names differences. */
export interface TailwindClassDiffOptions {
  ignoredTokens?: Iterable<string>;
}

/** The name, variant, and style meanings of the decomposed utility class. */
export interface TailwindClassTokenDescriptor {
  breakpoint: TailwindAuthoringBreakpoint;
  state: TailwindAuthoringState;
  utilityToken: string;
  variants: readonly string[];
}

/** The declaration values of element styles, along with their sources, determine the position where the changes are written back. */
export interface HtmlAuthoredStyle {
  binding?: TailwindStyleBinding;
  classToken?: string;
  property: string;
  source: HtmlStyleAuthoringSource;
  value: string;
}

/** Data required for a style modification and its restoration. */
export interface HtmlStyleMutation {
  before?: HtmlAuthoredStyle;
  beforeClass: string | null;
  beforeStyle: string | null;
  property: string;
  source: HtmlStyleAuthoringSource;
}

/** Read or write element style context settings. */
export interface HtmlStyleAuthoringOptions {
  /** Unbind tokens when explicitly switching to literal values so later updates cannot restore the old binding. */
  detachToken?: boolean;
  context?: TailwindAuthoringContext;
  dialect?: 'auto' | 'inline' | 'tailwind-v3';
  tailwindConfig?: unknown;
  tailwindClassToken?: string;
  source?: HtmlStyleAuthoringSource;
  /** Share only within one synchronous read pass; recreate after DOM or stylesheet changes. */
  readScope?: HtmlStyleReadScope;
}

/** Reuse document indices across the same style check. */
export interface HtmlStyleReadScope {
  readonly computedStyles: Map<Element, CSSStyleDeclaration>;
  readCssomValue: (document: Document, selector: string, property: string) => string | undefined;
}

/** Create a style index that is reused during read or render operations. Rebuild the index after document changes. */
export function createHtmlStyleReadScope (): HtmlStyleReadScope {
  let documents = new WeakMap<Document, Map<string, CSSStyleDeclaration[]>>();
  const computedStyles = new Map<Element, CSSStyleDeclaration>();
  let scheduled = false;
  const expire = () => {
    if (scheduled) {
      return;
    }
    scheduled = true;
    // A child control can render without its host rendering again. Even if it
    // retains a callback/scope, the next task must inspect the current document.
    queueMicrotask(() => {
      documents = new WeakMap();
      computedStyles.clear();
      scheduled = false;
    });
  };

  return {
    get computedStyles () {
      expire();

      return computedStyles;
    },
    readCssomValue (document, selector, property) {
      expire();
      let index = documents.get(document);

      if (!index) {
        index = new Map();
        const visit = (rules: CSSRuleList) => {
          for (const rule of Array.from(rules)) {
            if ('cssRules' in rule) {
              visit((rule as CSSGroupingRule).cssRules);
            }
            if ('selectorText' in rule && 'style' in rule) {
              const styleRule = rule as CSSStyleRule;

              for (const item of styleRule.selectorText.split(',')) {
                const key = item.trim();
                const declarations = index!.get(key) ?? [];

                declarations.push(styleRule.style);
                index!.set(key, declarations);
              }
            }
          }
        };

        for (const sheet of Array.from(document.styleSheets)) {
          try {
            visit(sheet.cssRules);
          } catch {
            // Cross-origin stylesheets are intentionally ignored.
          }
        }
        documents.set(document, index);
      }
      // Keep the existing first matching non-empty declaration, including nested rules.
      for (const style of index.get(selector) ?? []) {
        const value = style.getPropertyValue(property);

        if (value) {
          return value;
        }
      }

      return undefined;
    },
  };
}

interface Utility {
  property: string;
  value: string;
}
type UnknownRecord = Record<string, unknown>;

const SHADOWS: Record<string, string> = {
  none: 'none',
  sm: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
  DEFAULT:
    '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
  md: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
  lg: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
  xl: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
  '2xl': '0 25px 50px -12px rgb(0 0 0 / 0.25)',
};

/** Convert browser-calculated CSS values to a format that is easier to compare in an editor. */
export function normalizeHtmlComputedStyleValue (
  property: string,
  value: string,
  options: { direction?: string } = {},
): string {
  const normalized = value.trim();

  if (property === 'text-align' && (normalized === 'start' || normalized === 'end')) {
    const startsLeft = options.direction !== 'rtl';

    return normalized === 'start'
      ? startsLeft ? 'left' : 'right'
      : startsLeft ? 'right' : 'left';
  }
  if (property === 'aspect-ratio' && normalized.startsWith('auto')) {
    return 'auto';
  }
  if (property === 'object-position') {
    return ({
      '50% 50%': 'center',
      '50% 0%': 'top',
      '100% 50%': 'right',
      '50% 100%': 'bottom',
      '0% 50%': 'left',
    } as Record<string, string>)[normalized] ?? normalized;
  }

  return normalized.replace(
    /(-?\d+\.\d{3,})(px|rem|em|vw|vh|%)/g,
    (_, number: string, unit: string) => `${Number(Number(number).toFixed(2))}${unit}`,
  );
}

const ENUMS: Record<string, Utility> = {
  block: { property: 'display', value: 'block' },
  inline: { property: 'display', value: 'inline' },
  'inline-block': { property: 'display', value: 'inline-block' },
  'inline-flex': { property: 'display', value: 'inline-flex' },
  'inline-grid': { property: 'display', value: 'inline-grid' },
  flex: { property: 'display', value: 'flex' },
  grid: { property: 'display', value: 'grid' },
  'flex-row': { property: 'flex-direction', value: 'row' },
  'flex-col': { property: 'flex-direction', value: 'column' },
  'flex-row-reverse': { property: 'flex-direction', value: 'row-reverse' },
  'flex-col-reverse': { property: 'flex-direction', value: 'column-reverse' },
  'flex-nowrap': { property: 'flex-wrap', value: 'nowrap' },
  'flex-wrap': { property: 'flex-wrap', value: 'wrap' },
  'flex-wrap-reverse': { property: 'flex-wrap', value: 'wrap-reverse' },
  'justify-start': { property: 'justify-content', value: 'flex-start' },
  'justify-normal': { property: 'justify-content', value: 'normal' },
  'justify-center': { property: 'justify-content', value: 'center' },
  'justify-end': { property: 'justify-content', value: 'flex-end' },
  'justify-between': { property: 'justify-content', value: 'space-between' },
  'justify-around': { property: 'justify-content', value: 'space-around' },
  'justify-evenly': { property: 'justify-content', value: 'space-evenly' },
  'items-start': { property: 'align-items', value: 'flex-start' },
  'items-normal': { property: 'align-items', value: 'normal' },
  'items-center': { property: 'align-items', value: 'center' },
  'items-end': { property: 'align-items', value: 'flex-end' },
  'items-baseline': { property: 'align-items', value: 'baseline' },
  'items-stretch': { property: 'align-items', value: 'stretch' },
  hidden: { property: 'display', value: 'none' },
  static: { property: 'position', value: 'static' },
  relative: { property: 'position', value: 'relative' },
  absolute: { property: 'position', value: 'absolute' },
  fixed: { property: 'position', value: 'fixed' },
  sticky: { property: 'position', value: 'sticky' },
  'z-auto': { property: 'z-index', value: 'auto' },
  'overflow-auto': { property: 'overflow', value: 'auto' },
  'overflow-hidden': { property: 'overflow', value: 'hidden' },
  'overflow-scroll': { property: 'overflow', value: 'scroll' },
  'overflow-visible': { property: 'overflow', value: 'visible' },
  'font-thin': { property: 'font-weight', value: '100' },
  'font-extralight': { property: 'font-weight', value: '200' },
  'font-light': { property: 'font-weight', value: '300' },
  'font-normal': { property: 'font-weight', value: '400' },
  'font-medium': { property: 'font-weight', value: '500' },
  'font-semibold': { property: 'font-weight', value: '600' },
  'font-bold': { property: 'font-weight', value: '700' },
  'font-extrabold': { property: 'font-weight', value: '800' },
  'font-black': { property: 'font-weight', value: '900' },
  'text-left': { property: 'text-align', value: 'left' },
  'text-center': { property: 'text-align', value: 'center' },
  'text-right': { property: 'text-align', value: 'right' },
  'text-justify': { property: 'text-align', value: 'justify' },
  'object-contain': { property: 'object-fit', value: 'contain' },
  'object-cover': { property: 'object-fit', value: 'cover' },
  'object-fill': { property: 'object-fit', value: 'fill' },
  'object-none': { property: 'object-fit', value: 'none' },
  'object-scale-down': { property: 'object-fit', value: 'scale-down' },
  'object-center': { property: 'object-position', value: 'center' },
  'object-top': { property: 'object-position', value: 'top' },
  'object-right': { property: 'object-position', value: 'right' },
  'object-bottom': { property: 'object-position', value: 'bottom' },
  'object-left': { property: 'object-position', value: 'left' },
  'aspect-auto': { property: 'aspect-ratio', value: 'auto' },
  'aspect-square': { property: 'aspect-ratio', value: '1 / 1' },
  'aspect-video': { property: 'aspect-ratio', value: '16 / 9' },
  'aspect-[4/3]': { property: 'aspect-ratio', value: '4 / 3' },
  'aspect-[3/2]': { property: 'aspect-ratio', value: '3 / 2' },
  'outline-none': { property: 'outline-style', value: 'none' },
  shadow: { property: 'box-shadow', value: SHADOWS.DEFAULT },
  'shadow-none': { property: 'box-shadow', value: SHADOWS.none },
  'shadow-sm': { property: 'box-shadow', value: SHADOWS.sm },
  'shadow-md': { property: 'box-shadow', value: SHADOWS.md },
  'shadow-lg': { property: 'box-shadow', value: SHADOWS.lg },
  'shadow-xl': { property: 'box-shadow', value: SHADOWS.xl },
  'shadow-2xl': { property: 'box-shadow', value: SHADOWS['2xl'] },
};

const WEIGHTS: Record<string, string> = {
  thin: '100',
  extralight: '200',
  light: '300',
  normal: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  extrabold: '800',
  black: '900',
};
const SIZES: Record<string, string> = {
  xs: '.75rem',
  sm: '.875rem',
  base: '1rem',
  lg: '1.125rem',
  xl: '1.25rem',
  '2xl': '1.5rem',
  '3xl': '1.875rem',
  '4xl': '2.25rem',
  '5xl': '3rem',
  '6xl': '3.75rem',
  '7xl': '4.5rem',
  '8xl': '6rem',
  '9xl': '8rem',
};
const RADII: Record<string, string> = {
  none: '0px',
  sm: '.125rem',
  DEFAULT: '.25rem',
  md: '.375rem',
  lg: '.5rem',
  xl: '.75rem',
  '2xl': '1rem',
  '3xl': '1.5rem',
  full: '9999px',
};
const PREFIX_BY_PROPERTY: Record<string, string> = {
  'background-color': 'bg',
  'border-color': 'border',
  'border-radius': 'rounded',
  'border-top-left-radius': 'rounded-tl',
  'border-top-right-radius': 'rounded-tr',
  'border-bottom-right-radius': 'rounded-br',
  'border-bottom-left-radius': 'rounded-bl',
  'border-style': 'border',
  'border-width': 'border',
  'box-shadow': 'shadow',
  color: 'text',
  display: '',
  'align-items': '',
  'aspect-ratio': 'aspect',
  'flex-direction': '',
  'flex-wrap': '',
  'font-family': 'font',
  'font-size': 'text',
  'font-weight': 'font',
  height: 'h',
  gap: 'gap',
  'grid-template-columns': 'grid-cols',
  'justify-content': '',
  bottom: 'bottom',
  left: 'left',
  'letter-spacing': 'tracking',
  'line-height': 'leading',
  margin: 'm',
  'margin-bottom': 'mb',
  'margin-left': 'ml',
  'margin-right': 'mr',
  'margin-top': 'mt',
  'max-height': 'max-h',
  'max-width': 'max-w',
  'min-height': 'min-h',
  'min-width': 'min-w',
  'object-fit': '',
  'object-position': '',
  opacity: 'opacity',
  overflow: 'overflow',
  'outline-color': 'outline',
  'outline-style': 'outline',
  'outline-width': 'outline',
  padding: 'p',
  'padding-bottom': 'pb',
  'padding-left': 'pl',
  'padding-right': 'pr',
  'padding-top': 'pt',
  position: '',
  right: 'right',
  'text-align': '',
  top: 'top',
  width: 'w',
  'z-index': 'z',
};

function record (value: unknown): UnknownRecord | undefined {
  return value !== null && typeof value === 'object' ? (value as UnknownRecord) : undefined;
}

function configured (config: unknown, section: string, key: string): string | undefined {
  const theme = record(record(config)?.theme);
  const value = record(theme?.[section])?.[key] ?? record(record(theme?.extend)?.[section])?.[key];

  if (typeof value === 'string') {
    return value;
  }

  return configuredValue(value, section);
}

function configuredValue (value: unknown, section: string): string | undefined {
  if (typeof value === 'string') {
    return value;
  }
  if (!Array.isArray(value)) {
    return undefined;
  }
  if (section === 'fontFamily') {
    const families: unknown[] = Array.isArray(value[0]) ? value[0] : value;

    return families.filter((family): family is string => typeof family === 'string').join(', ') || undefined;
  }

  return typeof value[0] === 'string' ? value[0] : undefined;
}

function arbitrary (value: string): string | undefined {
  if (!value.startsWith('[') || !value.endsWith(']')) {
    return undefined;
  }
  const inner = value.slice(1, -1);

  return (inner.includes(':') ? inner.slice(inner.indexOf(':') + 1) : inner).replaceAll('_', ' ');
}

function hasVariant (token: string): boolean {
  let depth = 0;

  for (const character of token) {
    if (character === '[') {
      depth += 1;
    } else if (character === ']') {
      depth -= 1;
    } else if (character === ':' && depth === 0) {
      return true;
    }
  }

  return false;
}

function splitTailwindClassToken (token: string): { utilityToken: string; variants: string[] } {
  const segments: string[] = [];
  let current = '';
  let depth = 0;

  for (const character of token) {
    if (character === '[') {
      depth += 1;
    }
    if (character === ']') {
      depth -= 1;
    }
    if (character === ':' && depth === 0) {
      segments.push(current);
      current = '';
    } else {
      current += character;
    }
  }

  return { utilityToken: current, variants: segments.filter(Boolean) };
}

function contextVariants (context?: TailwindAuthoringContext): string[] {
  const variants: string[] = [];

  if (context?.breakpoint && context.breakpoint !== 'base') {
    variants.push(context.breakpoint);
  }
  if (context?.state && context.state !== 'default') {
    variants.push(context.state);
  }

  return variants;
}

function variantsMatch (variants: readonly string[], context?: TailwindAuthoringContext): boolean {
  const expected = contextVariants(context);

  return variants.length === expected.length && variants.every((variant, index) => variant === expected[index]);
}

function withContextVariants (utilityToken: string, context?: TailwindAuthoringContext): string {
  const variants = contextVariants(context);

  return variants.length ? `${variants.join(':')}:${utilityToken}` : utilityToken;
}

function bindingContext (variants: readonly string[]): Pick<TailwindStyleBinding, 'breakpoint' | 'state'> {
  const breakpoint = variants.find(variant => ['sm', 'md', 'lg', 'xl', '2xl'].includes(variant));
  const state = variants.find(variant => ['hover', 'focus', 'active', 'disabled'].includes(variant));

  return {
    breakpoint: (breakpoint as TailwindAuthoringBreakpoint | undefined) ?? 'base',
    state: (state as TailwindAuthoringState | undefined) ?? 'default',
  };
}

/** Extract variant and utility class information from Tailwind v3 class names. */
export function parseTailwindV3ClassToken (token: string): TailwindClassTokenDescriptor {
  const descriptor = splitTailwindClassToken(token);

  return {
    ...descriptor,
    ...bindingContext(descriptor.variants),
  };
}

function spacing (value: string, config: unknown): string | undefined {
  const custom = configured(config, 'spacing', value);

  if (custom) {
    return custom;
  }
  if (value === 'px') {
    return '1px';
  }
  const number = Number(value);

  return Number.isFinite(number) ? `${number * 0.25}rem` : undefined;
}

function dimension (
  value: string,
  config: unknown,
  axis: 'height' | 'width' = 'width',
): string | undefined {
  return arbitrary(value) ?? {
    auto: 'auto',
    full: '100%',
    screen: axis === 'height' ? '100vh' : '100vw',
  }[value] ?? spacing(value, config);
}

function color (value: string, config: unknown): string | undefined {
  return (
    arbitrary(value) ??
    { black: '#000000', white: '#ffffff', transparent: 'transparent' }[value] ??
    configured(config, 'colors', value)
  );
}

function isArbitraryColor (value: string): boolean {
  return /^(?:#|rgba?\(|hsla?\(|hwb\(|lab\(|lch\(|oklab\(|oklch\(|color\()/i.test(value.trim());
}

const RADIUS_CORNERS = ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius'];
const RADIUS_GROUPS: Record<string, number[]> = { rounded: [0, 1, 2, 3], 'rounded-t': [0, 1], 'rounded-r': [1, 2], 'rounded-b': [2, 3], 'rounded-l': [0, 3], 'rounded-tl': [0], 'rounded-tr': [1], 'rounded-br': [2], 'rounded-bl': [3] };

function radiusUtilities (prefix: string, value: string): Utility[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;

  for (let index = 0; index <= value.length; index++) {
    const char = value[index];

    if (char === '(') {
      depth++;
    }
    if (char === ')') {
      depth--;
    }
    if (index === value.length || (depth === 0 && (/\s/.test(char) || char === '/'))) {
      if (index > start) {
        parts.push(value.slice(start, index));
      }
      if (char === '/') {
        parts.push('/');
      }
      start = index + 1;
    }
  }
  const slash = parts.indexOf('/');
  const expand = (list: string[]) => [list[0], list[1] ?? list[0], list[2] ?? list[0], list[3] ?? list[1] ?? list[0]];
  const horizontal = expand(slash < 0 ? parts : parts.slice(0, slash));
  const vertical = slash < 0 ? horizontal : expand(parts.slice(slash + 1));
  const corners = RADIUS_GROUPS[prefix].map(index => ({ property: RADIUS_CORNERS[index], value: prefix === 'rounded' ? horizontal[index] === vertical[index] ? horizontal[index] : `${horizontal[index]} ${vertical[index]}` : value }));

  return prefix === 'rounded' ? [{ property: 'border-radius', value }, ...corners] : corners;
}

/** Expand the CSS corner shorthand into individual corner values. */
export function expandHtmlBorderRadius (value: string): Record<string, string> {
  if (!value.trim()) {
    return {};
  }

  return Object.fromEntries(radiusUtilities('rounded', value).filter(utility => utility.property !== 'border-radius').map(utility => [utility.property, utility.value]));
}

/** Parse the styles expressed by the Tailwind v3 utility class syntax. */
export function parseTailwindV3Utility (token: string, config?: unknown): Utility[] {
  if (!token || hasVariant(token)) {
    return [];
  }
  if (ENUMS[token]) {
    return [ENUMS[token]];
  }
  if (token === 'rounded') {
    return radiusUtilities('rounded', RADII.DEFAULT);
  }
  if (RADIUS_GROUPS[token]) {
    return radiusUtilities(token, RADII.DEFAULT);
  }
  if (token === 'border') {
    return [{ property: 'border-width', value: '1px' }];
  }
  const zIndex = /^z-(.+)$/.exec(token)?.[1];

  if (zIndex) {
    const value = arbitrary(zIndex) ??
      (zIndex === 'auto' || /^-?\d+$/.test(zIndex)
        ? zIndex
        : configured(config, 'zIndex', zIndex));

    return value ? [{ property: 'z-index', value }] : [];
  }
  const constraint = /^(min-w|max-w|min-h|max-h)-(.+)$/.exec(token);

  if (constraint) {
    const [, prefix, suffix] = constraint;
    const property = ({
      'max-h': 'max-height',
      'max-w': 'max-width',
      'min-h': 'min-height',
      'min-w': 'min-width',
    } as Record<string, string>)[prefix];
    const section = property.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
    const value = arbitrary(suffix) ??
      configured(config, section, suffix) ??
      ({ fit: 'fit-content', max: 'max-content', min: 'min-content', none: 'none' }[suffix]) ??
      dimension(suffix, config, property.endsWith('height') ? 'height' : 'width');

    return value ? [{ property, value }] : [];
  }
  const gridColumns = /^grid-cols-(.+)$/.exec(token)?.[1];

  if (gridColumns) {
    const count = Number(gridColumns);
    const value = Number.isInteger(count) && count >= 1 && count <= 12
      ? `repeat(${count}, minmax(0, 1fr))`
      : arbitrary(gridColumns) ?? ({ none: 'none', subgrid: 'subgrid' }[gridColumns]);

    return value ? [{ property: 'grid-template-columns', value }] : [];
  }
  const match = /^(bg|rounded-(?:tl|tr|br|bl|t|r|b|l)|rounded|border|outline|shadow|opacity|overflow|leading|tracking|font|text|aspect|gap|w|h|bottom|left|right|top|p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml)-(.+)$/.exec(token);

  if (!match) {
    return [];
  }
  const [, prefix, suffix] = match;
  const property = (
    {
      w: 'width',
      h: 'height',
      bottom: 'bottom',
      left: 'left',
      right: 'right',
      top: 'top',
    } as Record<string, string>
  )[prefix];

  if (property) {
    const value = dimension(
      suffix,
      config,
      property === 'bottom' || property === 'height' || property === 'top'
        ? 'height'
        : 'width',
    );

    return value ? [{ property, value }] : [];
  }
  if (prefix === 'gap') {
    const value = dimension(suffix, config);

    return value ? [{ property: 'gap', value }] : [];
  }
  if (prefix === 'aspect') {
    const value = arbitrary(suffix) ?? configured(config, 'aspectRatio', suffix);

    return value ? [{ property: 'aspect-ratio', value }] : [];
  }
  if (prefix === 'shadow') {
    const value = arbitrary(suffix) ??
      configured(config, 'boxShadow', suffix) ??
      SHADOWS[suffix];

    return value ? [{ property: 'box-shadow', value }] : [];
  }
  const boxProperties = (
    {
      p: ['padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
      px: ['padding-left', 'padding-right'],
      py: ['padding-top', 'padding-bottom'],
      pt: ['padding-top'],
      pr: ['padding-right'],
      pb: ['padding-bottom'],
      pl: ['padding-left'],
      m: ['margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left'],
      mx: ['margin-left', 'margin-right'],
      my: ['margin-top', 'margin-bottom'],
      mt: ['margin-top'],
      mr: ['margin-right'],
      mb: ['margin-bottom'],
      ml: ['margin-left'],
    } as Record<string, string[]>
  )[prefix];

  if (boxProperties) {
    const value = dimension(suffix, config);

    return value ? boxProperties.map(propertyName => ({ property: propertyName, value })) : [];
  }
  if (prefix === 'bg') {
    const value = color(suffix, config);

    return value ? [{ property: 'background-color', value }] : [];
  }
  if (prefix === 'opacity') {
    const value = arbitrary(suffix) ?? (Number.isFinite(Number(suffix)) ? String(Number(suffix) / 100) : undefined);

    return value ? [{ property: 'opacity', value }] : [];
  }
  if (prefix === 'overflow' && ['auto', 'hidden', 'scroll', 'visible'].includes(suffix)) {
    return [{ property: 'overflow', value: suffix }];
  }
  if (RADIUS_GROUPS[prefix]) {
    const value = arbitrary(suffix) ?? configured(config, 'borderRadius', suffix) ?? RADII[suffix];

    return value ? radiusUtilities(prefix, value) : [];
  }
  if (prefix === 'border') {
    if (['none', 'solid', 'dashed', 'dotted', 'double', 'hidden'].includes(suffix)) {
      return [{ property: 'border-style', value: suffix }];
    }
    if (suffix.startsWith('[color:')) {
      return [{ property: 'border-color', value: arbitrary(suffix) ?? '' }];
    }
    const width =
      arbitrary(suffix) ??
      configured(config, 'borderWidth', suffix) ??
      { '0': '0px', '2': '2px', '4': '4px', '8': '8px' }[suffix];

    if (width) {
      return [{ property: 'border-width', value: width }];
    }
    const value = color(suffix, config);

    return value ? [{ property: 'border-color', value }] : [];
  }
  if (prefix === 'outline') {
    if (['none', 'solid', 'dashed', 'dotted', 'double'].includes(suffix)) {
      return [{ property: 'outline-style', value: suffix }];
    }
    if (suffix.startsWith('[color:')) {
      return [{ property: 'outline-color', value: arbitrary(suffix) ?? '' }];
    }
    const width =
      arbitrary(suffix) ??
      configured(config, 'outlineWidth', suffix) ??
      { '0': '0px', '1': '1px', '2': '2px', '4': '4px', '8': '8px' }[suffix];

    if (width) {
      return [{ property: 'outline-width', value: width }];
    }
    const value = color(suffix, config);

    return value ? [{ property: 'outline-color', value }] : [];
  }
  if (prefix === 'font') {
    const raw = arbitrary(suffix);

    // family: This is an error hint from the early editor; it is retained to facilitate the removal of the hint in the future.
    if (suffix.startsWith('[family-name:') || suffix.startsWith('[family:')) {
      return raw ? [{ property: 'font-family', value: raw }] : [];
    }
    const weight = raw ?? WEIGHTS[suffix];

    if (weight && (/^\d+$/.test(weight) || WEIGHTS[suffix])) {
      return [{ property: 'font-weight', value: weight }];
    }
    const value = configured(config, 'fontFamily', suffix) ?? ({
      sans: 'ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"',
      serif: 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif',
      mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
    } as Record<string, string>)[suffix];

    return value ? [{ property: 'font-family', value }] : [];
  }
  if (prefix === 'text') {
    const raw = arbitrary(suffix);

    if (suffix.startsWith('[color:')) {
      return raw ? [{ property: 'color', value: raw }] : [];
    }
    if (raw && isArbitraryColor(raw)) {
      return [{ property: 'color', value: raw }];
    }
    const size = raw ?? configured(config, 'fontSize', suffix) ?? SIZES[suffix];

    if (size) {
      return [{ property: 'font-size', value: size }];
    }
    const value = color(suffix, config);

    return value ? [{ property: 'color', value }] : [];
  }
  if (prefix === 'leading' || prefix === 'tracking') {
    const property = prefix === 'leading' ? 'line-height' : 'letter-spacing';
    const value =
      arbitrary(suffix) ?? configured(config, prefix === 'leading' ? 'lineHeight' : 'letterSpacing', suffix);

    return value ? [{ property, value }] : [];
  }

  return [];
}

/** Determine the style editing method based on whether the document script contains a Tailwind CDN address. */
export function detectHtmlStyleDialect (document: Document): 'inline' | 'tailwind-v3' {
  return Array.from(document.scripts).some(script =>
    /cdn\.tailwindcss\.com/i.test(script.src || script.textContent || ''),
  )
    ? 'tailwind-v3'
    : 'inline';
}

/** Read the page using Tailwind v3 configuration. */
export function getTailwindV3Config (document: Document): unknown {
  const targetWindow = document.defaultView as (Window & { tailwind?: { config?: unknown } }) | null;

  return targetWindow?.tailwind?.config;
}

function dialect (element: Element, options?: HtmlStyleAuthoringOptions) {
  return options?.dialect && options.dialect !== 'auto'
    ? options.dialect
    : detectHtmlStyleDialect(element.ownerDocument);
}

function readCssomUtilityValue (element: Element, classToken: string, property: string, scope: HtmlStyleReadScope): string | undefined {
  if (hasVariant(classToken)) {
    return undefined;
  }
  const escape = element.ownerDocument.defaultView?.CSS?.escape;
  const escaped = escape ? escape(classToken) : classToken.replace(/([^a-zA-Z0-9_-])/g, '\\$1');

  return scope.readCssomValue(element.ownerDocument, `.${escaped}`, property);
}

/** Find the declaration value and source of an element's specified style. */
export function inspectHtmlAuthoredStyle (
  element: Element,
  property: string,
  options?: HtmlStyleAuthoringOptions,
): HtmlAuthoredStyle | undefined {
  const style = 'style' in element ? (element as HTMLElement).style : undefined;
  const inline = style?.getPropertyValue(property);

  if (inline && contextVariants(options?.context).length === 0) {
    return { property, source: 'inline', value: inline };
  }
  if (dialect(element, options) !== 'tailwind-v3') {
    return undefined;
  }
  const readScope = options?.readScope ?? createHtmlStyleReadScope();

  for (const classToken of Array.from(element.classList).reverse()) {
    const descriptor = splitTailwindClassToken(classToken);

    if (!variantsMatch(descriptor.variants, options?.context)) {
      continue;
    }
    const utility = parseTailwindV3Utility(descriptor.utilityToken, options?.tailwindConfig).find(
      item => item.property === property,
    );

    if (utility) {
      const variantContext = bindingContext(descriptor.variants);

      return {
        ...utility,
        binding: {
          authoredValue: utility.value,
          classToken,
          property,
          utilityToken: descriptor.utilityToken,
          variants: descriptor.variants,
          ...variantContext,
        },
        classToken,
        source: 'tailwind',
      };
    }
    const cssomValue = readCssomUtilityValue(element, descriptor.utilityToken, property, readScope);

    if (cssomValue) {
      const variantContext = bindingContext(descriptor.variants);

      return {
        binding: {
          authoredValue: cssomValue,
          classToken,
          property,
          utilityToken: descriptor.utilityToken,
          variants: descriptor.variants,
          ...variantContext,
        },
        classToken,
        property,
        source: 'tailwind',
        value: cssomValue,
      };
    }
  }

  return undefined;
}

/** Read multiple style declarations and their sources from an element. */
export function inspectHtmlAuthoredStyles (
  element: Element,
  properties: readonly string[],
  options?: HtmlStyleAuthoringOptions,
): Record<string, HtmlAuthoredStyle | undefined> {
  return Object.fromEntries(
    properties.map(property => [property, inspectHtmlAuthoredStyle(element, property, options)]),
  );
}

function generatedClass (property: string, value: string): string | undefined {
  const exact = Object.entries(ENUMS).find(
    ([, utility]) => utility.property === property && utility.value === value,
  )?.[0];

  if (exact) {
    return exact;
  }
  if ((property === 'border-style' || property === 'outline-style') &&
    ['none', 'solid', 'dashed', 'dotted', 'double', ...(property === 'border-style' ? ['hidden'] : [])].includes(value.trim())) {
    return `${property === 'border-style' ? 'border' : 'outline'}-${value.trim()}`;
  }
  if (property === 'grid-template-columns') {
    const normalized = value.trim();

    if (normalized === 'none' || normalized === 'subgrid') {
      return `grid-cols-${normalized}`;
    }
    const count = /^repeat\(\s*(\d+)\s*,\s*minmax\(\s*0(?:px)?\s*,\s*1fr\s*\)\s*\)$/.exec(normalized)?.[1];

    if (count && Number(count) >= 1 && Number(count) <= 12) {
      return `grid-cols-${count}`;
    }
  }
  if (property === 'z-index') {
    const normalized = value.trim();

    if (normalized === 'auto') {
      return 'z-auto';
    }
    if (['0', '10', '20', '30', '40', '50'].includes(normalized)) {
      return `z-${normalized}`;
    }
  }
  if (property === 'opacity') {
    const percentage = Number(value) * 100;

    if (
      Number.isInteger(percentage) &&
      [0, 5, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 95, 100].includes(
        percentage,
      )
    ) {
      return `opacity-${percentage}`;
    }
  }
  if (property === 'border-width') {
    const width = /^(0|1|2|4|8)(?:px)?$/.exec(value.trim())?.[1];

    if (width) {
      return width === '1' ? 'border' : `border-${width}`;
    }
  }
  if (property === 'outline-width') {
    const width = /^(0|1|2|4|8)(?:px)?$/.exec(value.trim())?.[1];

    if (width) {
      return `outline-${width}`;
    }
  }
  const prefix = PREFIX_BY_PROPERTY[property];

  if (prefix === undefined || !prefix || /[\n\r<>"']/.test(value)) {
    return undefined;
  }
  const hint =
    (
      {
        'border-color': 'color:',
        'border-width': 'length:',
        color: 'color:',
        'font-family': 'family-name:',
        'font-size': 'length:',
        'outline-color': 'color:',
        'outline-width': 'length:',
      } as Record<string, string>
    )[property] ?? '';

  return `${prefix}-[${hint}${value.trim().replaceAll(' ', '_')}]`;
}

function conflictProperties (property: string): Set<string> {
  if (property === 'border-radius') {
    return new Set(['border-radius', ...RADIUS_CORNERS]);
  }
  if (property === 'padding') {
    return new Set(['padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left']);
  }
  if (property === 'margin') {
    return new Set(['margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left']);
  }

  return new Set([property]);
}

function tokenControlsProperty (token: string, property: string, config: unknown): boolean {
  const conflicts = conflictProperties(property);

  return parseTailwindV3Utility(token, config).some(utility => conflicts.has(utility.property));
}

/** Update the target Tailwind v3 tool class while preserving other class names. */
export function rewriteTailwindV3ClassName (
  className: string,
  property: string,
  value: string,
  config?: unknown,
  context?: TailwindAuthoringContext,
): string {
  const originalTokens = className.split(/\s+/).filter(Boolean);
  const tokens = originalTokens
    .filter(token => {
      const descriptor = splitTailwindClassToken(token);

      return !(
        variantsMatch(descriptor.variants, context) &&
        tokenControlsProperty(descriptor.utilityToken, property, config)
      );
    });
  const spacingSide = /^(padding|margin)-(top|right|bottom|left)$/.exec(property);

  if (spacingSide) {
    for (const side of ['top', 'right', 'bottom', 'left']) {
      const sideProperty = `${spacingSide[1]}-${side}`;

      if (sideProperty === property || tokens.some(token => {
        const descriptor = splitTailwindClassToken(token);

        return variantsMatch(descriptor.variants, context) && tokenControlsProperty(descriptor.utilityToken, sideProperty, config);
      })) {
        continue;
      }
      const source = [...originalTokens].reverse().map(splitTailwindClassToken).find(descriptor =>
        variantsMatch(descriptor.variants, context) && tokenControlsProperty(descriptor.utilityToken, sideProperty, config));
      const suffix = source && /^(?:p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml)-(.+)$/.exec(source.utilityToken)?.[1];

      if (suffix) {
        tokens.push(withContextVariants(`${spacingSide[1] === 'padding' ? 'p' : 'm'}${side[0]}-${suffix}`, context));
      }
    }
  }
  if (RADIUS_CORNERS.includes(property)) {
    for (const corner of RADIUS_CORNERS) {
      if (corner === property || tokens.some(token => {
        const descriptor = splitTailwindClassToken(token);

        return variantsMatch(descriptor.variants, context) && tokenControlsProperty(descriptor.utilityToken, corner, config);
      })) {
        continue;
      }
      const source = [...originalTokens].reverse().map(splitTailwindClassToken).find(descriptor => variantsMatch(descriptor.variants, context) && tokenControlsProperty(descriptor.utilityToken, corner, config));
      const binding = source && parseTailwindV3Utility(source.utilityToken, config).find(utility => utility.property === corner);

      if (!binding) {
        continue;
      }
      const suffix = (/^rounded(?:-(?:tl|tr|br|bl|t|r|b|l))?(?:-(.+))?$/.exec(source?.utilityToken))?.[1];
      const candidate = suffix && !suffix.startsWith('[') ? `${PREFIX_BY_PROPERTY[corner]}-${suffix}` : undefined;
      const utility = candidate && parseTailwindV3Utility(candidate, config).find(item => item.property === corner)?.value === binding.value ? candidate : generatedClass(corner, binding.value);

      if (utility) {
        tokens.push(withContextVariants(utility, context));
      }
    }
  }
  const generated = value ? generatedClass(property, value) : undefined;
  const next = generated ? withContextVariants(generated, context) : undefined;

  if (next) {
    tokens.push(next);
  }

  return tokens.join(' ');
}

/** Compare two sets of Tailwind v3 class names to calculate the necessary additions or deletions of utility classes. */
export function diffTailwindV3ClassName (
  before: string,
  after: string,
  options: TailwindClassDiffOptions = {},
): TailwindClassDiff {
  const ignoredTokens = new Set(options.ignoredTokens);
  const keep = (token: string) => token.length > 0 && !ignoredTokens.has(token);
  const beforeTokens = before.split(/\s+/).filter(keep);
  const afterTokens = after.split(/\s+/).filter(keep);
  const beforeSet = new Set(beforeTokens);
  const afterSet = new Set(afterTokens);

  return {
    added: afterTokens.filter(token => !beforeSet.has(token)),
    after: afterTokens.join(' '),
    before: beforeTokens.join(' '),
    removed: beforeTokens.filter(token => !afterSet.has(token)),
  };
}

function configuredEntries (config: unknown, section: string): [string, string][] {
  const theme = record(record(config)?.theme);
  const merged = {
    ...(record(theme?.[section]) ?? {}),
    ...(record(record(theme?.extend)?.[section]) ?? {}),
  };

  return Object.entries(merged).flatMap(([token, rawValue]) => {
    const value = configuredValue(rawValue, section);

    return value ? [[token, value] as [string, string]] : [];
  });
}

/** List available tokens for the specified style in Tailwind v3. */
export function getTailwindV3TokenCandidates (
  property: string,
  config?: unknown,
  context?: TailwindAuthoringContext,
): TailwindTokenCandidate[] {
  const mapping = (
    {
      'background-color': ['colors', 'bg'],
      'aspect-ratio': ['aspectRatio', 'aspect'],
      'border-color': ['colors', 'border'],
      'border-radius': ['borderRadius', 'rounded'],
      'border-top-left-radius': ['borderRadius', 'rounded-tl'],
      'border-top-right-radius': ['borderRadius', 'rounded-tr'],
      'border-bottom-right-radius': ['borderRadius', 'rounded-br'],
      'border-bottom-left-radius': ['borderRadius', 'rounded-bl'],
      'box-shadow': ['boxShadow', 'shadow'],
      color: ['colors', 'text'],
      'font-family': ['fontFamily', 'font'],
      'font-size': ['fontSize', 'text'],
      gap: ['spacing', 'gap'],
      bottom: ['spacing', 'bottom'],
      height: ['spacing', 'h'],
      'letter-spacing': ['letterSpacing', 'tracking'],
      left: ['spacing', 'left'],
      'line-height': ['lineHeight', 'leading'],
      margin: ['spacing', 'm'],
      'margin-bottom': ['spacing', 'mb'],
      'margin-left': ['spacing', 'ml'],
      'margin-right': ['spacing', 'mr'],
      'margin-top': ['spacing', 'mt'],
      'max-height': ['maxHeight', 'max-h'],
      'max-width': ['maxWidth', 'max-w'],
      'min-height': ['minHeight', 'min-h'],
      'min-width': ['minWidth', 'min-w'],
      padding: ['spacing', 'p'],
      'padding-bottom': ['spacing', 'pb'],
      'padding-left': ['spacing', 'pl'],
      'padding-right': ['spacing', 'pr'],
      'padding-top': ['spacing', 'pt'],
      right: ['spacing', 'right'],
      top: ['spacing', 'top'],
      width: ['spacing', 'w'],
      'z-index': ['zIndex', 'z'],
    } as Record<string, [string, string]>
  )[property];

  if (!mapping) {
    return [];
  }
  const [section, prefix] = mapping;

  return configuredEntries(config, section).map(([token, value]) => ({
    classToken: withContextVariants(`${prefix}-${token}`, context),
    token,
    value,
  }));
}

/** Write the element style and return the modified information that can be restored. */
export function setHtmlAuthoredStyle (
  element: HtmlStyleElement,
  property: string,
  value: string,
  options?: HtmlStyleAuthoringOptions,
): HtmlStyleMutation {
  const before = inspectHtmlAuthoredStyle(element, property, options);
  const mutation: HtmlStyleMutation = {
    before,
    beforeClass: element.getAttribute('class'),
    beforeStyle: element.getAttribute('style'),
    property,
    source: options?.tailwindClassToken ? 'tailwind' : options?.source ?? before?.source ?? (dialect(element, options) === 'tailwind-v3' ? 'tailwind' : 'inline'),
  };

  if (mutation.source === 'tailwind') {
    const next = value ? generatedClass(property, value) : undefined;

    if (next || options?.tailwindClassToken || !value) {
      let className = rewriteTailwindV3ClassName(
        element.getAttribute('class') ?? '',
        property,
        options?.tailwindClassToken ? '' : value,
        options?.tailwindConfig,
        options?.context,
      );

      if (options?.tailwindClassToken) {
        element.style.removeProperty(property);
        if(!element.getAttribute('style')) {
          element.removeAttribute('style');
        }
        className = [...className.split(/\s+/).filter(Boolean), options.tailwindClassToken].join(' ');
      }
      if (className) {
        element.setAttribute('class', className);
      } else {
        element.removeAttribute('class');
      }

      return mutation;
    }
    mutation.source = 'inline';
  }
  if (value) {
    element.style.setProperty(property, value);
  } else {
    element.style.removeProperty(property);
  }
  if (!element.getAttribute('style')) {
    element.removeAttribute('style');
  }

  return mutation;
}

/** Restore the element's style using the recorded modification information. */
export function restoreHtmlStyleMutation (
  element: HtmlStyleElement,
  mutation: HtmlStyleMutation,
  options?: HtmlStyleAuthoringOptions,
): void {
  if(mutation.before?.source!=='tailwind'){
    const original=(mutation.beforeClass??'').split(/\s+/).filter(Boolean);
    const belongs=(token:string)=>{
      const descriptor=splitTailwindClassToken(token);

return variantsMatch(descriptor.variants,options?.context)&&tokenControlsProperty(descriptor.utilityToken,mutation.property,options?.tailwindConfig);
    };
    const tokens=[...(element.getAttribute('class')??'').split(/\s+/).filter(token=>token&&!belongs(token)),...original.filter(belongs)];

    if(tokens.length) {
      element.setAttribute('class',[...new Set(tokens)].join(' '));
    } else {
      element.removeAttribute('class');
    }
  }
  if (mutation.property === 'border-radius') {
    const source = mutation.before?.source ?? mutation.source;

    if (source === 'tailwind') {
      const current = rewriteTailwindV3ClassName(element.getAttribute('class') ?? '', 'border-radius', '', options?.tailwindConfig, options?.context);
      const original = (mutation.beforeClass ?? '').split(/\s+/).filter(token => {
        const descriptor = splitTailwindClassToken(token);

        return variantsMatch(descriptor.variants, options?.context) && tokenControlsProperty(descriptor.utilityToken, 'border-radius', options?.tailwindConfig);
      });
      const restored = [current, ...original].filter(Boolean).join(' ');

      if (restored) {
        element.setAttribute('class', restored);
      } else {
        element.removeAttribute('class');
      }
    } else {
      const snapshot = element.ownerDocument.createElement('div').style;

      snapshot.cssText = mutation.beforeStyle ?? '';
      for (const property of ['border-radius', ...RADIUS_CORNERS]) {
        element.style.removeProperty(property);
      }
      for (const property of ['border-radius', ...RADIUS_CORNERS]) {
        const value = snapshot.getPropertyValue(property);

        if (value) {
          element.style.setProperty(property, value, snapshot.getPropertyPriority(property));
        }
      }
      if (!element.getAttribute('style')) {
        element.removeAttribute('style');
      }
    }

    return;
  }
  setHtmlAuthoredStyle(element, mutation.property, mutation.before?.value ?? '', {
    ...options,
    tailwindClassToken: RADIUS_CORNERS.includes(mutation.property) && mutation.before?.classToken && parseTailwindV3Utility(splitTailwindClassToken(mutation.before.classToken).utilityToken, options?.tailwindConfig).length > 1 ? undefined : mutation.before?.classToken,
    source: mutation.before?.source ?? mutation.source,
  });
  if(mutation.before?.source==='inline'){
    const snapshot=element.ownerDocument.createElement('div').style;

    snapshot.cssText=mutation.beforeStyle??'';
    const priority=snapshot.getPropertyPriority(mutation.property);

    if(priority) {
      element.style.setProperty(mutation.property,mutation.before.value,priority);
    }
  }
}
