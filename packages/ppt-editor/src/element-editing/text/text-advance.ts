import { PPTElementEditError } from '../../types';

const DRAWINGML_TRACKING_MIN = -400_000;
const DRAWINGML_TRACKING_MAX = 400_000;
const FONT_PX_TO_HUNDREDTHS_PT = 75;
const EMOJI_BASE_MIN = 0x2600;
const EMOJI_BASE_MAX = 0x27bf;
const EMOJI_SUPPLEMENTARY_MIN = 0x1f000;
const EMOJI_SUPPLEMENTARY_MAX = 0x1faff;
const REGIONAL_INDICATOR_MIN = 0x1f1e6;
const REGIONAL_INDICATOR_MAX = 0x1f1ff;
const BOLD_WEIGHTS = new Set(['bold', '600', '700', '800', '900']);

const SCRIPT_RANGES: ReadonlyArray<readonly [string, number, number]> = [
  ['DEVANAGARI', 0x0900, 0x097f],
  ['BENGALI', 0x0980, 0x09ff],
  ['GURMUKHI', 0x0a00, 0x0a7f],
  ['GUJARATI', 0x0a80, 0x0aff],
  ['ORIYA', 0x0b00, 0x0b7f],
  ['TAMIL', 0x0b80, 0x0bff],
  ['TELUGU', 0x0c00, 0x0c7f],
  ['KANNADA', 0x0c80, 0x0cff],
  ['MALAYALAM', 0x0d00, 0x0d7f],
  ['SINHALA', 0x0d80, 0x0dff],
  ['TIBETAN', 0x0f00, 0x0fff],
  ['MYANMAR', 0x1000, 0x109f],
  ['KHMER', 0x1780, 0x17ff],
  ['BALINESE', 0x1b00, 0x1b7f],
  ['SUNDANESE', 0x1b80, 0x1bbf],
  ['JAVANESE', 0xa980, 0xa9df],
];

const VIRAMA_SCRIPTS: Readonly<Record<number, string>> = {
  0x094d: 'DEVANAGARI',
  0x09cd: 'BENGALI',
  0x0a4d: 'GURMUKHI',
  0x0acd: 'GUJARATI',
  0x0b4d: 'ORIYA',
  0x0bcd: 'TAMIL',
  0x0c4d: 'TELUGU',
  0x0ccd: 'KANNADA',
  0x0d4d: 'MALAYALAM',
  0x0dca: 'SINHALA',
  0x0f84: 'TIBETAN',
  0x1039: 'MYANMAR',
  0x103a: 'MYANMAR',
  0x17d2: 'KHMER',
  0x1b44: 'BALINESE',
  0x1baa: 'SUNDANESE',
  0x1bab: 'SUNDANESE',
  0xa9c0: 'JAVANESE',
};

type TextRunInput = {
  letterSpacing: number;
  text: string;
};

function roundHalfEven(value: number): number {
  const floor = Math.floor(value);
  const fraction = value - floor;

  if (Math.abs(fraction - 0.5) < 1e-9) {
    return floor % 2 === 0 ? floor : floor + 1;
  }

  return Math.round(value);
}

/** DrawingML stores tracking in hundredths of a point. */
export function drawingmlLetterSpacing(valuePx: number): number {
  if (!Number.isFinite(valuePx)) {
    throw new PPTElementEditError('VALUE', '字间距必须是有限数值');
  }
  const spacing = roundHalfEven(valuePx * FONT_PX_TO_HUNDREDTHS_PT);

  if (spacing < DRAWINGML_TRACKING_MIN || spacing > DRAWINGML_TRACKING_MAX) {
    throw new PPTElementEditError(
      'VALUE',
      `字间距换算后超出 DrawingML 范围 ${DRAWINGML_TRACKING_MIN}..${DRAWINGML_TRACKING_MAX}`,
    );
  }

  return spacing;
}

/** DrawingML rounds font size to one tenth of a point before export. */
export function drawingmlFontSize(valuePx: number): number {
  if (!Number.isFinite(valuePx) || valuePx <= 0) {
    throw new PPTElementEditError('VALUE', '字号必须是有限正数');
  }

  return roundHalfEven((valuePx * FONT_PX_TO_HUNDREDTHS_PT) / 10) * 10;
}

function isMark(character: string): boolean {
  return /^\p{Mark}$/u.test(character);
}

function isLetter(character: string): boolean {
  return /^\p{Letter}$/u.test(character);
}

function isRegionalIndicator(character: string): boolean {
  const codePoint = character.codePointAt(0) ?? 0;

  return codePoint >= REGIONAL_INDICATOR_MIN && codePoint <= REGIONAL_INDICATOR_MAX;
}

