import { HtmlElementQuickEditPanel } from '@galacean/design-system-ui';
import type {
  ElementEditorField,
  ElementEditorMutation,
  ElementEditorValue,
} from '@galacean/design-system/element-editor';
import {
  captureElementEditorSnapshot,
  matchesElementEditorSchema,
  readElementEditState,
} from '@galacean/design-system/element-editor';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPPTElementSession } from '../element-editing/element-session';
import { PPT_ELEMENT_SCHEMA } from '../element-editing/element-schema';
import type { LayerOrder, MirrorState } from '../element-editing/geometry/transforms';
import { cropGeometryCarrier } from '../element-editing/image/image-crop';
import { readPPTElement } from '../element-editing/read-element';
import { readPPTMultilineText } from '../element-editing/text/multiline-text';
import { readPPTNativeObject } from '../element-editing/native-object';
import { createPPTPageSession, PPT_PAGE_SCHEMA } from '../page-editing/page-schema';
import { restorePPTPageBackground } from '../page-editing/page-background-reset';
import { readPageViewBox } from '../page-editing/page-svg';
import { parsePPTImageFit } from './ppt-image-fit';
import {
  buildInspectorBaseline,
  buildPanelValues,
  geometryPairKeys,
  isFieldModified,
  normalizeInspectorChange,
} from './ppt-svg-inspector-baseline';
import { PPTSvgGeometryPairField, PPTSvgInspectorField } from './ppt-svg-inspector-field';
import {
  colorResourcePlaceholder,
  controlField,
  MULTILINE_TEXT_HINT,
} from './ppt-svg-inspector-resources';
import type { PPTSvgInspectorProps } from './ppt-svg-inspector-types';

const NON_VISUAL_SIBLINGS = new Set(['defs', 'desc', 'metadata', 'style', 'title']);

function visualSiblingIndex(element: Element): number {
  const carrier = cropGeometryCarrier(element);
  const siblings = Array.from(carrier.parentElement?.children ?? []).filter(
    sibling => !NON_VISUAL_SIBLINGS.has(sibling.localName),
  );

  return siblings.indexOf(carrier);
}

function mirrorDelta(from: MirrorState, to: MirrorState): MirrorState {
  const diffH = (from === 'horizontal' || from === 'both') !== (to === 'horizontal' || to === 'both');
  const diffV = (from === 'vertical' || from === 'both') !== (to === 'vertical' || to === 'both');

  if (diffH && diffV) {
    return 'both';
  }
  if (diffH) {
    return 'horizontal';
  }
  if (diffV) {
    return 'vertical';
  }

  return 'keep';
}

