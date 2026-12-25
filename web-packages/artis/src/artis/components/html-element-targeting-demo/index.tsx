import { CloseOutlined, EditOutlined, RobotOutlined, UndoOutlined } from '@ant-design/icons';
import { Button, Empty, Input, Segmented, Space, Tag } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { message } from '@/ui';
import {
  diffTailwindV3ClassName,
  getTailwindV3TokenCandidates,
  getTailwindV3Config,
  inspectHtmlAuthoredStyle,
  normalizeHtmlComputedStyleValue,
} from '@galacean/design-system/html-style-authoring';
import type { TailwindAuthoringContext } from '@galacean/design-system/html-style-authoring';
import { createElementMutationSession, inspectElementStyleValue } from '@galacean/design-system/element-editor';
import type { ElementMutationChange, ElementStyleEditOptions } from '@galacean/design-system/element-editor';
import {
  clearHtmlTailwindStatePreview,
  HTML_INLINE_TEXT_EDITING_CLASS,
  HtmlElementQuickEditPanel,
  HTML_CARD_DESIGN_MODE_PATCH_KIND,
  HTML_TAILWIND_STATE_PREVIEW_CLASS,
  renderHtmlTailwindContextPreview,
  startHtmlInlineTextEdit,
} from '@galacean/design-system-ui';
import type {
  HtmlCompositeStyleKind,
  HtmlCompositeStyleValues,
  HtmlInlineTextEditSession,
  HtmlQuickEditValues,
  HtmlStyleFieldSchema,
  HtmlTargetKind,
} from '@galacean/design-system-ui';
import type {
  HTMLCardElementTargetingApi,
  HtmlElementTargetSelection,
} from '@galacean/artis';
import styles from './index.module.less';

type TargetSelection = HtmlElementTargetSelection
type TargetingApi = HTMLCardElementTargetingApi

type HtmlCardRuntime = {
  elementTargeting: TargetingApi;
  patch?: (id: string, patch: unknown) => boolean;
}

type HtmlElementTargetingDemoProps = {
  htmlCard?: HtmlCardRuntime;
  selectedItemId?: string;
}

type PanelMode = 'quick' | 'ai'

type ActiveContext = Required<TailwindAuthoringContext>
type HtmlQuickEditStyleValueKey = Exclude<
  keyof HtmlQuickEditValues,
  'alt' | 'imageSrc' | 'text'
>

const TARGETING_RUNTIME_CLASSES = new Set([
  'artis-html-element-target-hovered',
  'artis-html-element-target-selected',
  HTML_INLINE_TEXT_EDITING_CLASS,
  HTML_TAILWIND_STATE_PREVIEW_CLASS,
]);

const OPPOSITE_POSITION_FIELDS: Partial<
  Record<string, { key: HtmlQuickEditStyleValueKey; property: string }>
> = {
  bottom: { key: 'top', property: 'top' },
  left: { key: 'right', property: 'right' },
  right: { key: 'left', property: 'left' },
  top: { key: 'bottom', property: 'bottom' },
};

const STYLE_VALUE_MAP = {
  aspectRatio: 'aspect-ratio',
  backgroundColor: 'background-color', borderColor: 'border-color', borderRadius: 'border-radius',
  borderTopLeftRadius: 'border-top-left-radius', borderTopRightRadius: 'border-top-right-radius', borderBottomRightRadius: 'border-bottom-right-radius', borderBottomLeftRadius: 'border-bottom-left-radius',
  borderStyle: 'border-style', borderWidth: 'border-width', bottom: 'bottom', boxShadow: 'box-shadow', color: 'color', display: 'display',
  fontFamily: 'font-family', fontSize: 'font-size', fontWeight: 'font-weight', height: 'height',
  left: 'left', letterSpacing: 'letter-spacing', lineHeight: 'line-height', margin: 'margin',
  marginBottom: 'margin-bottom', marginLeft: 'margin-left', marginRight: 'margin-right', marginTop: 'margin-top',
  maxHeight: 'max-height', maxWidth: 'max-width', minHeight: 'min-height', minWidth: 'min-width',
  objectFit: 'object-fit', objectPosition: 'object-position', opacity: 'opacity', outlineColor: 'outline-color', outlineStyle: 'outline-style',
  outlineWidth: 'outline-width', overflow: 'overflow', padding: 'padding', paddingBottom: 'padding-bottom',
  paddingLeft: 'padding-left', paddingRight: 'padding-right', paddingTop: 'padding-top', position: 'position',
  right: 'right', textAlign: 'text-align', top: 'top', width: 'width', zIndex: 'z-index', alignItems: 'align-items', flexDirection: 'flex-direction', flexWrap: 'flex-wrap',
  gap: 'gap', gridTemplateColumns: 'grid-template-columns', justifyContent: 'justify-content',
} as const satisfies Record<HtmlQuickEditStyleValueKey, string>;