function isEmojiBase(character: string): boolean {
  const codePoint = character.codePointAt(0) ?? 0;

  return (
    (codePoint >= EMOJI_BASE_MIN && codePoint <= EMOJI_BASE_MAX) ||
    (codePoint >= EMOJI_SUPPLEMENTARY_MIN && codePoint <= EMOJI_SUPPLEMENTARY_MAX)
  );
}

function scriptOf(character: string): string | undefined {
  const codePoint = character.codePointAt(0) ?? 0;
  const range = SCRIPT_RANGES.find(([, start, end]) => codePoint >= start && codePoint <= end);

  return range?.[0];
}

function viramaScript(cluster: string, character: string): string | undefined {
  const script = VIRAMA_SCRIPTS[character.codePointAt(0) ?? 0];

  if (!script) {
    return undefined;
  }
  const clusterCharacters = Array.from(cluster);

  for (let index = clusterCharacters.length - 1; index >= 0; index--) {
    const candidate = clusterCharacters[index];

    if (isLetter(candidate)) {
      return scriptOf(candidate) === script ? script : undefined;
    }
  }

  return undefined;
}

function isGraphemeExtend(character: string): boolean {
  const codePoint = character.codePointAt(0) ?? 0;

  return (
    isMark(character) ||
    (codePoint >= 0xfe00 && codePoint <= 0xfe0f) ||
    (codePoint >= 0xe0100 && codePoint <= 0xe01ef) ||
    (codePoint >= 0x1f3fb && codePoint <= 0x1f3ff) ||
    (codePoint >= 0xe0020 && codePoint <= 0xe007f)
  );
}

/**
 * Use the exporter's cluster boundaries when validating letter spacing for
 * emoji, variation selectors, and virama joins.
 */
export function splitProjectTextClusters(text: string): string[] {
  const clusters: string[] = [];
  let activeVirama: string | undefined;
  let emojiJoin = false;

  for (const character of Array.from(text)) {
    if (!clusters.length) {
      clusters.push(character);
      continue;
    }
    const index = clusters.length - 1;
    const cluster = clusters[index];
    const previous = Array.from(cluster).pop() ?? '';

    if (character === '\n' && previous === '\r') {
      clusters[index] += character;
      activeVirama = undefined;
      emojiJoin = false;
    } else if (isGraphemeExtend(character)) {
      activeVirama = viramaScript(cluster, character) ?? activeVirama;
      clusters[index] += character;
    } else if (character === '\u200d') {
      clusters[index] += character;
      emojiJoin = Array.from(cluster).some(isEmojiBase);
    } else if (character === '\u200c') {
      clusters[index] += character;
      activeVirama = undefined;
      emojiJoin = false;
    } else if (activeVirama && isLetter(character) && scriptOf(character) === activeVirama) {
      clusters[index] += character;
      activeVirama = undefined;
      emojiJoin = false;
    } else if (emojiJoin && isEmojiBase(character)) {
      clusters[index] += character;
      emojiJoin = false;
    } else if (Array.from(cluster).length === 1 && isRegionalIndicator(cluster) && isRegionalIndicator(character)) {
      clusters[index] += character;
    } else {
      clusters.push(character);
      activeVirama = undefined;
      emojiJoin = false;
    }
  }

  return clusters;
}

function isHalfWidthEastAsian(character: string): boolean {
  const codePoint = character.codePointAt(0) ?? 0;

  return (codePoint >= 0xff61 && codePoint <= 0xffdc) || (codePoint >= 0xffe8 && codePoint <= 0xffee);
}

