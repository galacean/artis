import { PPTElementEditError } from '../../types';
import { assertEditable, readOnlyReason, restoreAttributes } from '../svg-elements';
import {
  analyzeSvgTextLayout,
  classifierFontSizeOf,
  computeLineLayoutSignature,
  decideLineLayout,
  effectiveFontSize,
  formatSvgNumber,
  structuralMatchesSignature,
} from './svg-text-layout';
import type { SvgTextLayout } from './svg-text-layout';

/**
 * Line height supports multiples, px, em, and percentages. Adjusting the baseline line height by adding to the baseline line height change.
 * reserve extra space between segments.
 * Line-height metadata in <text> records the input unit and is written/undone together with dy.
 * Read the actual dy value when the signature is invalid or the version is unknown, preserving the original metadata.
 */

export const LINE_HEIGHT_META_ATTR = 'data-ppt-editor-line-height';
const META_UNITS = ['ratio', 'px', 'percent', 'em', 'rem'] as const;
/** Multiplier/percentage/em line spacing follows the effective font size; px always uses absolute SVG units. */
const RELATIVE_META_UNITS = new Set(['ratio', 'percent', 'em']);
const unsupported = '当前文字布局暂不支持调整行高';

type LineHeightUnit = (typeof META_UNITS)[number];
type LineHeightInput = { unit: LineHeightUnit; value: number };
type LineHeightMetadata = LineHeightInput & { layoutSignature: string };

const INPUT_RE = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(px|em|%)?$/i;

function parseInput(value: string | number | null): LineHeightInput | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  const raw = typeof value === 'number' ? String(value) : value.trim();

  if (raw === '') {
    return undefined;
  }
  const match = INPUT_RE.exec(raw);

  if (!match) {
    return undefined;
  }
  const number = Number.parseFloat(match[1]);

  if (!Number.isFinite(number)) {
    return undefined;
  }
  const suffix = (match[2] ?? '').toLowerCase();

  return {
    unit: suffix === 'px' ? 'px' : suffix === 'em' ? 'em' : suffix === '%' ? 'percent' : 'ratio',
    value: number,
  };
}

function targetBase(input: LineHeightInput, fontSize: number): number | undefined {
  const { unit, value } = input;

  switch (unit) {
    case 'px':
      return value;
    case 'ratio':
    case 'em':
      return fontSize * value;
    case 'percent':
      return (fontSize * value) / 100;
    default:
      return undefined;
  }
}

function formatLineHeightInput(input: LineHeightInput): string {
  switch (input.unit) {
    case 'ratio':
      return String(input.value);
    case 'px':
      return `${input.value}px`;
    case 'percent':
      return `${input.value}%`;
    case 'em':
      return `${input.value}em`;
    default:
      return `${input.value}rem`;
  }
}

/** Read and parse metadata; return null if version, unit, or value is illegal (do not delete, do not rewrite the attribute). */
function readMetadata(owner: Element): LineHeightMetadata | null {
  const raw = owner.getAttribute(LINE_HEIGHT_META_ATTR);

  if (raw === null) {
    return null;
  }
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return null;
  }
  const record = parsed as Record<string, unknown>;

  if (record.version !== 1) {
    return null;
  }
  const lineHeight = record.lineHeight;

  if (typeof lineHeight !== 'object' || lineHeight === null) {
    return null;
  }
  const { unit, value } = lineHeight as Record<string, unknown>;

  if (typeof unit !== 'string' || !META_UNITS.includes(unit as LineHeightUnit)) {
    return null;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return null;
  }

  return { unit: unit as LineHeightUnit, value, layoutSignature: String(record.layoutSignature ?? '') };
}

/** Are metadata values consistent with the current DOM layout (version, number, signature)? */
function metadataMatches(metadata: LineHeightMetadata, layout: SvgTextLayout): boolean {
  if (metadata.layoutSignature === '') {
    return false;
  }

  return computeLineLayoutSignature(layout) === metadata.layoutSignature;
}

export function lineHeightTargets(element: Element): Element[] {
  if (element.localName !== 'text') {
    return [];
  }
  const layout = analyzeSvgTextLayout(element);

  if (!layout) {
    return [];
  }

  return [
    element,
    ...layout.lines.map(line => line.starter).filter((starter): starter is Element => starter !== null),
  ];
}

export function inspectLineHeight(element: Element): {
  value: string | null;
  mixed?: boolean;
  disabledReason?: string;
} {
  const reason = readOnlyReason(element);

  if (reason !== undefined) {
    return { value: null, disabledReason: reason };
  }
  const layout = analyzeSvgTextLayout(element);

  if (!layout) {
    return { value: null, disabledReason: unsupported };
  }

  return inspectLayout(element, layout);
}

