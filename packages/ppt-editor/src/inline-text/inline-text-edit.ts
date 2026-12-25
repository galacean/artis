import type { ElementEditorMutation, ElementEditorSession } from '@galacean/design-system/element-editor';
import { readPPTElement } from '../element-editing/read-element';
import { mapTextAnchorToAlign } from '../element-editing/style-value';
import { readPPTMultilineText } from '../element-editing/text/multiline-text';
import { countTextGraphemes, createTextHitMap, currentLine, setTextSelection } from './text-hit';
import type { TextPoint } from './text-hit';
import { createTextInputTracker, readInputText } from './text-input';
import type { TextEdit } from './text-input';
import { fitTextPreview, renderTextPreview } from './text-preview';
import {
  applyRangeStyle,
  inlineSelections,
  publishSelection,
  readRangeStyles,
  replaceRangeText,
  textLeaves,
} from './text-range';
import type { TextRange } from './text-range';

const HIDDEN_CLASS = 'artis-html-inline-text-editing';
const DEFAULT_OVERLAY_SELECTOR =
  '[role="dialog"][aria-modal="true"], dialog[open], .ant-popover:not(.ant-popover-hidden), .hmd-popover:not(.hmd-popover-hidden), .ant-select-dropdown:not(.ant-select-dropdown-hidden), .hmd-select-dropdown:not(.hmd-select-dropdown-hidden)';
const PANEL_SELECTOR =
  '[data-ppt-range-panel], [data-ppt-inspector], [data-artis-element-targeting-scroll-container], [data-ppt-field-editor], .ant-popover, .hmd-popover, .ant-select-dropdown, .hmd-select-dropdown';

const INLINE_STYLES = `
  svg .${HIDDEN_CLASS},svg .${HIDDEN_CLASS} *{outline:none!important}
  #artis-html-target-annotations :is([data-state="selected"],[data-state="hover"]){display:none!important}
  body:has([data-ppt-inline-text]:is([data-draft],[data-preview])) svg .${HIDDEN_CLASS},body:has([data-ppt-inline-text]:is([data-draft],[data-preview])) svg .${HIDDEN_CLASS} *{visibility:hidden!important}
  [data-ppt-inline-text]{outline:1.5px solid #6a34ff!important;outline-offset:1px;cursor:text;user-select:text!important}
  [data-ppt-inline-text] ::selection,[data-ppt-inline-text]::selection{background:rgba(106,52,255,.22)}
  [data-ppt-inline-text]:not([data-draft]),[data-ppt-inline-text]:not([data-draft]) *{color:transparent!important;caret-color:transparent!important;text-decoration:none!important}
  [data-ppt-inline-text]:not([data-draft]) ::selection,[data-ppt-inline-text]:not([data-draft])::selection{background:transparent;color:transparent}
  .ppt-text-highlight{background:rgba(106,52,255,.22)}
  .ppt-text-caret{background:#6a34ff;animation:ppt-blink 1.2s steps(1) infinite}
  @keyframes ppt-blink{65%{opacity:0}}
`;

const FORMAT_SHORTCUTS: Record<
  string,
  { key: string; toggle: (values: Record<string, unknown>) => string }
> = {
  b: {
    key: 'fontWeight',
    toggle: v => (v.fontWeight === 'bold' || Number(v.fontWeight) >= 600 ? '400' : '700'),
  },
  i: {
    key: 'fontStyle',
    toggle: v => (v.fontStyle === 'italic' ? 'normal' : 'italic'),
  },
  u: {
    key: 'textDecoration',
    toggle: v => (v.textDecoration === 'underline' ? 'none' : 'underline'),
  },
};

function createRuntimeNode<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  attrs: Record<string, string>,
  styles?: Partial<CSSStyleDeclaration>,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);

  node.setAttribute('data-artis-html-element-targeting-runtime', '');
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  if (styles) {
    Object.assign(node.style, styles);
  }

  return node;
}