function readStyle (selection: TargetSelection, property: string, context?: ActiveContext): string {
  const authored = inspectHtmlAuthoredStyle(selection.element, property, {
    context,
    tailwindConfig: getTailwindV3Config(selection.element.ownerDocument),
  })?.value;

  if (authored) {
    return authored;
  }
  const computed = selection.styles.computed[property] ??
    selection.element.ownerDocument.defaultView
      ?.getComputedStyle(selection.element)
      .getPropertyValue(property)
      .trim() ?? '';

  return normalizeHtmlComputedStyleValue(property, computed, {
    direction: selection.styles.computed.direction ||
      (selection.element.ownerDocument.defaultView
        ?.getComputedStyle(selection.element)
        .direction ?? 'ltr'),
  });
}

function readPixelValue (value: string): number | null {
  const parsed = Number.parseFloat(value);

  return Number.isFinite(parsed) ? parsed : null;
}

function createValues (selection: TargetSelection, context: ActiveContext): HtmlQuickEditValues {
  const styleValues = Object.fromEntries(
    Object.entries(STYLE_VALUE_MAP).map(([key, property]) => [key, readStyle(selection, property, context)]),
  ) as Record<HtmlQuickEditStyleValueKey, string>;

  return {
    ...styleValues,
    alt: selection.element.getAttribute('alt') || '',
    imageSrc: selection.element.getAttribute('src') || '',
    opacity: readPixelValue(styleValues.opacity),
    text: selection.textContent || '',
  };
}

function targetKind (selection: TargetSelection): HtmlTargetKind {
  if (selection.tagName === 'img') {
    return 'image';
  }

  return selection.capabilities.canEditText ? 'text' : 'generic';
}

function elementPathLabel (element: Element): string {
  const tag = element.localName;

  if (element.id) {
    return `${tag}#${element.id}`;
  }
  const editId = element.getAttribute('data-edit-id');

  if (editId) {
    return `${tag}[data-edit-id]`;
  }
  const className = Array.from(element.classList).find(
    name => !TARGETING_RUNTIME_CLASSES.has(name) && !name.startsWith('artis-'),
  );

  return className ? `${tag}.${className}` : tag;
}

function selectionElementPath (element: Element): Element[] {
  const path: Element[] = [];
  let current: Element | null = element;

  while (
    current &&
    current !== current.ownerDocument.body &&
    current !== current.ownerDocument.documentElement
  ) {
    if (!current.hasAttribute('data-editor-ignore')) {
      path.unshift(current);
    }
    current = current.parentElement;
  }

  return path;
}

