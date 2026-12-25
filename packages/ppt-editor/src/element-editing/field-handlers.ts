import { captureElementEditorSnapshot } from '@galacean/design-system/element-editor';
import type {
  ElementEditorFieldHandler,
  ElementEditorHandlerBinding,
  ElementEditorValue,
  ElementEditorFieldHandlers,
  ElementEditorTransaction,
} from '@galacean/design-system/element-editor';
import { applyPPTElementChange } from './apply-change';
import { assertEditable, readOnlyReason, restoreAttributes, rootSVG } from './svg-elements';
import { validateElementAttribute, writeAttribute } from './svg-attributes';
import { isNativeShapeField, PPT_ELEMENT_SCHEMA } from './element-schema';
import { readRenderGeometry } from './geometry/geometry';
import { cropGeometryCarrier } from './image/image-crop';
import { validateProjectPath } from './geometry/path';
import { resizeDisabledReason } from './geometry/native-geometry';
import {
  applyLineHeight,
  inspectLineHeight,
  lineHeightTargets,
  syncLineHeightAfterFontSizeChange,
} from './text/line-height';
import { applyMultilineText, inspectMultilineText } from './text/multiline-text';
import { readText, textTargets } from './text/text-elements';
import { paintWithOpacity, solidPaint, writeSolidPaint } from './resources/paint/solid-paint';
import { PPTElementEditError } from '../types';
import type { PPTElementChange, PPTGeometry, PPTTextStyleKey } from '../types';
import { PPT_PAINT_FIELD_HANDLER } from './resources/paint/paint-handlers';
import { PPT_EFFECT_FIELD_HANDLER } from './resources/effect-handlers';
import { PPT_CLIP_FIELD_HANDLER } from './resources/clipping/clip-handlers';
import { PPT_MARKER_FIELD_HANDLER } from './resources/marker-handlers';
import { PPT_TRANSFORM_FIELD_HANDLER } from './geometry/transform-handlers';
import { PPT_IMAGE_CROP_FIELD_HANDLER } from './image/image-crop-handlers';
import {
  PPT_LINK_FIELD_HANDLER,
  PPT_LOCAL_REFERENCE_FIELD_HANDLER,
  PPT_MARKER_REFERENCE_FIELD_HANDLER,
  PPT_USE_REFERENCE_FIELD_HANDLER,
  validatePPTLink,
} from './resources/reference-handlers';
import {
  ensureEditableLocalDefinition,
  localDefinition,
} from './resources/resource-definitions';
import { markerContractReason, markerShapeType, setMarkerPaint } from './resources/markers';
import { assertPositiveTextAdvances, normalizePPTTextSpacing } from './text/text-advance';
import { roundedClipImages } from './resources/clipping/rounded-clip-resize';

export { validatePPTLink };