/** The callback receives notifications for host editing state, submission, or cancellation. */
export interface PPTInlineTextEditCallbacks {
  point?: TextPoint;
  transientClasses?: Iterable<string>;
  openOverlaySelector?: string;
  onWarning?: (text: string) => void;
  onDraftChange: (pending: boolean) => void;
  onMutation?: (mutation: ElementEditorMutation) => void;
  onFinish: () => void;
}

/** Start editing text within slides with a callback to pass the changes to the host. */
export function startPPTInlineTextEdit(session: ElementEditorSession, callbacks: PPTInlineTextEditCallbacks) {
  const element = session.element as SVGGraphicsElement;
  const multilineValue =
    element.localName === 'text' && element.childElementCount > 0 ? readPPTMultilineText(element) : undefined;
  const isMultiline = multilineValue !== undefined;

  if (
    !['text', 'tspan'].includes(element.localName) ||
    (element.childElementCount > 0 && !isMultiline) ||
    element.hasAttribute('data-pptx-inline-formula') ||
    readPPTElement(element).readOnlyReason
  ) {
    return undefined;
  }
  const matrix = element.getScreenCTM?.();
  const rect = element.getBoundingClientRect();

  if (
    !matrix ||
    ![matrix.a, matrix.b, matrix.c, matrix.d].every(Number.isFinite) ||
    Math.abs(matrix.b) > 1e-8 ||
    Math.abs(matrix.c) > 1e-8 ||
    matrix.a <= 0 ||
    matrix.d <= 0 ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return undefined;
  }
  const document = element.ownerDocument;
  const computed = document.defaultView?.getComputedStyle(element);

  if (computed?.fill?.startsWith('url(')) {
    return undefined;
  }
  const mutationOptions = callbacks.transientClasses ? { transientClasses: callbacks.transientClasses } : undefined;
  const overlaySelector = callbacks.openOverlaySelector ?? DEFAULT_OVERLAY_SELECTOR;
  let original = isMultiline ? multilineValue : (element.textContent ?? '');
  const readCurrent = () => (element.childElementCount ? readPPTMultilineText(element) : (element.textContent ?? ''));
  const scalePx = (raw: string | undefined) => {
    if (!raw || raw === 'normal') {
      return undefined;
    }
    const trimmed = raw.trim();
    const px = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))px$/i.exec(trimmed);

    return px ? `${Number.parseFloat(px[1]) * matrix.d}px` : trimmed;
  };
  const lineHeightRaw = isMultiline ? session.inspect('lineHeight').value : undefined;
  const style = createRuntimeNode(document, 'style', {});

  style.textContent = INLINE_STYLES;
  document.head.appendChild(style);
  const proxy = createRuntimeNode(
    document,
    'div',
    {
      'data-ppt-inline-text': '',
      'data-editor-ignore': '',
      'data-artis-element-targeting-ui': '',
      'data-artis-style-draft': 'clean',
      'aria-label': '编辑 PPT 文字',
      contenteditable: 'plaintext-only',
      spellcheck: 'false',
    },
    {
      position: 'fixed',
      zIndex: '2147483647',
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      minWidth: `${rect.width}px`,
      minHeight: `${rect.height}px`,
      whiteSpace: 'pre',
      textAlign: mapTextAnchorToAlign(element.getAttribute('text-anchor') || computed?.textAnchor),
      color: computed?.fill || 'currentColor',
      fontFamily: computed?.fontFamily,
      fontSize: computed?.fontSize ? `${Number.parseFloat(computed.fontSize) * matrix.d}px` : undefined,
      fontWeight: computed?.fontWeight,
      fontStyle: computed?.fontStyle,
      letterSpacing: scalePx(computed?.letterSpacing),
      lineHeight: (typeof lineHeightRaw === 'string' && lineHeightRaw.trim() ? scalePx(lineHeightRaw) : undefined) ?? 'normal',
    },
  );

  proxy.tabIndex = 0;
  document.body.appendChild(proxy);
  const marks = createRuntimeNode(
    document,
    'div',
    { 'data-editor-ignore': '', 'aria-hidden': 'true' },
    { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '2147483647' },
  );

  document.body.appendChild(marks);
  const preview = marks.cloneNode(false) as HTMLElement;

  marks.before(preview);
  element.classList.add(HIDDEN_CLASS);
  const input = createTextInputTracker(proxy, original);

  let composing = false;
  let active = true;
  let range: TextRange = { start: original.length, end: original.length };
  let map: ReturnType<typeof createTextHitMap>;
  let anchor = range.start;
  let baseline: ReturnType<typeof readRangeStyles> | undefined;
  let panelActive = false;
  const host = document.defaultView?.frameElement?.ownerDocument ?? document;
  const value = () => readInputText(proxy);
  const focusOffset = () => (anchor === range.start ? range.end : range.start);
  const setDraft = (pending: boolean) => {
    proxy.setAttribute('data-artis-style-draft', pending ? 'pending' : 'clean');
    callbacks.onDraftChange(pending);
  };
  const restoreSelection = () => {
    if (!active || composing || document.activeElement !== proxy) {
      return;
    }
    if (document !== host && host.activeElement !== document.defaultView?.frameElement) {
      return;
    }
    panelActive = false;
    setTextSelection(proxy, anchor, focusOffset());
  };

  const unbinders: (() => void)[] = [];
  const on = (target: EventTarget | null | undefined, type: string, fn: EventListener, capture = false) => {
    if (!target) {
      return;
    }
    target.addEventListener(type, fn, capture);
    unbinders.push(() => target.removeEventListener(type, fn, capture));
  };

  const cleanup = () => {
    if (!active) {
      return;
    }
    active = false;
    unbinders.forEach(off => off());
    input.dispose();
    marks.remove();
    preview.remove();
    publishSelection(element);
    proxy.remove();
    style.remove();
    element.classList.remove(HIDDEN_CLASS);
    callbacks.onDraftChange(false);
    callbacks.onFinish();
  };

  const valid = () => {
    if (composing) {
      return false;
    }
    if (!element.isConnected || readCurrent() !== original || readPPTElement(element).readOnlyReason) {
      callbacks.onWarning?.('页面节点已变化，请取消当前输入后重新选择');

      return false;
    }
    if (value().length > 5000) {
      callbacks.onWarning?.('文字内容不能超过 5000 个字符');

      return false;
    }
    if (element.localName === 'tspan' && value() !== original && value().includes('\n')) {
      callbacks.onWarning?.('当前 SVG 文字不支持直接换行');

      return false;
    }

    return true;
  };

  const flush = () => {
    if (!valid()) {
      return false;
    }
    const next = value();

    if (next === original) {
      return true;
    }
    try {
      session.endInteraction();
      const mutation = callbacks.onMutation
        ? replaceRangeText(element, original, next, input.record(next), mutationOptions)
        : undefined;

      if (mutation) {
        callbacks.onMutation?.(mutation);
      } else {
        session.apply([{ key: element.childElementCount ? 'multilineText' : 'text', value: next }]);
      }
      original = next;
      input.reset(next);
      setDraft(false);

      return true;
    } catch (error) {
      callbacks.onWarning?.(error instanceof Error ? error.message : '文字修改失败');

      return false;
    } finally {
      session.endInteraction();
    }
  };

  const commit = () => {
    if (!active) {
      return true;
    }
    if (!flush()) {
      return false;
    }
    cleanup();

    return true;
  };

  const position = (source: Element, text: string) => {
    const box = source.getBoundingClientRect();

    map = createTextHitMap(source, text);
    proxy.toggleAttribute('data-draft', !map);
    Object.assign(proxy.style, {
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${Math.max(2, box.width)}px`,
      height: `${box.height}px`,
      minWidth: '',
      minHeight: '',
    });
  };

  const previewDraft = (next: string, edits?: readonly TextEdit[]) => {
    marks.replaceChildren();
    preview.replaceChildren();
    proxy.removeAttribute('data-preview');
    proxy.removeAttribute('data-draft');
    if (next === original) {
      const box = element.getBoundingClientRect();
      const { clientWidth, clientHeight } = document.documentElement;

      if (
        !clientWidth ||
        !clientHeight ||
        (box.left >= 0 && box.top >= 0 && box.right <= clientWidth && box.bottom <= clientHeight)
      ) {
        position(element, original);

        return;
      }
    }
    map = undefined;
    if (next && next.length <= 5000 && element.localName === 'text' && typeof element.getBBox === 'function') {
      try {
        const copy = renderTextPreview(preview, element, matrix, original, next, edits, callbacks.transientClasses);

        position(copy, next);
        if (map) {
          proxy.setAttribute('data-preview', '');

          return;
        }
      } catch {
        // The structure is incomplete, but multiple lines of input can still be edited. The validation will provide reasons.
      }
      preview.replaceChildren();
    }
    if (next === original) {
      position(element, original);
    } else {
      proxy.setAttribute('data-draft', '');
    }
  };

  const render = () => {
    const leaves = textLeaves(element, original);

    proxy.replaceChildren();
    let offset = 0;

    for (const { node, start, end } of leaves) {
      if (start > offset) {
        proxy.append(original.slice(offset, start));
      }
      const span = document.createElement('span');
      const css = document.defaultView?.getComputedStyle(node.parentElement!);

      if (css) {
        Object.assign(span.style, {
          color: css.fill,
          opacity: css.fillOpacity,
          fontFamily: css.fontFamily,
          fontSize: scalePx(css.fontSize),
          fontStyle: css.fontStyle,
          fontWeight: css.fontWeight,
          letterSpacing: scalePx(css.letterSpacing),
          textDecoration: css.textDecorationLine,
        });
      }
      span.textContent = node.data;
      proxy.append(span);
      offset = end;
    }
    if (offset < original.length) {
      proxy.append(original.slice(offset));
    }
    if (original.endsWith('\n')) {
      proxy.append(document.createElement('br'));
    }
    previewDraft(original, []);
  };

  const publish = () => {
    const selected = range;
    const collapsed = selected.start === selected.end;
    const content = value();
    const target = collapsed ? currentLine(content, selected.start) : selected;
    const first = content.slice(0, target.start).split('\n').length;
    const last = content.slice(0, Math.max(target.start, target.end - 1)).split('\n').length;
    const lineScope = first === last ? `第 ${first} 行` : `第 ${first}–${last} 行`;
    const draft = preview.querySelector('text');

    if (draft && fitTextPreview(draft, focusOffset())) {
      position(draft, content);
    }
    const styles = readRangeStyles(draft ?? element, draft ? content : original, target);

    baseline ??= styles;
    map?.paint(marks, range);
    publishSelection(element, {
      styles,
      range: target,
      initial: baseline,
      lineScope,
      scope: collapsed
        ? `当前行 · ${lineScope}`
        : `已选 ${countTextGraphemes(content.slice(target.start, target.end))} 字`,
      apply: (key, next, restore) => {
        if (!active || selected !== range || !flush()) {
          return;
        }
        if (!restore && !styles.mixed.has(key) && styles.values[key] === next) {
          return;
        }
        const mutation = applyRangeStyle(
          element,
          original,
          target,
          key,
          next,
          restore ? baseline?.runs[key] : undefined,
          mutationOptions,
        );

        if (mutation || draft || proxy.hasAttribute('data-draft')) {
          render();
          restoreSelection();
          publish();
        }

        return mutation;
      },
    });
  };

  const readSelection = () => {
    const selection = document.getSelection();

    if (!active || panelActive || composing || !selection?.rangeCount) {
      return;
    }
    const current = selection.getRangeAt(0);

    if (!proxy.contains(current.commonAncestorContainer)) {
      return;
    }
    const prefix = document.createRange();

    prefix.selectNodeContents(proxy);
    prefix.setEnd(current.startContainer, current.startOffset);
    const start = prefix.toString().length;
    const end = start + current.toString().length;

    anchor = selection.anchorNode === current.startContainer && selection.anchorOffset === current.startOffset ? start : end;
    if (range.start === start && range.end === end && baseline) {
      return;
    }
    range = { start, end };
    baseline = undefined;
    publish();
  };

  const place = (point: TextPoint, extend = false) => {
    if (!map) {
      return;
    }
    const hit = map.hit(point);

    setTextSelection(proxy, extend ? anchor : hit.start, hit.end);
    readSelection();
  };

  const pointerTarget = document.defaultView ?? document;

  on(
    pointerTarget,
    'click',
    event => {
      if (!proxy.contains(event.target as Node)) {
        return;
      }
      event.stopPropagation();
      if ((event as MouseEvent).detail >= 2) {
        place(event as MouseEvent);
      }
    },
    true,
  );
  on(
    pointerTarget,
    'pointerdown',
    event => {
      if (!active) {
        return;
      }
      const target = event.target as Node | null;

      if (target && proxy.contains(target)) {
        event.stopPropagation();
        panelActive = false;
        const pointer = event as PointerEvent;

        if (map && !composing && pointer.button === 0) {
          pointer.preventDefault();
          proxy.focus({ preventScroll: true });
          proxy.setPointerCapture?.(pointer.pointerId);
          place(pointer, pointer.shiftKey);
        }

        return;
      }
      if (document !== host) {
        commit();
      }
    },
    true,
  );
  on(
    host,
    'pointerdown',
    event => {
      const target = event.target as Element | null;

      if (target && proxy.contains(target)) {
        return;
      }
      if (target?.closest?.(PANEL_SELECTOR)) {
        readSelection();
        panelActive = true;
      } else {
        commit();
      }
    },
    true,
  );
  for (const keyTarget of new Set([host.defaultView, document.defaultView])) {
    on(
      keyTarget,
      'keydown',
      raw => {
        const event = raw as KeyboardEvent;

        if (
          !active ||
          event.key !== 'Escape' ||
          event.defaultPrevented ||
          composing ||
          event.isComposing ||
          event.keyCode === 229 ||
          host.querySelector(overlaySelector)
        ) {
          return;
        }
        const target = event.target as Element | null;

        if (target?.closest?.('[data-artis-style-draft="pending"]') && !proxy.contains(target)) {
          return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        cleanup();
      },
      true,
    );
  }
  on(document, 'selectionchange', readSelection);
  on(proxy, 'focus', () => queueMicrotask(() => panelActive && restoreSelection()));
  on(proxy, 'input', () => {
    const next = value();

    previewDraft(next, input.record(next));
    baseline = undefined;
    readSelection();
    map?.paint(marks, range);
    setDraft(composing || next !== original);
  });
  on(proxy, 'compositionstart', () => {
    composing = true;
    setDraft(true);
  });
  on(proxy, 'compositionend', () => {
    composing = false;
    readSelection();
    setDraft(value() !== original);
  });
  on(proxy, 'blur', () => !panelActive && commit());
  on(proxy, 'pointermove', raw => {
    const event = raw as PointerEvent;

    if (proxy.hasPointerCapture?.(event.pointerId) && event.buttons & 1) {
      place(event, true);
    }
  });
  on(proxy, 'keydown', raw => {
    const event = raw as KeyboardEvent;

    if (composing || event.isComposing || event.keyCode === 229) {
      return;
    }
    if (panelActive) {
      restoreSelection();
    }
    const key = event.key.toLowerCase();
    const mod = event.metaKey || event.ctrlKey;
    const shortcut = mod && !event.shiftKey && !event.altKey ? FORMAT_SHORTCUTS[key] : undefined;

    if (shortcut) {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) {
        return;
      }
      readSelection();
      const selection = inlineSelections.get(element);

      if (!selection) {
        return;
      }
      try {
        const mutation = selection.apply(shortcut.key, shortcut.toggle(selection.styles.values));

        if (mutation) {
          callbacks.onMutation?.(mutation);
        }
      } catch (error) {
        callbacks.onWarning?.(error instanceof Error ? error.message : '修改文字样式失败');
      }

      return;
    }
    if (mod && key === 'a') {
      event.preventDefault();
      event.stopPropagation();
      document.getSelection()?.selectAllChildren(proxy);
      readSelection();
    } else if (mod && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      commit();
    }
  });

  render();
  proxy.focus({ preventScroll: true });
  if (callbacks.point && map) {
    place(callbacks.point);
  } else {
    setTextSelection(proxy, anchor, anchor);
  }
  publish();

  return { commit, cancel: cleanup, isActive: () => active };
}