function InspectorSession({
  element,
  originalElement,
  disabled,
  onBusyChange,
  fontLoading = false,
  pageSizeLimits,
  getPatternLabel,
  createElementSchema,
  pageSchema,
  QuickEditPanel = HtmlElementQuickEditPanel,
  TextArea,
  renderImageReplacement,
  renderNativeObject: _renderNativeObject,
  ...props
}: PPTSvgInspectorProps & { element: Element }) {
  const page = element.localName === 'svg';
  const [schema] = useState(() =>
    page ? (pageSchema ?? PPT_PAGE_SCHEMA) : (createElementSchema?.(element) ?? PPT_ELEMENT_SCHEMA),
  );
  const pageSizeMin = pageSizeLimits?.min ?? 1;
  const pageSizeMax = pageSizeLimits?.max ?? 100000;
  const presentation = { pageSizeLimits, getPatternLabel };
  const [imageBusy, setImageBusy] = useState(false);
  const [pageResizePending, setPageResizePending] = useState(false);
  const updateImageBusy = useCallback(
    (busy: boolean) => {
      setImageBusy(busy);
      onBusyChange?.(busy);
    },
    [onBusyChange],
  );
  const callbacks = useRef(props);

  callbacks.current = props;
  const [session] = useState(() => {
    const options = {
      transientClasses: props.transientClasses,
      onMutation: (mutation: ElementEditorMutation) => callbacks.current.onMutation?.(mutation),
    };

    return page
      ? createPPTPageSession(element, { ...options, schema })
      : createPPTElementSession(element, { ...options, schema });
  });

  useEffect(() => {
    onBusyChange?.(fontLoading);

    return () => onBusyChange?.(false);
  }, [fontLoading, onBusyChange]);

  const [, refresh] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // When the submission fails, retain the input values. When the editing is canceled, restore the SVG values.
  const [draftValues, setDraftValues] = useState<Record<string, ElementEditorValue>>({});
  const [fieldRevisions, setFieldRevisions] = useState<Record<string, number>>({});
  const carrier = cropGeometryCarrier(element);
  const currentTransform = carrier.getAttribute('transform') ?? '';
  const mirrorByTransformRef = useRef<Map<string, MirrorState>>(new Map([[currentTransform, 'keep']]));
  const currentSiblingIndex = visualSiblingIndex(element);
  const baselineSiblingIndexRef = useRef<number>(currentSiblingIndex);
  const layerByIndexRef = useRef<Map<number, LayerOrder>>(new Map([[currentSiblingIndex, 'keep']]));
  const currentMirrorValue: MirrorState = mirrorByTransformRef.current.get(currentTransform) ?? 'keep';
  const currentLayerValue: LayerOrder = layerByIndexRef.current.get(currentSiblingIndex) ?? 'keep';
  const inspectField = (key: string) => {
    if (key === 'textHint') {
      return { value: null };
    }
    const state = session.inspect(key);

    if (page && ['pageWidth', 'pageHeight'].includes(key) && callbacks.current.onPageResize) {
      return { ...state, disabledReason: undefined };
    }

    return state;
  };
  const [baseline] = useState(() => buildInspectorBaseline(schema, element, originalElement, inspectField));

  useEffect(() => {
    callbacks.current.onSession?.(session);
    const update = () => refresh(value => value + 1);
    const unsubscribe = session.subscribe(update);
    const observer = new ResizeObserver(update);

    observer.observe(element);

    return () => {
      unsubscribe();
      observer.disconnect();
      session.endInteraction();
    };
  }, [element, session]);

  const readOnly = Boolean(Boolean(disabled) || (!page && Boolean(readPPTElement(element).readOnlyReason)));
  const values = session.read();
  const visible = schema.sections
    .map(section => ({
      ...section,
      fields: section.fields.filter(field => !field.visibleWhen || field.visibleWhen(values, element)),
    }))
    .filter(section => section.fields.length);

  if (
    ['text', 'tspan'].includes(element.localName) &&
    element.querySelector('tspan') &&
    readPPTMultilineText(element) === undefined
  ) {
    const textSection = visible.find(section => section.title === '文本');

    textSection?.fields.unshift(MULTILINE_TEXT_HINT);
  }
  const fields = visible.flatMap(section => section.fields);
  const allFieldsByKey = new Map(
    schema.sections.flatMap(section => section.fields).map(field => [field.key, field]),
  );
  const controls = new Map(
    fields.map(field => [field.key, controlField(field, element, values[field.key], presentation)]),
  );
  const sections = visible.map(section => ({
    title: section.title,
    defaultCollapsed: section.title === '更多设置',
    fields: section.fields.map(field => controls.get(field.key)!),
  }));
  const byProperty = new Map(fields.map(field => [controls.get(field.key)!.property, field]));
  const finish = () => {
    session.endInteraction();
    callbacks.current.onInteractionEnd?.();
  };
  const bumpRevision = (key: string) => {
    setFieldRevisions(current => ({
      ...current,
      [key]: (current[key] ?? 0) + 1,
    }));
  };
  const clearError = (key: string) => {
    setErrors(current => {
      const next = { ...current };

      delete next[key];

      return next;
    });
    setDraftValues(current => {
      if (!(key in current)) {
        return current;
      }
      const next = { ...current };

      delete next[key];

      return next;
    });
  };
  const changeMany = (
    changes: readonly {
      field: ElementEditorField;
      value: ElementEditorValue;
    }[],
  ) => {
    if (!changes.length) {
      return;
    }
    const pageSizeChange = changes.find(({ field }) => field.key === 'pageWidth' || field.key === 'pageHeight');

    if (pageSizeChange && callbacks.current.onPageResize) {
      const pageViewBox = readPageViewBox(element);
      const currentWidth = pageViewBox?.width ?? NaN;
      const currentHeight = pageViewBox?.height ?? NaN;
      const value = Number(pageSizeChange.value);
      const validValue =
        Number.isInteger(value) &&
        value >= pageSizeMin &&
        value <= pageSizeMax &&
        Number.isFinite(currentWidth) &&
        currentWidth > 0 &&
        Number.isFinite(currentHeight) &&
        currentHeight > 0;

      if (!validValue) {
        setDraftValues(current => ({
          ...current,
          [pageSizeChange.field.key]: pageSizeChange.value,
        }));
        setErrors(current => ({
          ...current,
          [pageSizeChange.field.key]: `页面尺寸必须是 ${pageSizeMin} 到 ${pageSizeMax} 的整数`,
        }));

        return;
      }
      const ratio = currentWidth / currentHeight;
      const width = pageSizeChange.field.key === 'pageWidth' ? value : Math.round(value * ratio);
      const height = pageSizeChange.field.key === 'pageHeight' ? value : Math.round(value / ratio);

      if (
        width < pageSizeMin ||
        width > pageSizeMax ||
        height < pageSizeMin ||
        height > pageSizeMax ||
        Math.abs(width / height - ratio) > 0.01
      ) {
        setDraftValues(current => ({
          ...current,
          [pageSizeChange.field.key]: pageSizeChange.value,
        }));
        setErrors(current => ({
          ...current,
          [pageSizeChange.field.key]:
            `整套页面尺寸必须保持当前宽高比，且两侧都在 ${pageSizeMin} 到 ${pageSizeMax} 之间`,
        }));

        return;
      }
      const resize = callbacks.current.onPageResize;

      if (resize === undefined) {
        return;
      }
      finish();
      setPageResizePending(true);
      onBusyChange?.(true);
      void Promise.resolve()
        .then(() => resize({ width, height }))
        .then(() => {
          clearError('pageWidth');
          clearError('pageHeight');
          setDraftValues(current => {
            const next = { ...current };

            delete next.pageWidth;
            delete next.pageHeight;

            return next;
          });
          refresh(current => current + 1);
        })
        .catch(cause => {
          const errorMessage = cause instanceof Error ? cause.message : '整套页面尺寸修改失败';

          setDraftValues(current => ({
            ...current,
            [pageSizeChange.field.key]: pageSizeChange.value,
          }));
          setErrors(current => ({
            ...current,
            [pageSizeChange.field.key]: errorMessage,
          }));
        })
        .finally(() => {
          setPageResizePending(false);
          onBusyChange?.(false);
        });

      return;
    }
    const fontFamily = changes.find(({ field }) => field.key === 'fontFamily')?.value;
    const fontChange = callbacks.current.onFontFamilyChange;
    const localChanges =
      typeof fontFamily === 'string' && fontChange
        ? changes.filter(({ field }) => field.key !== 'fontFamily')
        : changes;

    try {
      if (typeof fontFamily === 'string' && fontChange) {
        fontChange(fontFamily, session);
      }
      if (localChanges.length) {
        session.apply(localChanges.map(({ field, value }) => normalizeInspectorChange(field, value, inspectField)));
      }
      changes.forEach(({ field }) => clearError(field.key));

      return true;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '修改失败';

      setDraftValues(current => {
        const next = { ...current };

        changes.forEach(({ field, value }) => {
          if (field.key === 'lineHeight' && typeof value === 'string' && value) {
            next[field.key] = value;
          }
        });

        return next;
      });
      setErrors(current => {
        const next = { ...current };

        changes.forEach(({ field }) => {
          next[field.key] = message;
        });

        return next;
      });

      return false;
    }
  };
  const change = (field: ElementEditorField, value: ElementEditorValue) => changeMany([{ field, value }]);
  const restoreLayerToBaseline = (field: ElementEditorField) => {
    const parent = carrier.parentElement;
    const targetIndex = baselineSiblingIndexRef.current;

    if (!parent || targetIndex < 0) {
      return;
    }
    const siblings = Array.from(parent.children).filter(sibling => !NON_VISUAL_SIBLINGS.has(sibling.localName));
    const currentIndex = siblings.indexOf(carrier);

    if (currentIndex < 0 || currentIndex === targetIndex) {
      layerByIndexRef.current.set(currentIndex, 'keep');
      refresh(value => value + 1);

      return;
    }
    const beforeStates = new Map([[parent, readElementEditState(parent, props)]]);
    const undo = captureElementEditorSnapshot([parent], props);
    const remaining = siblings.filter(sibling => sibling !== carrier);
    const anchor = remaining[targetIndex] ?? null;

    parent.insertBefore(carrier, anchor);
    const redo = captureElementEditorSnapshot([parent], props);

    layerByIndexRef.current.set(visualSiblingIndex(element), 'keep');
    callbacks.current.onMutation?.({
      element,
      elements: [parent],
      label: `还原${field.label}`,
      beforeStates,
      undo: () => {
        undo();
        refresh(value => value + 1);
      },
      redo: () => {
        redo();
        refresh(value => value + 1);
      },
    });
    clearError(field.key);
    refresh(value => value + 1);
  };
  const handleMirrorChange = (field: ElementEditorField, next: MirrorState) => {
    const delta = mirrorDelta(currentMirrorValue, next);

    if (delta === 'keep') {
      return;
    }
    if (change(field, delta) === true) {
      mirrorByTransformRef.current.set(carrier.getAttribute('transform') ?? '', next);
      refresh(value => value + 1);
    }
  };
  const handleLayerSelect = (field: ElementEditorField, next: LayerOrder) => {
    if (next === 'keep') {
      restoreLayerToBaseline(field);

      return;
    }
    if (change(field, next) === true) {
      layerByIndexRef.current.set(visualSiblingIndex(element), next);
      refresh(value => value + 1);
    }
  };
  const modifiedField = (field: ElementEditorField) => {
    if (field.key === 'groupMirror') {
      return !readOnly && currentMirrorValue !== 'keep';
    }
    if (field.key === 'groupLayerOrder') {
      return !readOnly && currentSiblingIndex !== baselineSiblingIndexRef.current;
    }

    return isFieldModified(field, element, readOnly, baseline, inspectField);
  };
  const modified = (field: ElementEditorField) => {
    const keys = geometryPairKeys(field);

    if (!keys) {
      return modifiedField(field);
    }

    return keys.some(key => {
      const pairField = allFieldsByKey.get(key);

      return pairField ? modifiedField(pairField) : false;
    });
  };
  const reset = (field: ElementEditorField) => {
    if (field.key === 'groupMirror') {
      handleMirrorChange(field, 'keep');
      finish();

      return;
    }
    if (field.key === 'groupLayerOrder') {
      restoreLayerToBaseline(field);
      finish();

      return;
    }
    const pairKeys = geometryPairKeys(field);

    if (pairKeys && pairKeys.every(key => (baseline.get(key)?.records.length ?? 0) === 0)) {
      const changes = pairKeys.flatMap(key => {
        const pairField = allFieldsByKey.get(key);
        const original = baseline.get(key);

        if (!pairField || !original || !modifiedField(pairField)) {
          return [];
        }

        return [{ field: pairField, value: original.state.value }];
      });

      if (!changes.length) {
        return;
      }
      changeMany(changes);
      pairKeys.forEach(clearError);
      pairKeys.forEach(bumpRevision);
      finish();

      return;
    }
    if (field.key === 'textHint') {
      return;
    }
    if (readOnly || Boolean(inspectField(field.key).disabledReason) || !modified(field)) {
      return;
    }
    finish();
    const original = baseline.get(field.key)!;

    if (field.key === 'pageBackgroundKind' && originalElement) {
      const beforeStates = new Map([[element, readElementEditState(element, props)]]);
      const undo = captureElementEditorSnapshot([element], props);

      try {
        restorePPTPageBackground(element, originalElement, props);
      } catch (cause) {
        undo();
        setErrors(current => ({
          ...current,
          [field.key]: cause instanceof Error ? cause.message : '还原背景失败',
        }));

        return;
      }
      const redo = captureElementEditorSnapshot([element], props);
      const update = (restore: () => void) => () => {
        restore();
        refresh(value => value + 1);
      };

      callbacks.current.onMutation?.({
        element,
        elements: [element],
        label: `还原${field.label}`,
        beforeStates,
        undo: update(undo),
        redo: update(redo),
      });
      refresh(value => value + 1);
      clearError(field.key);
      bumpRevision(field.key);
      finish();

      return;
    }
    if (field.key === 'imageFitMode' || field.key === 'imageFitPosition') {
      const before = parsePPTImageFit(original.records[0]?.attribute ?? null);
      const current = parsePPTImageFit(inspectField(field.key).value);

      if (!before || !current) {
        return;
      }
      const restoreOnlyPart =
        field.key === 'imageFitMode'
          ? before.mode !== 'fill' && before.position !== current.position
          : before.mode !== current.mode;

      if (restoreOnlyPart) {
        change(field, field.key === 'imageFitMode' ? before.mode : before.position);
        clearError(field.key);
        finish();

        return;
      }
    }
    if (!original.records.length || field.key === 'textAnchor') {
      change(field, original.state.value);
    } else {
      const targets = original.records.map(record => record.target);
      const beforeStates = new Map(targets.map(target => [target, readElementEditState(target, props)]));
      const undo = captureElementEditorSnapshot(targets, props);

      original.records.forEach(({ target, property, attribute, value, priority, hadStyle }) => {
        if (attribute === null) {
          target.removeAttribute(property);
        } else {
          target.setAttribute(property, attribute);
        }
        const style = (target as SVGElement).style;

        if (value) {
          style.setProperty(property, value, priority);
        } else {
          style.removeProperty(property);
        }
        if (!style.length && !hadStyle) {
          target.removeAttribute('style');
        }
      });
      const redo = captureElementEditorSnapshot(targets, props);
      const update = (restore: () => void) => () => {
        restore();
        refresh(value => value + 1);
      };

      callbacks.current.onMutation?.({
        element,
        elements: targets,
        label: `还原${field.label}`,
        beforeStates,
        undo: update(undo),
        redo: update(redo),
      });
    }
    clearError(field.key);
    bumpRevision(field.key);
    finish();
  };
  const panelValues = buildPanelValues(fields, element, draftValues, inspectField);

  return (
    <fieldset
      data-ppt-page-resize-pending={pageResizePending || undefined}
      disabled={readOnly || imageBusy || fontLoading}
      role="group"
      aria-label="PPT 元素编辑"
      style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
    >
      {element.localName === 'image' &&
        renderImageReplacement?.({
          element,
          disabled: readOnly,
          onBusyChange: updateImageBusy,
          transientClasses: props.transientClasses,
          onMutation: props.onMutation,
          onInteractionEnd: props.onInteractionEnd,
        })}
      <QuickEditPanel
        disabled={readOnly || imageBusy || fontLoading}
        kind="generic"
        schema={{
          id: 'ppt-svg',
          textSections: [],
          commonSections: sections,
          extraSections: [],
        }}
        values={panelValues}
        imageUploading={false}
        isCompositeStyleModified={() => false}
        onCompositeStyleChange={() => {}}
        onCompositeStyleReset={() => {}}
        onAttributeChange={() => {}}
        onImageFileChange={() => {}}
        onTextChange={() => {}}
        onInteractionEnd={finish}
        isStyleModified={property => {
          const field = byProperty.get(property);

          return Boolean(field && modified(field));
        }}
        onStyleChange={(field, value) => {
          const target = byProperty.get(field.property);

          if (!target) {
            return;
          }
          change(target, value);
        }}
        onStyleReset={field => {
          const target = byProperty.get(field.property);

          if (target) {
            reset(target);
          }
        }}
        onStyleBatchChange={changes =>
          changeMany(
            changes.flatMap(({ field, value }) => {
              const target = byProperty.get(field.property);

              return target ? [{ field: target, value }] : [];
            }),
          )
        }
        onStyleBatchReset={items =>
          items.forEach(field => {
            const target = byProperty.get(field.property);

            if (target) {
              reset(target);
            }
          })
        }
        getFieldOptions={field => {
          const target = byProperty.get(field.property);

          if (!target) {
            return undefined;
          }
          const state = inspectField(target.key);
          const noPaint =
            target.control === 'color' &&
            typeof state.value === 'string' &&
            state.value.trim().toLowerCase() === 'none';
          const resource = target.control === 'color' ? colorResourcePlaceholder(element, state.value) : undefined;

          return {
            placeholder: state.mixed === true ? '混合值' : noPaint ? '无' : (resource ?? '未设置'),
            opacityInputReadOnly: state.mixed === true || noPaint || Boolean(resource),
            onCancel: () => clearError(target.key),
          };
        }}
        renderField={(field, control) => {
          const fieldKey = String(field.key);

          if (fieldKey === 'x' && allFieldsByKey.has('y') && !fields.some(item => item.key === 'y')) {
            return (
              <PPTSvgGeometryPairField
                primaryKey="x"
                secondaryKey="y"
                primaryLabel="X"
                secondaryLabel="Y"
                allFieldsByKey={allFieldsByKey}
                element={element}
                readOnly={readOnly}
                presentation={presentation}
                errors={errors}
                inspectField={inspectField}
                onChange={change}
                onInteractionEnd={finish}
                onClearError={clearError}
              />
            );
          }
          if (fieldKey === 'width' && allFieldsByKey.has('height') && !fields.some(item => item.key === 'height')) {
            return (
              <PPTSvgGeometryPairField
                primaryKey="width"
                secondaryKey="height"
                primaryLabel="宽度"
                secondaryLabel="高度"
                allFieldsByKey={allFieldsByKey}
                element={element}
                readOnly={readOnly}
                presentation={presentation}
                errors={errors}
                inspectField={inspectField}
                onChange={change}
                onInteractionEnd={finish}
                onClearError={clearError}
              />
            );
          }
          const target = byProperty.get(field.property)!;

          return (
            <PPTSvgInspectorField
              field={field}
              target={target}
              control={control}
              element={element}
              state={inspectField(target.key)}
              error={errors[target.key]}
              revision={fieldRevisions[target.key] ?? 0}
              readOnly={readOnly}
              presentation={presentation}
              panelValues={panelValues}
              mirrorValue={currentMirrorValue}
              layerValue={currentLayerValue}
              TextArea={TextArea}
              onChange={change}
              onMirrorChange={value => handleMirrorChange(target, value)}
              onLayerSelect={value => handleLayerSelect(target, value)}
              onInteractionEnd={finish}
              onClearError={clearError}
              onBumpRevision={bumpRevision}
            />
          );
        }}
      />
    </fieldset>
  );
}

/** Display and modify properties of SVG elements or the entire page. */
export function PPTSvgInspector(props: PPTSvgInspectorProps) {
  const [identity, setIdentity] = useState({
    element: props.element,
    revision: 0,
  });
  let current = identity;

  if (identity.element !== props.element) {
    current = { element: props.element, revision: identity.revision + 1 };
    setIdentity(current);
  }
  const nativeObject = props.element ? readPPTNativeObject(props.element) : undefined;

  if (nativeObject) {
    return props.renderNativeObject ? (
      props.renderNativeObject(nativeObject)
    ) : (
      <div role="status" aria-label={nativeObject.label} data-ppt-native-object={nativeObject.kind}>
        <strong>{nativeObject.label}</strong>
        <p>{nativeObject.description}</p>
      </div>
    );
  }
  if (
    !props.element ||
    !matchesElementEditorSchema(
      props.element.localName === 'svg'
        ? (props.pageSchema ?? PPT_PAGE_SCHEMA)
        : (props.createElementSchema?.(props.element) ?? PPT_ELEMENT_SCHEMA),
      props.element,
    )
  ) {
    return null;
  }

  return <InspectorSession key={current.revision} {...props} element={props.element} />;
}