function isCjk(character: string): boolean {
  const codePoint = character.codePointAt(0) ?? 0;

  return (
    (codePoint >= 0x2e80 && codePoint <= 0x2fff) ||
    (codePoint >= 0x3000 && codePoint <= 0x303f) ||
    (codePoint >= 0x3040 && codePoint <= 0x30ff) ||
    (codePoint >= 0x3100 && codePoint <= 0x312f) ||
    (codePoint >= 0x3130 && codePoint <= 0x318f) ||
    (codePoint >= 0x31a0 && codePoint <= 0x31ef) ||
    (codePoint >= 0x3400 && codePoint <= 0x4dbf) ||
    (codePoint >= 0x4e00 && codePoint <= 0x9fff) ||
    (codePoint >= 0xac00 && codePoint <= 0xd7af) ||
    (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
    (codePoint >= 0xff00 && codePoint <= 0xffef) ||
    (codePoint >= 0x20000 && codePoint <= 0x2fa1f)
  );
}

function characterWidth(character: string, fontSize: number): number {
  if (isHalfWidthEastAsian(character)) {
    return fontSize * 0.5;
  }
  if (isCjk(character)) {
    return fontSize;
  }
  if (character === ' ') {
    return fontSize * 0.3;
  }
  if ('mMwWOQ%'.includes(character)) {
    return fontSize * 0.75;
  }
  if ('iIlj!|'.includes(character)) {
    return fontSize * 0.3;
  }
  if (/^\d$/.test(character)) {
    return fontSize * 0.55;
  }

  return fontSize * 0.55;
}

function clusterWidth(cluster: string, fontSize: number): number {
  const bases = Array.from(cluster).filter(
    character => character !== '\u200c' && character !== '\u200d' && !isGraphemeExtend(character),
  );

  if (!bases.length) {
    return fontSize * 0.55;
  }
  if ((bases.length > 1 && bases.every(isRegionalIndicator)) || cluster.includes('\u20e3') || bases.some(isEmojiBase)) {
    return fontSize;
  }

  return Math.max(...bases.map(character => characterWidth(character, fontSize)));
}

export function estimateTextClusterWidths(text: string, fontSize: number, fontWeight = '400'): number[] {
  if (!Number.isFinite(fontSize) || fontSize <= 0) {
    throw new PPTElementEditError('VALUE', '字号必须是有限正数');
  }
  const clusters = splitProjectTextClusters(text);
  const widths = clusters.map(cluster => clusterWidth(cluster, fontSize));

  return BOLD_WEIGHTS.has(String(fontWeight).trim())
    ? widths.map((width, index) => (Array.from(clusters[index]).some(isCjk) ? width : width * 1.05))
    : widths;
}

/** Estimate the exact advance implied by the font size and tracking emitted to DrawingML. */
export function estimateTextRunAdvance(run: TextRunInput & { fontSize: number; fontWeight?: string }): number {
  if (!Number.isFinite(run.fontSize) || run.fontSize <= 0) {
    throw new PPTElementEditError('VALUE', '字号必须是有限正数');
  }
  if (!Number.isFinite(run.letterSpacing)) {
    throw new PPTElementEditError('VALUE', '字间距必须是有限数值');
  }
  const transportedFontPx = drawingmlFontSize(run.fontSize) / FONT_PX_TO_HUNDREDTHS_PT;
  const trackedPx = drawingmlLetterSpacing(run.letterSpacing) / FONT_PX_TO_HUNDREDTHS_PT;
  const widths = estimateTextClusterWidths(run.text, transportedFontPx, run.fontWeight);

  return widths.reduce((sum, width) => sum + width, 0) + trackedPx * Math.max(widths.length - 1, 0);
}

function styleValue(element: Element, property: string): string {
  const view = element.ownerDocument.defaultView;
  const computed = view?.getComputedStyle(element).getPropertyValue(property);

  if (computed && computed !== 'normal' && computed !== 'medium') {
    return computed;
  }
  let current: Element | null = element;

  while (current) {
    const inline = (current as SVGElement).style?.getPropertyValue(property);
    const attribute = current.getAttribute(property);

    if (inline) {
      return inline;
    }
    if (attribute) {
      return attribute;
    }
    current = current.parentElement;
  }

  return '';
}

function localScale(element: Element): { x: number; y: number } {
  const graphic = element as SVGGraphicsElement & {
    getCTM?: () => DOMMatrix | null;
  };
  const root = (element as SVGElement).ownerSVGElement;
  const rootGraphic = root as (SVGElement & { getCTM?: () => DOMMatrix | null }) | null;

  try {
    const matrix = graphic.getCTM?.();
    const rootMatrix = rootGraphic?.getCTM?.();

    if (!matrix || !rootMatrix) {
      return { x: 1, y: 1 };
    }
    const determinant = rootMatrix.a * rootMatrix.d - rootMatrix.b * rootMatrix.c;

    if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) {
      return { x: 1, y: 1 };
    }
    const inverseRoot = [
      rootMatrix.d / determinant,
      -rootMatrix.b / determinant,
      -rootMatrix.c / determinant,
      rootMatrix.a / determinant,
      (rootMatrix.c * rootMatrix.f - rootMatrix.d * rootMatrix.e) / determinant,
      (rootMatrix.b * rootMatrix.e - rootMatrix.a * rootMatrix.f) / determinant,
    ] as const;
    const [a, b, c, d] = [
      inverseRoot[0] * matrix.a + inverseRoot[2] * matrix.b,
      inverseRoot[1] * matrix.a + inverseRoot[3] * matrix.b,
      inverseRoot[0] * matrix.c + inverseRoot[2] * matrix.d,
      inverseRoot[1] * matrix.c + inverseRoot[3] * matrix.d,
    ] as const;
    const x = Math.hypot(a, b);
    const y = Math.hypot(c, d);

    return {
      x: Number.isFinite(x) && x > 0 ? x : 1,
      y: Number.isFinite(y) && y > 0 ? y : 1,
    };
  } catch {
    return { x: 1, y: 1 };
  }
}

