import { captureElementEditorSnapshot } from '@galacean/design-system/element-editor';
import type { ElementMutationOptions } from '@galacean/design-system/element-editor';
import { PPTElementEditError } from '../types';
import type { PPTElementChange } from '../types';
import { validateElementAttribute, writeAttribute } from './svg-attributes';
import { assertEditable, restoreAttributes, rootSVG } from './svg-elements';
import { readRenderGeometry } from './geometry/geometry';
import { nativeGeometryEdits, resizeDisabledReason } from './geometry/native-geometry';
import { convertRoundedClipImages, roundedClipImages } from './resources/clipping/rounded-clip-resize';
import { prepareTextGeometry } from './text/text-geometry';
import { normalizePPTTextSpacing } from './text/text-advance';
import { LINE_HEIGHT_META_ATTR, prepareLineHeightPageScale } from './text/line-height';
import { parseSolidTextPaint, TEXT_STYLE_KEYS, textTargets, validateTextChange } from './text/text-elements';

function parsePlainNumberAttr(value: string | null): number | undefined {
  if (value === null) {return undefined;}
  const trimmed = value.trim();

  if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) {return undefined;}
  const parsed = Number(trimmed);

  return Number.isFinite(parsed) ? parsed : undefined;
}

function hasMultiValueAttr(element: Element, name: string): boolean {
  const value = element.getAttribute(name);

  if (value === null) {return false;}

  return value.trim().split(/[\s,]+/).filter(Boolean).length > 1;
}

function hasDirectText(element: Element): boolean {
  return Array.from(element.childNodes).some(
    node => node.nodeType === 3 && Boolean(node.textContent?.trim()),
  );
}

type TextAnchorMode = 'start' | 'middle' | 'end';

interface TextAnchorChunk {
  owner: SVGElement;
  originalX: number;
  nodes: Node[];
}

function formatAnchorX(minX: number, maxX: number, anchor: TextAnchorMode): string {
  const targetX = anchor === 'end' ? maxX : anchor === 'middle' ? (minX + maxX) / 2 : minX;

  return `${Math.round(targetX * 1000) / 1000}`;
}

function hasPositionedXDescendant(element: Element): boolean {
  return Array.from(element.querySelectorAll('tspan')).some(
    span => parsePlainNumberAttr(span.getAttribute('x')) !== undefined,
  );
}

function collectTextAnchorChunks(target: SVGElement, fallbackX: number): TextAnchorChunk[] {
  const chunks: TextAnchorChunk[] = [];
  let current: TextAnchorChunk | undefined;
  const ensureRootChunk = (): TextAnchorChunk => {
    if (!current) {
      current = { owner: target, originalX: fallbackX, nodes: [] };
      chunks.push(current);
    }

    return current;
  };
  const visit = (parent: Node) => {
    for (const node of Array.from(parent.childNodes)) {
      if (node.nodeType === 3) {
        if (node.textContent && node.textContent.trim().length > 0) {
          ensureRootChunk().nodes.push(node);
        }
        continue;
      }
      if (node.nodeType !== 1) {continue;}
      const el = node as SVGElement;
      const ownX = parsePlainNumberAttr(el.getAttribute('x'));

      if (ownX !== undefined) {
        current = { owner: el, originalX: ownX, nodes: [] };
        chunks.push(current);
        if (hasPositionedXDescendant(el)) {
          visit(el);
        } else {
          current.nodes.push(el);
        }
        continue;
      }
      if (hasPositionedXDescendant(el)) {
        visit(el);
      } else {
        ensureRootChunk().nodes.push(el);
      }
    }
  };

  visit(target);

  return chunks;
}

function measureNodeLocalXRange(node: Node, svgText: SVGTextElement): [number, number] | undefined {
  const doc = node.ownerDocument;

  if (doc && typeof svgText.getScreenCTM === 'function') {
    try {
      const ctm = svgText.getScreenCTM();

      if (ctm) {
        const inv = ctm.inverse();
        const range = doc.createRange();

        range.selectNodeContents(node);
        const rect = range.getBoundingClientRect();

        if (Number.isFinite(rect.left) && Number.isFinite(rect.width) && rect.width > 0) {
          const xs = [
            inv.a * rect.left + inv.c * rect.top + inv.e,
            inv.a * rect.right + inv.c * rect.top + inv.e,
            inv.a * rect.left + inv.c * rect.bottom + inv.e,
            inv.a * rect.right + inv.c * rect.bottom + inv.e,
          ].filter(Number.isFinite);

          if (xs.length === 4) {
            return [Math.min(...xs), Math.max(...xs)];
          }
        }
      }
    } catch {
      // Fallback below when CTM/Range measurement is unavailable.
    }
  }
  if (node.nodeType === 1) {
    const content = node as unknown as SVGTextContentElement;

    if (typeof content.getNumberOfChars === 'function' && typeof content.getExtentOfChar === 'function') {
      try {
        const count = content.getNumberOfChars();
        let minX = Infinity;
        let maxX = -Infinity;

        for (let i = 0; i < count; i += 1) {
          const ext = content.getExtentOfChar(i);

          if (Number.isFinite(ext.x) && Number.isFinite(ext.width) && ext.width > 0) {
            minX = Math.min(minX, ext.x);
            maxX = Math.max(maxX, ext.x + ext.width);
          }
        }
        if (Number.isFinite(minX) && Number.isFinite(maxX) && maxX > minX) {
          return [minX, maxX];
        }
      } catch {
        // Ignore and return undefined.
      }
    }
  }

  return undefined;
}

