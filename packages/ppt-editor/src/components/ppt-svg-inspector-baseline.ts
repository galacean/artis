import type { HtmlQuickEditValues } from '@galacean/design-system-ui';
import type {
  ElementEditorField,
  ElementEditorFieldState,
  ElementEditorSchema,
  ElementEditorValue,
} from '@galacean/design-system/element-editor';
import { inspectPPTField } from '../element-editing/element-session';
import { readPPTBaselineGeometry } from '../element-editing/geometry/geometry';
import { samePPTResourceOrigin } from '../element-editing/resources/resource-definitions';
import { readPPTMultilineText } from '../element-editing/text/multiline-text';
import { formatPPTImageFit, parsePPTImageFit, PPT_IMAGE_POSITION_OPTIONS } from './ppt-image-fit';
import type { PPTImageFitMode, PPTImagePosition } from './ppt-image-fit';
import {
  ALIGNMENT,
  canResetGeometryField,
  colorResourcePlaceholder,
  SVG_ALIGNMENT,
  usesPixelLength,
} from './ppt-svg-inspector-resources';

export interface InspectorBaselineRecord {
  target: Element;
  property: string;
  attribute: string | null;
  value: string;
  priority: string;
  hadStyle: boolean;
}

export interface InspectorBaselineEntry {
  available: boolean;
  state: ElementEditorFieldState;
  records: InspectorBaselineRecord[];
}

export function geometryPairKeys(field: ElementEditorField): ['x', 'y'] | ['width', 'height'] | null {
  if (field.key === 'x' || field.key === 'y') {
    return ['x', 'y'];
  }
  if (field.key === 'width' || field.key === 'height') {
    return ['width', 'height'];
  }

  return null;
}

export function buildInspectorBaseline(
  schema: ElementEditorSchema,
  element: Element,
  originalElement: Element | undefined,
  inspectField: (key: string) => ElementEditorFieldState,
): Map<string, InspectorBaselineEntry> {
  return new Map(
    schema.sections
      .flatMap(section => section.fields)
      .map(field => {
        const binding = field.binding;
        const pageBackgroundColor =
          binding.kind === 'handler' && binding.name === 'ppt.page' && binding.property === 'background.color';
        const pageBackgroundKind =
          binding.kind === 'handler' && binding.name === 'ppt.page' && binding.property === 'background.kind';
        const originalField =
          originalElement && binding.kind === 'handler' ? inspectPPTField(originalElement, binding) : undefined;
        const targets = binding.kind === 'handler' ? inspectPPTField(element, binding).targets : [element];
        const originalTargets = originalElement ? (originalField?.targets ?? [originalElement]) : [];
        const imageCrop = binding.kind === 'handler' && binding.name === 'ppt.image-crop';
        const originalGeometry =
          originalElement && binding.kind === 'handler' && binding.name === 'ppt.geometry'
            ? readPPTBaselineGeometry(originalElement)
            : undefined;
        const property = pageBackgroundColor
          ? 'fill'
          : binding.kind === 'attribute'
            ? binding.name
            : binding.kind === 'handler' &&
                (binding.name === 'ppt.text-style' ||
                  binding.name === 'ppt.raw-attribute' ||
                  binding.name === 'ppt.shape-attribute' ||
                  binding.name === 'ppt.presentation-attribute' ||
                  binding.name === 'ppt.local-reference' ||
                  binding.name === 'ppt.link' ||
                  binding.name === 'ppt.use-reference' ||
                  binding.name === 'ppt.baseline-shift' ||
                  binding.name === 'ppt.marker-reference')
              ? binding.property
              : undefined;
        const compatible = Boolean(
          originalElement &&
          (pageBackgroundKind
            ? element.localName === originalElement.localName && element.id === originalElement.id
            : imageCrop || originalGeometry
              ? element.localName === originalElement.localName && element.id === originalElement.id
              : originalTargets.length === targets.length &&
                targets.every(
                  (target, index) =>
                    target.localName === originalTargets[index].localName &&
                    ((binding.kind === 'handler' &&
                      ['ppt.paint-resource', 'ppt.clip-resource'].includes(binding.name)) ||
                    (pageBackgroundColor && target !== element)
                      ? samePPTResourceOrigin(target, originalTargets[index])
                      : target.id === originalTargets[index].id),
                )),
        );
        let originalResourceState: ElementEditorFieldState | undefined =
          originalGeometry &&
          binding.kind === 'handler' &&
          ['x', 'y', 'width', 'height'].includes(binding.property ?? '')
            ? {
                value: originalGeometry[binding.property as keyof typeof originalGeometry],
              }
            : undefined;

        if (
          compatible &&
          originalElement &&
          binding.kind === 'handler' &&
          (binding.name === 'ppt.paint-resource' ||
            binding.name === 'ppt.clip-resource' ||
            imageCrop ||
            pageBackgroundKind)
        ) {
          try {
            originalResourceState = originalField?.readValue();
          } catch {
            originalResourceState = undefined;
          }
        }
        const originalMultiline =
          field.key === 'multilineText' && originalElement ? readPPTMultilineText(originalElement) : undefined;
        const properties =
          typeof property === 'string' && property.length > 0
            ? pageBackgroundColor || field.key === 'textFill' || field.key === 'fill'
              ? [property, 'fill-opacity']
              : field.key === 'stroke'
                ? [property, 'stroke-opacity']
                : [property]
            : [];
        const records: InspectorBaselineRecord[] =
          properties.length && compatible
            ? targets.flatMap((target, index) =>
                pageBackgroundColor && target === element
                  ? []
                  : properties.map(prop => ({
                      target,
                      property: prop,
                      attribute: originalTargets[index].getAttribute(prop),
                      value: (originalTargets[index] as SVGElement).style.getPropertyValue(prop),
                      priority: (originalTargets[index] as SVGElement).style.getPropertyPriority(prop),
                      hadStyle: originalTargets[index].hasAttribute('style'),
                    })),
              )
            : [];

        return [
          field.key,
          {
            available:
              compatible &&
              !(
                binding.kind === 'handler' &&
                binding.name === 'ppt.clip-resource' &&
                Boolean(originalResourceState?.disabledReason)
              ) &&
              (field.key !== 'multilineText' || originalMultiline !== undefined),
            state:
              binding.kind === 'text'
                ? { value: originalElement?.textContent ?? '' }
                : field.key === 'multilineText'
                  ? { value: originalMultiline ?? null }
                  : (originalResourceState ?? inspectField(field.key)),
            records,
          },
        ];
      }),
  );
}