export function HtmlElementTargetingDemo ({
  htmlCard,
  selectedItemId,
}: HtmlElementTargetingDemoProps) {
  const [activeCardId, setActiveCardId] = useState<string>();
  const [selection, setSelection] = useState<TargetSelection | null>(null);
  const [mode, setMode] = useState<PanelMode>('quick');
  const [context, setContext] = useState<ActiveContext>({ breakpoint: 'base', state: 'default' });
  const [values, setValues] = useState<HtmlQuickEditValues | null>(null);
  const [aiRequest, setAiRequest] = useState('');
  const [revision, setRevision] = useState(0);
  const undoStackRef = useRef<(() => void)[]>([]);
  const inlineTextSessionRef = useRef<HtmlInlineTextEditSession | null>(null);
  const mutationSessionsRef = useRef(new WeakMap<Element, ReturnType<typeof createElementMutationSession>>());
  const originalClassRef = useRef('');

  const exit = useCallback((save = false) => {
    if (save) {
      inlineTextSessionRef.current?.commit();
    } else {
      inlineTextSessionRef.current?.cancel();
    }
    inlineTextSessionRef.current = null;
    if (!save) {
      while (undoStackRef.current.length) {
        undoStackRef.current.pop()?.();
      }
    }
    if (activeCardId) {
      htmlCard?.patch?.(activeCardId, {
        action: save ? 'save' : 'exit',
        kind: HTML_CARD_DESIGN_MODE_PATCH_KIND,
      });
    }
    htmlCard?.elementTargeting.exit();
    setActiveCardId(undefined);
    setSelection(null);
    undoStackRef.current = [];
  }, [activeCardId, htmlCard]);

  useEffect(() => {
    if (!htmlCard) {
      return undefined;
    }

    return htmlCard.elementTargeting.on('selectionchange', next => {
      inlineTextSessionRef.current?.commit();
      inlineTextSessionRef.current = null;
      if (next) {
        renderHtmlTailwindContextPreview(next.element, context);
      }
      setSelection(next);
      setValues(next ? createValues(next, context) : null);
      setAiRequest('');
      undoStackRef.current = [];
      originalClassRef.current = next?.element.getAttribute('class') || '';
      setRevision(value => value + 1);
    });
  }, [context, htmlCard]);

  useEffect(() => {
    if (!activeCardId) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const target = event.target;

        if (
          target instanceof Element &&
          target.closest('[data-artis-element-targeting-ui]')
        ) {
          return;
        }
        event.preventDefault();
        exit();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);

    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [activeCardId, exit]);

  useEffect(() => {
    if (activeCardId && selectedItemId !== activeCardId) {
      exit();
    }
  }, [activeCardId, exit, selectedItemId]);

  const enter = useCallback(() => {
    if (!htmlCard || !selectedItemId) {
      message.warning('请先选中一个 HTML Card');

      return;
    }
    const entered = htmlCard.elementTargeting.enter(selectedItemId, {
      namespace: 'html',
      excludeSelector: 'svg',
      selectableRoot: 'body',
      sourceFile: `${selectedItemId}.html`,
    });

    if (!entered) {
      message.warning('当前选中项不是可选择元素的 HTML Card');

      return;
    }
    setActiveCardId(selectedItemId);
    setMode('quick');
  }, [htmlCard, selectedItemId]);

  const applyText = useCallback((value: string) => {
    if (!selection?.capabilities.canEditText) {
      return;
    }
    const element = selection.element;
    const previous = element.textContent ?? '';

    undoStackRef.current.push(() => {
      element.textContent = previous;
      setValues(current => current ? { ...current, text: previous } : current);
    });
    element.textContent = value;
    setValues(current => current ? { ...current, text: value } : current);
    setRevision(current => current + 1);
  }, [selection]);

  const beginInlineTextEdit = useCallback((activatedSelection: TargetSelection) => {
    const element = activatedSelection.element;
    const targetWindow = element.ownerDocument.defaultView;

    if (
      !activatedSelection.capabilities.canEditText ||
      !targetWindow ||
      !(element instanceof targetWindow.HTMLElement) ||
      inlineTextSessionRef.current?.isActive()
    ) {
      return;
    }
    const editingElement = element;

    inlineTextSessionRef.current = startHtmlInlineTextEdit(editingElement, {
      onCancel: () => {
        inlineTextSessionRef.current = null;
        setValues(current => current
          ? { ...current, text: editingElement.textContent || '' }
          : current);
        setRevision(current => current + 1);
      },
      onCommit: ({ beforeHtml, value }) => {
        inlineTextSessionRef.current = null;
        if (editingElement.innerHTML !== beforeHtml) {
          undoStackRef.current.push(() => {
            editingElement.innerHTML = beforeHtml;
            setValues(current => current
              ? { ...current, text: editingElement.textContent || '' }
              : current);
          });
        }
        setValues(current => current ? { ...current, text: value } : current);
        setRevision(current => current + 1);
      },
      onInput: value => {
        setValues(current => current ? { ...current, text: value } : current);
        setRevision(current => current + 1);
      },
    });
  }, []);

  useEffect(() => {
    if (!activeCardId || !htmlCard) {
      return undefined;
    }

    return htmlCard.elementTargeting.on('activate', beginInlineTextEdit);
  }, [activeCardId, beginInlineTextEdit, htmlCard]);

  useEffect(() => {
    if (!activeCardId || !selection) {
      return undefined;
    }
    const targetWindow = selection.element.ownerDocument.defaultView;
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target;

      if (
        event.key !== 'F2' ||
        (target instanceof Element && (
          target.matches('input, textarea, select') ||
          target.closest('[contenteditable="true"]')
        ))
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      beginInlineTextEdit(selection);
    };
    const windows = new Set<Window>([window]);

    if (targetWindow) {
      windows.add(targetWindow);
    }
    windows.forEach(currentWindow => currentWindow.addEventListener('keydown', handleKeyDown, true));

    return () => windows.forEach(currentWindow => currentWindow.removeEventListener('keydown', handleKeyDown, true));
  }, [activeCardId, beginInlineTextEdit, selection]);

  const getMutationSession = useCallback((element: Element) => {
    let session = mutationSessionsRef.current.get(element);

    if (!session) {
      session = createElementMutationSession(element, { transientClasses: TARGETING_RUNTIME_CLASSES });
      mutationSessionsRef.current.set(element, session);
    }

    return session;
  }, []);

  const applyStyleBatch = useCallback((changes: {field: HtmlStyleFieldSchema; value: string | number | null; classToken?: string;detachToken?:boolean}[]) => {
    if (!selection || !changes.length) {
      return;
    }
    const options = {context, tailwindConfig:getTailwindV3Config(selection.element.ownerDocument)};
    const writes: ElementMutationChange[] = changes.flatMap(({field,value,classToken,detachToken}) => {
      const opposite = value ? OPPOSITE_POSITION_FIELDS[field.property]?.property : undefined;

      return [
        ...(opposite ? [{binding:{kind:'style' as const,property:opposite},value:'',options}] : []),
        {binding:{kind:'style' as const,property:field.property},value,options:{...options,detachToken,...(classToken ? {tailwindClassToken:classToken} : {})}},
      ];
    });
    const transaction = getMutationSession(selection.element).apply(writes);

    if (!transaction.changed) {
      return;
    }
    undoStackRef.current.push(transaction.undo);
    setValues(createValues(selection, context));
    setRevision(current => current + 1);
  }, [context, getMutationSession, selection]);

  const applyStyle = useCallback((field: HtmlStyleFieldSchema, value: string, classToken?: string,editOptions?:ElementStyleEditOptions) => {
    applyStyleBatch([{field,value,classToken,...editOptions}]);
  }, [applyStyleBatch]);

  const undo = useCallback(() => {
    undoStackRef.current.pop()?.();
    if (selection) {
      setValues(createValues(selection, context));
    }
    setRevision(current => current + 1);
  }, [context, selection]);

  const authoringState = useMemo(() => {
    void revision;
    if (!selection) {
      return [];
    }

    return ['color', 'background-color', 'font-size', 'width', 'padding', 'border-radius', 'opacity']
      .map(property => inspectHtmlAuthoredStyle(selection.element, property, {
        context,
        tailwindConfig: getTailwindV3Config(selection.element.ownerDocument),
      }))
      .filter(Boolean);
  }, [context, revision, selection]);

  const classDiff = useMemo(() => {
    void revision;

    return selection
      ? diffTailwindV3ClassName(
        originalClassRef.current,
        selection.element.getAttribute('class') || '',
        { ignoredTokens: TARGETING_RUNTIME_CLASSES },
      )
      : undefined;
  }, [revision, selection]);

  const selectionPath = useMemo(() => {
    void revision;

    return selection ? selectionElementPath(selection.element) : [];
  }, [revision, selection]);

  useEffect(() => {
    const element = selection?.element;

    if (!element) {
      return undefined;
    }
    renderHtmlTailwindContextPreview(element, context);

    return () => clearHtmlTailwindStatePreview(element);
  }, [context, revision, selection?.element]);

  const aiContext = useMemo(() => selection ? {
    attributes: selection.attributes,
    locator: selection.locator,
    selector: selection.selector,
    selectorIndex: selection.selectorIndex,
    sourceFile: selection.sourceFile,
    tagName: selection.tagName,
    textContent: selection.textContent,
  } : null, [selection]);

  const resetStyleBatch = useCallback((fields: HtmlStyleFieldSchema[]) => {
    if (!selection) {
      return;
    }
    const properties = new Set(fields.flatMap(field => {
      const opposite = OPPOSITE_POSITION_FIELDS[field.property]?.property;

      return [field.property, ...(opposite ? [opposite] : [])];
    }));
    const options = {context, tailwindConfig:getTailwindV3Config(selection.element.ownerDocument)};
    const transaction = getMutationSession(selection.element).reset([...properties].map(property => ({binding:{kind:'style',property},options})));

    if (!transaction?.changed) {
      return;
    }
    undoStackRef.current.push(transaction.undo);
    setValues(createValues(selection, context));
    setRevision(current => current + 1);
  }, [context, getMutationSession, selection]);

  const resetStyle = useCallback((field: HtmlStyleFieldSchema) => resetStyleBatch([field]), [resetStyleBatch]);
  const isStyleModified = (property: string) => Boolean(selection && mutationSessionsRef.current.get(selection.element)?.isStyleModified(property, {context}));

  const applyCompositeStyle = useCallback((kind: HtmlCompositeStyleKind, next: HtmlCompositeStyleValues) => {
    const fields = [
      {control:'text',key:kind === 'border' ? 'borderWidth' : 'outlineWidth',label:'宽度',property:kind+'-width'},
      {control:'text',key:kind === 'border' ? 'borderStyle' : 'outlineStyle',label:'样式',property:kind+'-style'},
      {control:'color',key:kind === 'border' ? 'borderColor' : 'outlineColor',label:'颜色',property:kind+'-color'},
    ] satisfies HtmlStyleFieldSchema[];

    applyStyleBatch(fields.map((field,index) => ({field,value:[next.width,next.style,next.color][index]})));
  }, [applyStyleBatch]);

  return (
    <>
      <Button
        icon={<EditOutlined />}
        type={activeCardId ? 'primary' : 'default'}
        onClick={activeCardId ? () => exit() : enter}
      >
        {activeCardId ? '退出元素选择' : 'HTML 元素选择'}
      </Button>

      {activeCardId && (
        <div className={styles.modeHint}>点击选择元素，双击文字直接编辑，Esc 退出</div>
      )}

      {activeCardId && (
        <aside className={styles.panel} data-artis-element-targeting-ui>
          <header className={styles.header}>
            <div>
              <strong>Element targeting</strong>
              <span>{activeCardId}</span>
            </div>
            <Button
              aria-label="退出元素选择"
              icon={<CloseOutlined />}
              size="small"
              type="text"
              onClick={() => exit()}
            />
          </header>
          <div className={styles.modeSwitch}>
            <Segmented<PanelMode>
              block
              options={[
                { icon: <EditOutlined />, label: '快捷编辑', value: 'quick' },
                { icon: <RobotOutlined />, label: 'AI 上下文', value: 'ai' },
              ]}
              value={mode}
              onChange={setMode}
            />
          </div>

          {!selection ? (
            <Empty
              className={styles.empty}
              description="在 HTML Card 中点击一个元素"
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            />
          ) : (
            <div
              className={styles.body}
              data-artis-element-targeting-scroll-container
            >
              <nav aria-label="HTML 元素层级" className={styles.breadcrumbs}>
                {selectionPath.map((element, index) => {
                  const label = elementPathLabel(element);
                  const current = element === selection.element;

                  return (
                    <span key={`${index}-${label}`}>
                      <button
                        aria-current={current ? 'true' : undefined}
                        disabled={current}
                        title={label}
                        type="button"
                        onClick={() => htmlCard?.elementTargeting.select(element)}
                      >
                        {label}
                      </button>
                    </span>
                  );
                })}
              </nav>
              <div className={styles.targetMeta}>
                <Tag color="blue">{selection.tagName}</Tag>
                <strong>{selection.label}</strong>
                <code>{selection.locator.selector}</code>
              </div>

              {mode === 'quick' && values ? (
                <div className={styles.form}>
                  <HtmlElementQuickEditPanel
                    authoringContext={context}
                    classDiff={classDiff}
                    getStyleBinding={property => {
                      const style = inspectHtmlAuthoredStyle(selection.element, property, {
                        context,
                        tailwindConfig: getTailwindV3Config(selection.element.ownerDocument),
                      });

                      return style ? { classToken: style.classToken, source: style.source } : { source: 'computed' };
                    }}
                    getStyleInspection={(property,value)=>inspectElementStyleValue(selection.element,property,value,{context})}
                    getStyleSource={property => inspectHtmlAuthoredStyle(selection.element, property, {
                      context,
                      tailwindConfig: getTailwindV3Config(selection.element.ownerDocument),
                    })?.source ?? 'computed'}
                    getStyleTokenOptions={property => getTailwindV3TokenCandidates(
                      property,
                      getTailwindV3Config(selection.element.ownerDocument),
                      context,
                    )}
                    imageUploading={false}
                    isCompositeStyleModified={kind => [
                      `${kind}-width`, `${kind}-style`, `${kind}-color`,
                    ].some(isStyleModified)}
                    isStyleModified={isStyleModified}
                    kind={targetKind(selection)}
                    values={values}
                    onAttributeChange={(name, value) => {
                      selection.element.setAttribute(name, value);
                      setValues(current => current ? { ...current, alt: value } : current);
                    }}
                    onAuthoringContextChange={next => {
                      renderHtmlTailwindContextPreview(selection.element, next);
                      setContext(next);
                      setValues(createValues(selection, next));
                    }}
                    onCompositeStyleChange={applyCompositeStyle}
                    onCompositeStyleReset={kind => resetStyleBatch([
                      { control: 'text', key: kind === 'border' ? 'borderWidth' : 'outlineWidth', label: '宽度', property: `${kind}-width` },
                      { control: 'text', key: kind === 'border' ? 'borderStyle' : 'outlineStyle', label: '样式', property: `${kind}-style` },
                      { control: 'color', key: kind === 'border' ? 'borderColor' : 'outlineColor', label: '颜色', property: `${kind}-color` },
                    ])}
                    onImageFileChange={() => message.info('Demo 不上传图片，仅验证 HTML 编辑 SDK')}
                    onInteractionEnd={() => undefined}
                    onStyleChange={(field, value,editOptions) => applyStyle(field, value === null ? '' : String(value),undefined,editOptions)}
                    onStyleBatchChange={applyStyleBatch}
                    onStyleBatchReset={resetStyleBatch}
                    onStyleReset={resetStyle}
                    onStyleTokenChange={(field, option) => applyStyle(field, option.value, option.classToken)}
                    onTextChange={applyText}
                  />
                  <div className={styles.authoringState}>
                    <strong>作者样式</strong>
                    {authoringState.length ? authoringState.map(style => style && (
                      <code key={style.property}>
                        {style.property}: {style.value}
                        <em>{style.source}{style.classToken ? ` · ${style.classToken}` : ''}</em>
                      </code>
                    )) : <span>当前元素没有显式 inline/Tailwind 样式</span>}
                    <code>class: {selection.element.getAttribute('class') || '—'}</code>
                    <code>style: {selection.element.getAttribute('style') || '—'}</code>
                  </div>
                  <Space className={styles.actions}>
                    <Button
                      disabled={!undoStackRef.current.length}
                      icon={<UndoOutlined />}
                      onClick={undo}
                    >
                      撤销
                    </Button>
                    <Button onClick={() => htmlCard?.elementTargeting.clear()}>
                      取消选择
                    </Button>
                    <Button type="primary" onClick={() => exit(true)}>
                      保存并退出
                    </Button>
                  </Space>
                </div>
              ) : (
                <div className={styles.aiPanel}>
                  <Input.TextArea
                    placeholder="描述修改意图，Demo 会展示提交给 Agent 的元素上下文"
                    rows={4}
                    value={aiRequest}
                    onChange={event => setAiRequest(event.currentTarget.value)}
                  />
                  <pre>{JSON.stringify(aiContext, null, 2)}</pre>
                  <Button
                    block
                    disabled={!aiRequest.trim()}
                    icon={<RobotOutlined />}
                    type="primary"
                    onClick={() => {
                      console.log('HTML element AI patch request', {
                        context: aiContext,
                        request: aiRequest.trim(),
                      });
                      message.success('AI patch 请求已输出到控制台');
                      exit();
                    }}
                  >
                    模拟发送 AI patch 请求
                  </Button>
                </div>
              )}
            </div>
          )}
        </aside>
      )}
    </>
  );
}