function applyTextAnchorPreservingBox(
  targets: readonly SVGElement[],
  value: string | null,
): () => void {
  const restores: Array<() => void> = [];
  const nextAnchor: TextAnchorMode | undefined =
    value === 'middle' || value === 'end' ? value : value === 'inherit' ? undefined : 'start';

  try {
    for (const target of targets) {
      assertEditable(target);
      validateElementAttribute(target, 'text-anchor', value);
      const spans = Array.from(target.querySelectorAll('tspan')) as SVGElement[];
      const svgText = target as unknown as SVGTextElement;
      const positionedSpans = spans.filter(span => parsePlainNumberAttr(span.getAttribute('x')) !== undefined);
      const textPlainX = parsePlainNumberAttr(target.getAttribute('x'));
      const textHasPlainX = textPlainX !== undefined;
      const canAdjustX = Boolean(
        nextAnchor &&
        !hasMultiValueAttr(target, 'x') &&
        !target.style?.getPropertyValue('x') &&
        !spans.some(span => hasMultiValueAttr(span, 'x') || Boolean(span.style?.getPropertyValue('x'))),
      );
      const chunks = canAdjustX ? collectTextAnchorChunks(target, textPlainX ?? 0) : [];
      const columns: Array<{ originalX: number; chunks: TextAnchorChunk[] }> = [];

      for (const chunk of chunks) {
        const existing = columns.find(column => Math.abs(column.originalX - chunk.originalX) <= 0.5);

        if (existing) {
          existing.chunks.push(chunk);
        } else {
          columns.push({ originalX: chunk.originalX, chunks: [chunk] });
        }
      }
      const isMultiColumn = columns.length > 1;
      let singleColumnX: string | undefined;
      const multiColumnUpdates: Array<{ owners: SVGElement[]; x: string }> = [];

      if (canAdjustX && nextAnchor) {
        if (isMultiColumn) {
          for (const column of columns) {
            let minX = Infinity;
            let maxX = -Infinity;

            for (const chunk of column.chunks) {
              for (const node of chunk.nodes) {
                const range = measureNodeLocalXRange(node, svgText);

                if (range) {
                  minX = Math.min(minX, range[0]);
                  maxX = Math.max(maxX, range[1]);
                }
              }
            }
            if (Number.isFinite(minX) && Number.isFinite(maxX) && maxX > minX) {
              const owners = [...new Set(column.chunks.map(chunk => chunk.owner))];

              if (textHasPlainX && !owners.includes(target) && Math.abs(textPlainX - column.originalX) <= 0.5) {
                owners.push(target);
              }
              multiColumnUpdates.push({ owners, x: formatAnchorX(minX, maxX, nextAnchor) });
            }
          }
        } else if (typeof svgText.getBBox === 'function') {
          try {
            const measured = svgText.getBBox();

            if (Number.isFinite(measured.x) && Number.isFinite(measured.width) && measured.width > 0) {
              singleColumnX = formatAnchorX(measured.x, measured.x + measured.width, nextAnchor);
            }
          } catch {
            singleColumnX = undefined;
          }
        }
      }

      restores.push(restoreAttributes(target, ['text-anchor', 'x', 'style']));
      for (const span of spans) {
        restores.push(restoreAttributes(span, ['text-anchor', 'x', 'style']));
      }
      writeAttribute(target, 'text-anchor', value);
      for (const span of spans) {
        if (span.hasAttribute('text-anchor')) {span.removeAttribute('text-anchor');}
        if (span.style?.getPropertyValue('text-anchor')) {span.style.removeProperty('text-anchor');}
      }
      if (isMultiColumn) {
        for (const update of multiColumnUpdates) {
          for (const owner of update.owners) {
            owner.setAttribute('x', update.x);
          }
        }
      } else if (singleColumnX !== undefined) {
        if (textHasPlainX || (!target.hasAttribute('x') && (hasDirectText(target) || positionedSpans.length === 0))) {
          target.setAttribute('x', singleColumnX);
        }
        for (const span of positionedSpans) {
          span.setAttribute('x', singleColumnX);
        }
      }
    }
  } catch (error) {
    restores.forEach(undo => undo());
    throw error;
  }

  return () => {
    restores.forEach(undo => undo());
  };
}