/** The multilineText module has an old entry point that is not parseable. */
export function inspectLineHeightLayout(element: Element): {
  value: string | null;
  disabledReason?: string;
} {
  const layout = analyzeSvgTextLayout(element);

  if (!layout) {
    return { value: null, disabledReason: unsupported };
  }

  return inspectLayout(element, layout);
}

function inspectLayout(element: Element, layout: SvgTextLayout): { value: string | null; disabledReason?: string } {
  const metadata = readMetadata(element);

  // Display priority: Metadata containing unit intent for valid signatures → Actual px spacing → Not set.
  // The rem root-font-size rule is unverified; do not display it on read, and fall back to actual dy.
  if (metadata && metadata.unit !== 'rem' && metadataMatches(metadata, layout)) {
    return { value: formatLineHeightInput(metadata) };
  }
  if (layout.baseLineHeight !== null) {
    return { value: `${formatSvgNumber(layout.baseLineHeight)}px` };
  }

  return { value: null };
}

interface LineHeightWrite {
  starterDys: { starter: Element; dy: number }[];
}

/** Calculate the write plan; throw exceptions on any validation failure and do not touch the DOM. */
function planLineHeightWrite(owner: Element, layout: SvgTextLayout, input: LineHeightInput): LineHeightWrite {
  const starter =
    layout.lines.find(line => line.starter !== null)?.starter ?? null;
  const fontSize = starter
    ? classifierFontSizeOf(owner, starter)
    : effectiveFontSize(owner);
  const target = targetBase(input, fontSize);

  if (target === undefined || !Number.isFinite(target) || target <= 0) {
    throw new PPTElementEditError('VALUE', '行高换算失败，请检查数值');
  }
  const starterDys: { starter: Element; dy: number }[] = [];

  if (layout.baseLineHeight !== null) {
    const delta = target - layout.baseLineHeight;

    for (let index = 1; index < layout.lines.length; index++) {
      const line = layout.lines[index];

      if (!line.starter || line.dy === null) {
        throw new PPTElementEditError('TEXT', unsupported);
      }
      const next = line.dy + delta;

      if (!Number.isFinite(next) || next <= 0) {
        throw new PPTElementEditError('VALUE', '换算后的行距必须仍是正数');
      }
      starterDys.push({ starter: line.starter, dy: next });
    }
    // Preflight export classification before writing: line count, line/paragraph types, and extra spacing must not change.
    try {
      decideLineLayout(
        owner,
        layout.lines,
        starterDys.map(entry => entry.dy),
      );
    } catch (error) {
      throw new PPTElementEditError('VALUE', error instanceof Error ? error.message : '换算后的行距不被导出规则接受');
    }
  }

  return { starterDys };
}

function writeLineHeightMetadata(owner: Element, input: LineHeightInput, layout: SvgTextLayout): void {
  // Write the signature after the write operation, including the new dy. The signature will be invalid if the structure is modified externally.
  const signature = computeLineLayoutSignature(analyzeSvgTextLayout(owner) ?? layout);

  owner.setAttribute(
    LINE_HEIGHT_META_ATTR,
    JSON.stringify({
      version: 1,
      lineHeight: { unit: input.unit, value: input.value },
      layoutSignature: signature,
    }),
  );
}

/** Prepare the line height adjustment before page zooming, returning the callback to be executed after zooming. */
export function prepareLineHeightPageScale(owner: Element, factor: number): (() => void) | undefined {
  const metadata = readMetadata(owner);
  const layout = metadata && analyzeSvgTextLayout(owner);

  if (!metadata || !layout || !metadataMatches(metadata, layout)) {return undefined;}
  if (!Number.isFinite(factor) || factor <= 0 || metadata.unit === 'rem') {
    throw new PPTElementEditError('VALUE', '当前行高无法按页面尺寸等比缩放');
  }

  return () => {
    const scaled = analyzeSvgTextLayout(owner);

    if (!scaled) {throw new PPTElementEditError('TEXT', '页面缩放后无法读取文字行高');}
    writeLineHeightMetadata(owner, {
      unit: metadata.unit,
      value: metadata.unit === 'px' ? metadata.value * factor : metadata.value,
    }, scaled);
  };
}

/** dy is being reset based on the restoreAttributes flag, which covers both existing and missing states. */
function lineHeightRestores(owner: Element, layout: SvgTextLayout): Array<() => void> {
  const starters = layout.lines.map(line => line.starter).filter((starter): starter is Element => starter !== null);

  return [
    restoreAttributes(owner, [LINE_HEIGHT_META_ATTR]),
    ...starters.map(starter => restoreAttributes(starter, ['dy', 'y', 'data-ppt-editor-auto-gap', 'data-ppt-editor-line-ratio'])),
  ];
}