export function isFieldModified(
  field: ElementEditorField,
  element: Element,
  readOnly: boolean,
  baseline: Map<string, InspectorBaselineEntry>,
  inspectField: (key: string) => ElementEditorFieldState,
): boolean {
  if (field.key === 'textHint') {
    return false;
  }
  const original = baseline.get(field.key)!;

  if (
    readOnly ||
    Boolean(inspectField(field.key).disabledReason) ||
    !original.available ||
    !canResetGeometryField(element, field)
  ) {
    return false;
  }
  if (field.key === 'imageFitMode' || field.key === 'imageFitPosition') {
    const before = parsePPTImageFit(original.records[0]?.attribute ?? null);
    const current = parsePPTImageFit(inspectField(field.key).value);

    if (!before || !current) {
      return false;
    }

    return field.key === 'imageFitMode' ? before.mode !== current.mode : before.position !== current.position;
  }
  if (original.records.length) {
    return original.records.some(
      ({ target, property, attribute, value, priority }) =>
        target.getAttribute(property) !== attribute ||
        (target as SVGElement).style.getPropertyValue(property) !== value ||
        (target as SVGElement).style.getPropertyPriority(property) !== priority,
    );
  }
  const state = inspectField(field.key);

  return state.value !== original.state.value || state.mixed !== original.state.mixed;
}

export function normalizeInspectorChange(
  field: ElementEditorField,
  value: ElementEditorValue,
  inspectField: (key: string) => ElementEditorFieldState,
): { key: string; value: ElementEditorValue } {
  if (field.key === 'imageFitMode' || field.key === 'imageFitPosition') {
    const current = parsePPTImageFit(inspectField(field.key).value) ?? {
      mode: 'contain' as const,
      position: 'xMidYMid' as const,
    };

    if (field.key === 'imageFitMode') {
      if (!['fill', 'contain', 'cover'].includes(String(value))) {
        throw new Error('图片填充方式无效');
      }
      current.mode = value as PPTImageFitMode;
    } else {
      if (!PPT_IMAGE_POSITION_OPTIONS.some(option => option.value === value)) {
        throw new Error('图片裁切焦点无效');
      }
      current.position = value as PPTImagePosition;
    }

    return { key: field.key, value: formatPPTImageFit(current) };
  }
  const nextValue = field.key === 'lineHeight' && value === 'normal' ? null : value;
  const px =
    usesPixelLength(field) && typeof nextValue === 'string' ? /^(-?(?:\d+\.?\d*|\.\d+))px$/.exec(nextValue) : null;
  const normalized =
    usesPixelLength(field) && typeof nextValue === 'string' ? (px ? Number(px[1]) : null) : nextValue;

  if (field.key === 'textAnchor' && typeof normalized === 'string') {
    return {
      key: field.key,
      value: SVG_ALIGNMENT[normalized as keyof typeof SVG_ALIGNMENT] ?? null,
    };
  }

  return { key: field.key, value: normalized };
}

export function buildPanelValues(
  fields: readonly ElementEditorField[],
  element: Element,
  draftValues: Record<string, ElementEditorValue>,
  inspectField: (key: string) => ElementEditorFieldState,
): HtmlQuickEditValues {
  return Object.fromEntries(
    fields.map(field => {
      const state = inspectField(field.key);
      const value =
        field.key === 'textHint'
          ? ''
          : field.key in draftValues
            ? draftValues[field.key]
            : state.mixed === true
              ? null
              : state.value;

      if (field.key === 'imageFitMode' || field.key === 'imageFitPosition') {
        const fit = parsePPTImageFit(value);

        return [field.key, field.key === 'imageFitMode' ? fit?.mode : fit?.position];
      }
      if (
        field.control === 'color' &&
        typeof value === 'string' &&
        (value.trim().toLowerCase() === 'none' || Boolean(colorResourcePlaceholder(element, value)))
      ) {
        return [field.key, ''];
      }
      if (field.key === 'textDecoration' && value === 'line-through underline') {
        return [field.key, 'underline line-through'];
      }
      if (usesPixelLength(field)) {
        const text = String(value ?? '');
        const number = Number(text);

        return [
          field.key,
          /^-?(?:\d+\.?\d*|\.\d+)$/.test(text) && Number.isFinite(number) ? `${Math.round(number)}px` : text,
        ];
      }
      if (['x', 'y'].includes(field.key) && typeof value === 'number' && Number.isFinite(value)) {
        return [field.key, Math.round(value)];
      }
      if (field.key === 'lineHeight' && value === null) {
        return [field.key, 'normal'];
      }
      if (field.key === 'textAnchor') {
        return [field.key, ALIGNMENT[String(value) as keyof typeof ALIGNMENT] ?? null];
      }

      return [field.key, value];
    }),
  ) as unknown as HtmlQuickEditValues;
}