function advanceText(element: Element, content = element.textContent ?? ''): string {
  const text = content.replace(/[\t\r\n]/g, ' ');
  const preserve = styleValue(element, 'xml:space').trim() === 'preserve';

  return preserve ? text : text.replace(/ +/g, ' ').trim();
}

/** Read the available line and word spacing limits for the target element, in local pixels, including boundary values. */
export function getPPTLetterSpacingLimits(
  targets: readonly Element[],
  options: { fontSize?: number; text?: string } = {},
): { min: number; max: number } {
  let max = Math.floor(DRAWINGML_TRACKING_MAX * 100 / FONT_PX_TO_HUNDREDTHS_PT);
  let magnitude = max;

  for (const target of new Set(targets)) {
    const scale = localScale(target);
    const size = options.fontSize ?? (Number.parseFloat(styleValue(target, 'font-size')) || 16);
    const transported = drawingmlFontSize(size * scale.y) / FONT_PX_TO_HUNDREDTHS_PT;
    // Use regular weight so a subsequent toggle out of bold stays exportable.
    const widths = estimateTextClusterWidths(advanceText(target, options.text), transported);
    const width = widths.reduce((sum, current) => sum + current, 0);

    max = Math.min(max, Math.floor(DRAWINGML_TRACKING_MAX * 100 / (FONT_PX_TO_HUNDREDTHS_PT * scale.x)));
    // Half an em also bounds a single cluster, where no gap exists to measure yet.
    let upper = Math.min(magnitude, max, Math.floor(size * 50));
    let lower = 0;

    while (lower < upper) {
      const middle = Math.ceil((lower + upper) / 2);
      const tracking = drawingmlLetterSpacing(middle / 100 * scale.x) / FONT_PX_TO_HUNDREDTHS_PT;

      if (widths.length < 2 || width - tracking * (widths.length - 1) > 1e-8) {
        lower = middle;
      } else {
        upper = middle - 1;
      }
    }
    magnitude = lower;
  }

  return { min: -magnitude / 100, max: max / 100 };
}

/** Reclamp letter spacing after edits so merging text runs cannot make the total advance negative. */
export function normalizePPTTextSpacing(root: Element, beforeWrite?: () => void): void {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const limits = new Map<Element, number>();

  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const target = node.parentElement;

    if (!target || !node.data.trim()) {continue;}
    const spacing = Number.parseFloat(styleValue(target, 'letter-spacing'));

    if (!(spacing < 0)) {continue;}
    const { min } = getPPTLetterSpacingLimits([target], { text: node.data });

    if (spacing < min) {limits.set(target, Math.max(min, limits.get(target) ?? -Infinity));}
  }
  if (limits.size) {beforeWrite?.();}
  for (const [target, min] of limits) {
    const style = (target as SVGElement).style;
    const inline = style?.getPropertyValue('letter-spacing');

    if (inline) {
      style.setProperty('letter-spacing', `${min}px`, style.getPropertyPriority('letter-spacing'));
    }
    if (!inline || target.hasAttribute('letter-spacing')) {
      target.setAttribute('letter-spacing', `${min}px`);
    }
  }
}

/** Reject negative tracking when the run emitted to DrawingML loses all advance. */
export function assertPositiveTextAdvances(targets: readonly Element[]): void {
  for (const target of new Set(targets)) {
    const text = advanceText(target);

    if (splitProjectTextClusters(text).length < 2) {
      continue;
    }
    const spacing = Number.parseFloat(styleValue(target, 'letter-spacing')) || 0;

    if (spacing >= 0) {
      continue;
    }
    const scale = localScale(target);
    const fontSize = (Number.parseFloat(styleValue(target, 'font-size')) || 16) * scale.y;
    const advance = estimateTextRunAdvance({
      text,
      fontSize,
      fontWeight: styleValue(target, 'font-weight') || '400',
      letterSpacing: spacing * scale.x,
    });

    if (advance <= 0) {
      throw new PPTElementEditError('VALUE', `负字距使导出文字推进量小于等于零（${advance.toFixed(2)}px）`);
    }
  }
}