function writeStarterLineHeights(layout: SvgTextLayout, starterDys: LineHeightWrite['starterDys']): void {
  let cursorY = layout.lines[0]?.y ?? 0;

  starterDys.forEach(({ starter, dy }) => {
    cursorY += dy;
    if (starter.hasAttribute('y')) {
      starter.setAttribute('y', formatSvgNumber(cursorY));
    } else {
      starter.setAttribute('dy', formatSvgNumber(dy));
    }
  });
}

export function applyLineHeight(element: Element, value: string | number | null): () => void {
  assertEditable(element);
  const layout = analyzeSvgTextLayout(element);

  if (!layout) {
    throw new PPTElementEditError('TEXT', unsupported);
  }
  const input = parseInput(value);

  if (input === undefined) {
    // Accept only explicit clearing intent; other invalid inputs leave DOM unchanged and raise an error.
    const empty = value === null || (typeof value === 'string' && value.trim() === '');

    if (!empty) {
      throw new PPTElementEditError('VALUE', '行高必须是大于 0 的数值，支持倍数、px、em 与 %');
    }
    const restore = restoreAttributes(element, [LINE_HEIGHT_META_ATTR]);

    element.removeAttribute(LINE_HEIGHT_META_ATTR);

    return restore;
  }
  if (input.unit === 'rem') {
    throw new PPTElementEditError('VALUE', '行高暂不支持 rem，请使用倍数或 px');
  }
  if (input.value <= 0) {
    throw new PPTElementEditError('VALUE', '行高必须是大于 0 的数值');
  }
  const plan = planLineHeightWrite(element, layout, input);
  const restores = lineHeightRestores(element, layout);

  try {
    writeStarterLineHeights(layout, plan.starterDys);
    for (const { starter } of plan.starterDys) {
      starter.removeAttribute('data-ppt-editor-auto-gap');
      starter.removeAttribute('data-ppt-editor-line-ratio');
    }
    // px is fully expressed in multiple lines by dy; only in single line (without dy) or for proportional units.
    // Otherwise clear the old intent so reverting one field restores the original property set.
    if (layout.baseLineHeight === null || RELATIVE_META_UNITS.has(input.unit)) {
      writeLineHeightMetadata(element, input, layout);
    } else {
      element.removeAttribute(LINE_HEIGHT_META_ATTR);
    }
  } catch (error) {
    restores.forEach(restore => restore());
    throw error;
  }

  return () => restores.forEach(restore => restore());
}

/**
 * When the font size changes, recalculate the line spacing based on the new font size, preserving the px line spacing.
 * Throw an exception when the row classification changes, and rollback the font size modification by the caller.
 */
export function syncLineHeightAfterFontSizeChange(root: Element): (() => void) | undefined {
  const owners = new Set<Element>();
  const owning = root.localName === 'text' ? root : root.closest('text');

  // When a `tspan` is selected, the font size of the corresponding `text` element is written to the leading fragment. The font size of the `text` element should be synchronized with the signature.
  if (owning) {
    owners.add(owning);
  }
  for (const text of Array.from(root.querySelectorAll('text'))) {
    owners.add(text);
  }

  const restores: Array<() => void> = [];
  const pending: { owner: Element; layout: SvgTextLayout; plan: LineHeightWrite; input: LineHeightInput }[] = [];

  for (const owner of owners) {
    const metadata = readMetadata(owner);

    // The font size has changed, so only the structure comparison is performed. When the structure changes, the line height is read from the actual `dy`.
    if (!metadata || metadata.unit === 'rem') {
      continue;
    }
    const layout = analyzeSvgTextLayout(owner);

    if (!layout || !structuralMatchesSignature(metadata.layoutSignature, layout)) {
      continue;
    }
    const input: LineHeightInput = { unit: metadata.unit, value: metadata.value };

    pending.push({
      owner,
      layout,
      input,
      plan:
        RELATIVE_META_UNITS.has(metadata.unit) && layout.baseLineHeight !== null
          ? planLineHeightWrite(owner, layout, input)
          : { starterDys: [] },
    });
  }

  for (const { owner, layout, plan, input } of pending) {
    restores.push(...lineHeightRestores(owner, layout));
    try {
      writeStarterLineHeights(layout, plan.starterDys);
      writeLineHeightMetadata(owner, input, layout);
    } catch (error) {
      restores.forEach(restore => restore());
      throw new PPTElementEditError(
        'VALUE',
        `字号变化无法同步行高：${error instanceof Error ? error.message : '请先调整行高'}`,
      );
    }
  }

  return restores.length ? () => restores.forEach(restore => restore()) : undefined;
}