const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink';
const XML_NAMESPACE = 'http://www.w3.org/XML/1998/namespace';
const RAW_ATTRIBUTE_NAME = /^[A-Za-z_][A-Za-z0-9_.:-]*$/;
const RAW_UNSAFE_COLOR = /[;:@\\]|url\s*\(/i;
const RAW_UNSAFE_VALUE = /javascript\s*:|data\s*:|url\s*\(/i;
const RAW_COLOR_ATTRIBUTES = new Set([
  'fill',
  'stroke',
  'color',
  'stop-color',
  'flood-color',
  'lighting-color',
]);

function rawAttribute(
  element: Element,
  name: string,
): { value: string | null; namespace?: string } {
  if (name === 'xlink:href') {
    return {
      value: element.getAttributeNS(XLINK_NAMESPACE, 'href'),
      namespace: XLINK_NAMESPACE,
    };
  }
  if (name === 'xml:space') {
    return {
      value: element.getAttributeNS(XML_NAMESPACE, 'space'),
      namespace: XML_NAMESPACE,
    };
  }

  return { value: element.getAttribute(name) };
}

function rawAttributeReason(
  element: Element,
  value: ElementEditorValue,
  name: string,
): string | undefined {
  if (!RAW_ATTRIBUTE_NAME.test(name)) {return '属性名无效';}
  if (['id', 'class', 'href', 'xlink:href'].includes(name)) {
    return '该属性为只读保护属性';
  }
  if (rawAttribute(element, name).value === null) {
    return '只能修改对象已有的属性';
  }
  if (value === null) {return undefined;}
  if (typeof value !== 'string') {return '属性值必须是字符串';}
  if (value.length > 256) {return '属性值过长';}
  if (/[<>"]/.test(value)) {return '属性值包含不允许的字符';}
  if (name === 'transform' && /nan|inf/i.test(value)) {
    return 'transform 必须是有效值';
  }
  if (RAW_COLOR_ATTRIBUTES.has(name) && RAW_UNSAFE_COLOR.test(value)) {
    return '颜色值不安全';
  }
  if (RAW_UNSAFE_VALUE.test(value)) {return '属性值不安全';}

  return undefined;
}

const authoredAttribute: ElementEditorFieldHandler = {
  targets: element => [element],
  read: (element, binding) => {
    const reason = readOnlyReason(element);

    if (reason) {return { value: null, disabledReason: reason };}
    const name = binding.property ?? '';
    const value = rawAttribute(element, name).value;

    if (value === null) {return { value: null, disabledReason: '当前对象没有该属性' };}

    return { value };
  },
  validate: (element, value, binding) =>
    rawAttributeReason(element, value, binding.property ?? ''),
  apply: (element, value, binding, context) => {
    const name = binding.property ?? '';
    const reason =
      readOnlyReason(element) || rawAttributeReason(element, value, name);

    if (reason) {throw new PPTElementEditError('ATTRIBUTE', reason);}
    assertEditable(element);
    const undo = captureElementEditorSnapshot([element], context);
    const namespace = rawAttribute(element, name).namespace;
    const localName = name.includes(':') ? name.slice(name.indexOf(':') + 1) : name;

    try {
      if (value === null) {
        if (namespace) {element.removeAttributeNS(namespace, localName);} else {element.removeAttribute(name);}
      } else if (namespace) {
        element.setAttributeNS(namespace, name, String(value));
      } else {
        element.setAttribute(name, String(value));
      }
      if (name !== 'style') {
        (element).style.removeProperty(name);
      }

      return {
        undo,
        redo: captureElementEditorSnapshot([element], context),
      };
    } catch (error) {
      undo();
      throw error;
    }
  },
};

const geometryTargets = (element: Element, property?: string) => {
  const targets = element.localName === 'tspan' && element.parentElement
    ? [element, element.parentElement]
    : [cropGeometryCarrier(element)];

  if (element.localName === 'text' && (!property || ['x', 'y'].includes(property))) {
    for (const span of Array.from(element.querySelectorAll('tspan'))) {
      if (span.hasAttribute('x') || span.hasAttribute('y')) {targets.push(span);}
    }
  }
  const root = rootSVG(element);

  if (root && ['width', 'height'].includes(property || '') && roundedClipImages(element).length) {targets.push(root);}

  return targets;
};
const textStyleTargets = (
  element: Element,
  binding: ElementEditorHandlerBinding,
) => {
  if (binding.property === 'text-anchor' || binding.property === 'text-decoration') {
    const texts = [
      ...new Set(
        textTargets(element)
          .map(target => target.closest('text') || target),
      ),
    ];
    const all: Element[] = [];

    for (const text of texts) {
      all.push(text);
      if (text.localName === 'text') {
        all.push(...Array.from(text.querySelectorAll('tspan')));
      }
    }

    return [...new Set(all)];
  }
  if (binding.property === 'font-size' && element.localName === 'text') {
    return [...new Set([element, ...textTargets(element)])];
  }

  return [...new Set(textTargets(element))];
};

function fontSizeReason(element: Element, value: ElementEditorValue): string | undefined {
  if (value === null || value === '') {return undefined;}
  const match = /^([+]?(?:\d+(?:\.\d*)?|\.\d+))(px|pt|pc|pica|in|cm|mm|q|em|rem)?$/i.exec(String(value).trim());

  if (!match) {return '字号必须是支持单位的正数';}
  const size = Number(match[1]);
  const unit = (match[2] ?? 'px').toLowerCase();

  if (!Number.isFinite(size) || size <= 0) {return '字号必须是支持单位的正数';}
  let pixels = size;

  if (unit === 'pt') {pixels *= 96 / 72;} else if (unit === 'pc' || unit === 'pica') {pixels *= 16;} else if (unit === 'in') {pixels *= 96;} else if (unit === 'cm') {pixels *= 96 / 2.54;} else if (unit === 'mm') {pixels *= 96 / 25.4;} else if (unit === 'q') {pixels *= 96 / 101.6;} else if (unit === 'em' || unit === 'rem') {
    const root = rootSVG(element);
    const context = element.ownerDocument.defaultView?.getComputedStyle(
      unit === 'em' ? (element.parentElement ?? element) : (root ?? element.ownerDocument.documentElement),
    );
    const base = Number.parseFloat(context?.fontSize ?? '16') || 16;

    pixels *= base;
  }
  const points = pixels * 0.75;

  return points >= 1 && points <= 4000 ? undefined : '字号换算后必须落在 PowerPoint 可编辑的 1pt 到 4000pt 范围';
}

function applyChange(
  element: Element,
  change: PPTElementChange,
  targets: readonly Element[],
  nextTargets: () => readonly Element[],
  context: { transientClasses?: Iterable<string> },
): ElementEditorTransaction {
  const undo = applyPPTElementChange(element, change, context);
  const redo = captureElementEditorSnapshot([...targets, ...nextTargets()], context);

  return { undo, redo };
}

const geometry: ElementEditorFieldHandler = {
  targets: (element, binding) => geometryTargets(element, binding.property),
  read: (element, binding) => {
    if (!['x', 'y', 'width', 'height'].includes(binding.property || '')) {
      return { value: null, disabledReason: '未知几何字段' };
    }
    const reason =
      readOnlyReason(element) ||
      (['width', 'height'].includes(binding.property || '')
        ? resizeDisabledReason(element) ||
          (['text', 'tspan'].includes(element.localName)
            ? '文字请通过字号调整大小'
            : undefined)
        : undefined);

    if (reason) {
      return { value: null, disabledReason: reason };
    }

    return {
      value: readRenderGeometry(element)[
        binding.property as keyof PPTGeometry
      ],
    };
  },
  validate: (_element, value) =>
    value === null || value === '' || !Number.isFinite(Number(value)) ? '位置和尺寸必须是有效数字' : undefined,
  apply: (element, value, binding, context) => {
    const box = readRenderGeometry(element);
    const property = binding.property as keyof PPTGeometry;
    const number = Number(value);
    let change: PPTElementChange;

    if (property === 'x' || property === 'y') {
      change = { kind: 'move', x: box.x, y: box.y, [property]: number };
    } else {
      const uniform = element.localName === 'circle';

      change = {
        kind: 'resize',
        width: property === 'width' ? number : uniform ? (box.width * number) / box.height : box.width,
        height: property === 'height' ? number : uniform ? (box.height * number) / box.width : box.height,
      };
    }

    return applyChange(element, change, geometryTargets(element, property), () => geometryTargets(element, property), context);
  },
};
const textStyle: ElementEditorFieldHandler = {
  targets: textStyleTargets,
  read: (element, binding) => {
    const property = binding.property as PPTTextStyleKey;
    const field = readText(element).textStyles?.[property];
    const reason = readOnlyReason(element) || (!field ? '当前对象没有可编辑文字' : undefined);

    if (reason || !field) {
      return { value: null, disabledReason: reason };
    }

    return {
      value: field.mixed ? null : field.value,
      mixed: field.mixed,
    };
  },
  validate: (element, value, binding) =>
    binding.property === 'font-size' ? fontSizeReason(element, value) : undefined,
  apply: (element, value, binding, context) => {
    // PPT conversion expects a numeric spacing; zero is the SVG default.
    const nextValue =
      value === null || (binding.property === 'font-weight' && value === '')
        ? null
        : binding.property === 'fill' && value === ''
          ? 'none'
          : binding.property === 'letter-spacing' && value === 'normal'
            ? '0'
            : String(value);

    // Update font size, line height, and layout signature together. Line height rollback if the line height update fails.
    if (binding.property === 'font-size') {
      const styleUndo = applyPPTElementChange(element, {
        kind: 'text-style',
        name: binding.property as PPTTextStyleKey,
        value: nextValue,
      });
      let lineUndo: (() => void) | undefined;

      try {
        lineUndo = syncLineHeightAfterFontSizeChange(element);
      } catch (error) {
        styleUndo();
        throw error;
      }
      const targets = textStyleTargets(element, binding);
      const owners = [
        ...new Set(
          targets
            .map(target => target.closest('text'))
            .filter((target): target is SVGTextElement => !!target),
        ),
      ];
      const lineTargets = owners.flatMap(owner => [owner, ...Array.from(owner.querySelectorAll('tspan'))]);
      const redo = captureElementEditorSnapshot([...new Set([...targets, ...lineTargets])], context);

      return {
        undo: lineUndo
          ? () => {
              lineUndo();
              styleUndo();
            }
          : styleUndo,
        redo,
      };
    }
    if (binding.property === 'letter-spacing' && Number.parseFloat(nextValue ?? '0') < 0) {
      const targets = textStyleTargets(element, binding);
      const undo = applyPPTElementChange(element, {
        kind: 'text-style',
        name: 'letter-spacing',
        value: nextValue,
      });

      try {
        assertPositiveTextAdvances(targets);
      } catch (error) {
        undo();
        throw error;
      }

      return {
        undo,
        redo: captureElementEditorSnapshot(targets, context),
      };
    }

    return applyChange(
      element,
      { kind: 'text-style', name: binding.property as PPTTextStyleKey, value: nextValue },
      textStyleTargets(element, binding),
      () => textStyleTargets(element, binding),
      context,
    );
  },
};

const shapeAttribute: ElementEditorFieldHandler = {
  targets: element => [element],
  read: (element, { property = '' }) => {
    const reason = readOnlyReason(element);

    if (reason) {
      return { value: null, disabledReason: reason };
    }
    if (
      !isNativeShapeField(element.localName, property) ||
      element.matches('[data-pptx-geometry-kind],[data-pptx-object],[data-pptx-prst]')
    ) {
      return { value: null, disabledReason: '当前对象不支持单独修改此几何属性' };
    }
    const own = (name: string) => (element as SVGElement).style?.getPropertyValue(name) || element.getAttribute(name);

    if (property === 'd' || property === 'points') {
      return { value: element.getAttribute(property) ?? '' };
    }
    const paired = property === 'rx' ? 'ry' : property === 'ry' ? 'rx' : undefined;
    const authored = own(property);
    const raw = (authored && authored !== 'auto' ? authored : undefined) || (paired ? own(paired) : null) || '0';
    const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(?:px)?$/i.exec(raw.trim());
    const value = match ? Number(match[1]) : NaN;

    return Number.isFinite(value) ? { value } : { value: null, disabledReason: '当前属性不是绝对 SVG 数值' };
  },
  validate: (element, value, { property }) => {
    if (property === 'd' || property === 'points') {
      const text = typeof value === 'string' ? value.trim() : '';

      if (!text) {
        return '几何数据不能为空';
      }
      validateElementAttribute(element, property, text);
      if (property === 'd') {
        validateProjectPath(text);

        return undefined;
      }
      const tokens = text.split(/\s*,\s*|\s+/);
      const minimum = element.localName === 'polygon' ? 6 : 4;

      return tokens.length >= minimum &&
        tokens.length % 2 === 0 &&
        tokens.every(
          token => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(token) && Number.isFinite(Number(token)),
        )
        ? undefined
        : '请输入成对的顶点坐标';
    }
    if (value === null || value === '' || !Number.isFinite(Number(value))) {
      return '请输入有效的 SVG 数值';
    }
    if (element.localName !== 'rect' && ['r', 'rx', 'ry'].includes(property ?? '') && Number(value) <= 0) {
      return '半径必须大于零';
    }

    return undefined;
  },
  apply: (element, value, { property = '' }, context) => {
    const next =
      property === 'd' || property === 'points'
        ? String(value)
            .trim()
            .replace(/[\t\r\n]+/g, ' ')
        : String(Number(value));

    return writeFieldAttribute(element, property, next, context);
  },
};

const presentationDefaults: Record<string, string> = {
  fill: 'black',
  stroke: 'none',
  'stroke-width': '1',
  opacity: '1',
  'fill-opacity': '1',
  'stroke-opacity': '1',
  'stroke-linecap': 'butt',
  'stroke-linejoin': 'miter',
  'stroke-dasharray': 'none',
  'stroke-dashoffset': '0',
  'vector-effect': 'none',
  'xml:space': 'default',
  'fill-rule': 'nonzero',
  'clip-rule': 'nonzero',
  preserveAspectRatio: 'xMidYMid meet',
};
const presentationSchema = (property: string) =>
  PPT_ELEMENT_SCHEMA.sections
    .flatMap(section => section.fields)
    .find(
      field =>
        field.binding.kind === 'handler' &&
        field.binding.name === 'ppt.presentation-attribute' &&
        field.binding.property === property,
    );

function isThickCircleDash(element: Element, parts: readonly string[]): boolean {
  if (element.localName !== 'circle' || parts.length !== 2) {return false;}
  const value = (name: string) =>
    element.getAttribute(name) ||
    element.ownerDocument.defaultView?.getComputedStyle(element).getPropertyValue(name) ||
    '';
  const numbers = parts.map(Number);
  const radius = Number.parseFloat(element.getAttribute('r') ?? '');
  const strokeWidth = Number.parseFloat(value('stroke-width'));
  const fill = value('fill').trim().toLowerCase();
  const stroke = value('stroke').trim().toLowerCase();

  if (
    ![radius, strokeWidth, ...numbers].every(number => Number.isFinite(number) && number >= 0) ||
    numbers[0] <= 0 ||
    numbers[1] < 0 ||
    radius <= 0 ||
    strokeWidth <= 0 ||
    fill !== 'none' ||
    !stroke ||
    stroke === 'none'
  ) {
    return false;
  }
  const circumference = 2 * Math.PI * radius;

  return (
    strokeWidth < radius * 2 &&
    strokeWidth / radius >= 0.15 &&
    numbers[0] < circumference &&
    numbers[0] + numbers[1] + 0.5 >= circumference
  );
}

const markerReferenceProperties = ['marker-start', 'marker-end'] as const;

function hasMarkerReference(element: Element): boolean {
  return markerReferenceProperties.some(property =>
    /^url\(\s*#[\w:.-]+\s*\)$/.test(element.getAttribute(property)?.trim() ?? ''),
  );
}

function syncMarkerStroke(
  element: Element,
  color: string,
  context: { transientClasses?: Iterable<string> },
): (() => void) | undefined {
  const root = rootSVG(element);

  if (!root || !hasMarkerReference(element)) {return undefined;}
  const undo = captureElementEditorSnapshot([element, root], context);

  try {
    for (const property of markerReferenceProperties) {
      const editable = ensureEditableLocalDefinition(element, property, ['marker']);
      const marker = editable?.definition;

      if (!marker) {continue;}
      const shape = markerShapeType(marker);

      if (!shape) {throw new PPTElementEditError('VALUE', '箭头形状不是受支持的类型');}
      setMarkerPaint(marker, shape, color);
      const reason = markerContractReason(marker, element);

      if (reason) {throw new PPTElementEditError('VALUE', reason);}
    }

    return undo;
  } catch (error) {
    undo();
    throw error;
  }
}

const presentationAttribute: ElementEditorFieldHandler = {
  targets: (element, binding) => {
    if (binding.property !== 'stroke') {return [element];}

    return [
      element,
      ...markerReferenceProperties.flatMap(property => {
        const marker = localDefinition(element, property, ['marker']);

        return marker ? [marker] : [];
      }),
    ];
  },
  read: (element, { property = '' }) => {
    const reason = readOnlyReason(element);
    const field = presentationSchema(property);

    if (reason || !field?.visibleWhen?.({}, element)) {
      return { value: null, disabledReason: reason ?? '当前对象不支持编辑此属性' };
    }
    const authored = element.getAttribute(property);
    const inline = (element as SVGElement).style?.getPropertyValue(property);
    const computed =
      property === 'preserveAspectRatio'
        ? ''
        : element.ownerDocument.defaultView?.getComputedStyle(element).getPropertyValue(property);
    // When stylesheets are present the computed value reflects their cascade;
    // otherwise retain authored SVG values in non-rendering DOM environments.
    const stylesheetValue = element.ownerDocument.styleSheets.length ? computed : '';
    const raw = (stylesheetValue || inline || authored || computed || presentationDefaults[property]).trim();

    if ((property === 'fill' || property === 'stroke') && raw !== 'none' && !/^url\s*\(/i.test(raw)) {
      return { value: paintWithOpacity(element, property, raw) };
    }

    if (field.control === 'number') {
      const value = raw.endsWith('%') ? Number(raw.slice(0, -1)) / 100 : Number.parseFloat(raw);

      return Number.isFinite(value) ? { value } : { value: null, disabledReason: '当前属性不是有效数值' };
    }

    return {
      value:
        property === 'stroke-dasharray' && raw !== 'none'
          ? raw
              .replace(/px\b/g, '')
              .trim()
              .split(/\s*,\s*|\s+/)
              .join(' ')
          : raw,
    };
  },
  validate: (element, value, { property = '' }) => {
    const field = presentationSchema(property);

    if (field?.options) {
      return field.options.some(option => option.value === value) ? undefined : '请选择支持的 SVG 属性值';
    }
    if (property === 'stroke-dasharray') {
      if (value === 'none') {
        return undefined;
      }
      const parts = typeof value === 'string' ? value.trim().split(/\s*,\s*|\s+/) : [];
      const validNumbers = parts.every(part => /^(?:\d+\.?\d*|\.\d+)$/.test(part) && Number(part) >= 0);

      return parts.length >= 2 &&
        validNumbers &&
        (Number(parts[1]) > 0 || isThickCircleDash(element, parts)) &&
        parts.slice(2).every(part => Number(part) > 0)
        ? undefined
        : '虚线请输入至少两个正数，例如 4 4';
    }
    if (property === 'fill' || property === 'stroke') {
      try {
        validateElementAttribute(element, property, value === null ? null : String(value));
        if (property === 'stroke' && hasMarkerReference(element)) {
          const color = value === null ? '' : String(value).trim().toLowerCase();

          if (!color || color === 'none' || color.startsWith('url(')) {return '带箭头的线条必须使用纯色描边';}
        }

        return undefined;
      } catch (error) {
        return error instanceof Error ? error.message : '颜色无效';
      }
    }
    if (field?.control === 'number') {
      const number = Number(value);

      return Number.isFinite(number) && number >= (field.min ?? -Infinity) && number <= (field.max ?? Infinity)
        ? undefined
        : '请输入有效数值';
    }

    return undefined;
  },
  apply: (element, value, { property = '' }, context) => {
    if (property === 'stroke' && hasMarkerReference(element)) {
      assertEditable(element);
      const root = rootSVG(element);

      if (!root) {throw new PPTElementEditError('TARGET', '当前页面没有可编辑 SVG 根节点');}
      const color =
        value === null
          ? element.ownerDocument.defaultView?.getComputedStyle(element).getPropertyValue('stroke').trim()
          : String(value).trim();

      if (!color || color === 'none' || color.startsWith('url(')) {throw new PPTElementEditError('VALUE', '带箭头的线条必须使用纯色描边');}
      const undo = captureElementEditorSnapshot([element, root], context);

      try {
        if (value === null || !writeSolidPaint(element, 'stroke', String(value))) {writeAttribute(element, property, value === null ? null : String(value));}
        syncMarkerStroke(element, color, context);

        return {
          undo,
          redo: captureElementEditorSnapshot([element, root], context),
        };
      } catch (error) {
        undo();
        throw error;
      }
    }

    if ((property === 'fill' || property === 'stroke') && value !== null && solidPaint(element, String(value))) {
      assertEditable(element);
      const undo = restoreAttributes(element, [property, `${property}-opacity`, 'style']);

      try {
        writeSolidPaint(element, property, String(value));

        return { undo, redo: captureElementEditorSnapshot([element], context) };
      } catch (error) {
        undo();
        throw error;
      }
    }

    return writeFieldAttribute(
      element,
      property,
      value === null
        ? null
        : (property === 'fill' || property === 'stroke') && value === ''
          ? 'none'
          : String(value),
      context,
      property !== 'stroke-dasharray',
    );
  },
};

const baselineShift: ElementEditorFieldHandler = {
  targets: element => [element],
  read: element => {
    const reason = readOnlyReason(element);
    const value = element.getAttribute('baseline-shift') || 'none';

    return reason
      ? { value: null, disabledReason: reason }
      : { value: ['super', 'sub'].includes(value) ? value : 'none' };
  },
  validate: (_element, value) =>
    ['none', 'super', 'sub'].includes(String(value)) ? undefined : '只支持无、上标或下标',
  apply: (element, value, _binding, context) => {
    if (value === 'none') {
      const undo = restoreAttributes(element, ['baseline-shift', 'style']);

      try {
        element.removeAttribute('baseline-shift');

        return { undo, redo: captureElementEditorSnapshot([element], context) };
      } catch (error) {
        undo();
        throw error;
      }
    }

    return writeFieldAttribute(element, 'baseline-shift', String(value), context);
  },
};

function writeFieldAttribute(
  element: Element,
  property: string,
  value: string | null,
  context: { transientClasses?: Iterable<string> },
  validate = true,
): ElementEditorTransaction {
  assertEditable(element);
  if (validate) {validateElementAttribute(element, property, value);}
  const undo = restoreAttributes(element, [property, 'style']);

  try {
    writeAttribute(element, property, value);

    return { undo, redo: captureElementEditorSnapshot([element], context) };
  } catch (error) {
    undo();
    throw error;
  }
}

/** Map built-in field read-write operations to the SVG processor. */
export const PPT_FIELD_HANDLERS: ElementEditorFieldHandlers = {
  'ppt.geometry': geometry,
  'ppt.raw-attribute': authoredAttribute,
  'ppt.shape-attribute': shapeAttribute,
  'ppt.presentation-attribute': presentationAttribute,
  'ppt.paint-resource': PPT_PAINT_FIELD_HANDLER,
  'ppt.effect-resource': PPT_EFFECT_FIELD_HANDLER,
  'ppt.clip-resource': PPT_CLIP_FIELD_HANDLER,
  'ppt.marker-resource': PPT_MARKER_FIELD_HANDLER,
  'ppt.transform-resource': PPT_TRANSFORM_FIELD_HANDLER,
  'ppt.image-crop': PPT_IMAGE_CROP_FIELD_HANDLER,
  'ppt.local-reference': PPT_LOCAL_REFERENCE_FIELD_HANDLER,
  'ppt.link': PPT_LINK_FIELD_HANDLER,
  'ppt.use-reference': PPT_USE_REFERENCE_FIELD_HANDLER,
  'ppt.baseline-shift': baselineShift,
  'ppt.marker-reference': PPT_MARKER_REFERENCE_FIELD_HANDLER,
  'ppt.text-style': textStyle,
  'ppt.line-height': {
    targets: lineHeightTargets,
    read: inspectLineHeight,
    apply: (element, value, _binding, context) => {
      const targets = lineHeightTargets(element);
      const undo = applyLineHeight(element, value === 'normal' ? null : value);
      const redo = captureElementEditorSnapshot(targets, context);

      return { undo, redo };
    },
  },
  'ppt.multiline-text': {
    targets: element => [element],
    read: inspectMultilineText,
    apply: (element, value, _binding, context) => {
      const undo = captureElementEditorSnapshot([element], context);

      try {
        applyMultilineText(element, value);
        normalizePPTTextSpacing(element);

        return { undo, redo: captureElementEditorSnapshot([element], context) };
      } catch (error) {
        undo();
        throw error;
      }
    },
  },
};