/** Write a function to append an edit to an SVG element, and return the function that undoes the edit. */
export function applyPPTElementChange (element: Element, change: PPTElementChange, options: ElementMutationOptions = {}): () => void {
  assertEditable(element);
  if (change.kind === 'text') {
    validateTextChange(element, change.value);
    const undo = captureElementEditorSnapshot([element], options);

    try {
      element.textContent = change.value;
      normalizePPTTextSpacing(element);
    } catch (error) {
      undo();
      throw error;
    }

    return undo;
  }

  if (change.kind === 'move' || change.kind === 'resize') {
    const resizeReason = change.kind === 'resize' ? resizeDisabledReason(element) : undefined;

    if (resizeReason) {
      throw new PPTElementEditError('GEOMETRY', resizeReason);
    }
    const box = change.kind === 'resize' ? readRenderGeometry(element) : undefined;
    const candidates = change.kind === 'resize' && box &&
      (Math.abs(change.width - box.width) > 1e-8 || Math.abs(change.height - box.height) > 1e-8)
      ? roundedClipImages(element)
      : [];
    const root = candidates.length ? rootSVG(element) : undefined;
    const restoreRoot = root ? captureElementEditorSnapshot([root], options) : undefined;
    const prepared = prepareTextGeometry(element);
    const restores: (() => void)[] = [];

    try {
      const refreshLineHeight =
        change.kind === 'move' && prepared.target.localName === 'text'
          ? prepareLineHeightPageScale(prepared.target, 1)
          : undefined;
      const edits = nativeGeometryEdits(prepared.target, change);

      edits.forEach(({ target, name, value }) => {
        validateElementAttribute(target, name, value, {
          allowGeometryTransform: true,
        });
      });
      if (refreshLineHeight) {
        restores.push(restoreAttributes(prepared.target, [LINE_HEIGHT_META_ATTR]));
      }
      for (const target of new Set(edits.map(edit => edit.target))) {
        restores.push(restoreAttributes(target, [...new Set([...edits.filter(edit => edit.target === target).map(edit => edit.name), 'style'])]));
      }
      edits.forEach(({ target, name, value }) => {
        writeAttribute(target, name, value);
      });
      refreshLineHeight?.();
      convertRoundedClipImages(candidates);

      return () => {
        if (restoreRoot) {
          restoreRoot();

          return;
        }
        restores.forEach(restore => {
          restore();
        }); prepared.undo();
      };
    } catch (error) {
      if (restoreRoot) {
        restoreRoot();
        throw error;
      }
      restores.forEach(restore => {
        restore();
      });
      prepared.undo();
      throw error;
    }
  }
  let targets = [element];
  let name: string;
  let value: string | null;

  if (change.kind === 'text-style') {
    if (!TEXT_STYLE_KEYS.includes(change.name)) {
      throw new PPTElementEditError('ATTRIBUTE', '不支持的文字样式');
    }
    targets = textTargets(element) as SVGElement[];
    if (change.name === 'text-anchor') {
      targets = [...new Set(targets.map(target => target.closest('text') as SVGElement | null).filter((target): target is SVGElement => !!target))];
    } else if (change.name === 'text-decoration') {
      const owners = targets
        .map(target => target.closest('text') as SVGElement | null)
        .filter((target): target is SVGElement => !!target);

      targets = [...new Set([...owners, ...targets])];
    } else if (change.name === 'font-size' && element.localName === 'text') {
      targets = [...new Set([element, ...targets])];
    }
    if (!targets.length) {
      throw new PPTElementEditError('TEXT', '当前对象没有可编辑的文字');
    }
    name = change.name;
    value = change.value;
    if (name === 'text-anchor') {
      return applyTextAnchorPreservingBox(targets, value);
    }
  } else {
    name = change.name;
    value = change.value;
    if (!element.hasAttribute(name)) {
      throw new PPTElementEditError('ATTRIBUTE', '只能修改对象已有的属性');
    }
  }
  const solidPaint = change.kind === 'text-style' && name === 'fill' && value
    ? parseSolidTextPaint(value)
    : undefined;

  if (solidPaint) {
    value = `rgb(${solidPaint.red}, ${solidPaint.green}, ${solidPaint.blue})`;
  }
  targets.forEach(target => {
    assertEditable(target); validateElementAttribute(target, name, value);
    if (solidPaint) {validateElementAttribute(target, 'fill-opacity', String(solidPaint.alpha));}
  });
  const restores = targets.map(target => restoreAttributes(target, name === 'style' ? [name] : [name, ...(solidPaint ? ['fill-opacity'] : []), 'style']));
  const restore = () => {
    restores.forEach(undo => {
      undo();
    });
  };

  try {
    targets.forEach(target => {
      writeAttribute(target, name, value);
      if (solidPaint) {writeAttribute(target, 'fill-opacity', String(solidPaint.alpha));}
    });
  } catch (error) {
    restore();
    throw error;
  }

  return restore;
}
