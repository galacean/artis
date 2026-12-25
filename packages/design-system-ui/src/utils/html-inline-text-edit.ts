const EDITING_CLASS = 'artis-html-inline-text-editing';
const EDITING_STYLE_ID = 'artis-html-inline-text-editing-style';

/** The result is handled by the host after the inline text editing ends. */
export type HtmlInlineTextEditResult = {
  beforeHtml: string;
  value: string;
}

/** Control the lifecycle of text editing within the current line. */
export type HtmlInlineTextEditSession = {
  cancel: () => void;
  commit: () => void;
  isActive: () => boolean;
}

function readText (element: HTMLElement): string {
  return (element.innerText || element.textContent || '').replace(/\r\n?/g, '\n');
}

function writeText (element: HTMLElement, value: string, originalHtml: string): void {
  const template = element.ownerDocument.createElement('template');

  template.innerHTML = originalHtml;
  const breaks = Array.from(template.content.querySelectorAll('br'));
  const fallbackBreak = breaks[0];
  const fragment = element.ownerDocument.createDocumentFragment();

  value.split('\n').forEach((line, index, lines) => {
    fragment.append(element.ownerDocument.createTextNode(line));
    if (index === lines.length - 1) {
      return;
    }
    fragment.append(
      (breaks[index] || fallbackBreak)?.cloneNode(false) ||
        element.ownerDocument.createElement('br'),
    );
  });
  element.replaceChildren(fragment);
}

/** Start an inline text editing session on the target element. */
export function startHtmlInlineTextEdit (
  element: HTMLElement,
  options: {
    onCancel?: () => void;
    onCommit?: (result: HtmlInlineTextEditResult) => void;
    onInput?: (value: string) => void;
  } = {},
): HtmlInlineTextEditSession {
  const document = element.ownerDocument;
  const originalHtml = element.innerHTML;
  const originalContentEditable = element.getAttribute('contenteditable');
  const originalSpellcheck = element.getAttribute('spellcheck');
  let active = true;
  const style = document.createElement('style');

  style.id = EDITING_STYLE_ID;
  style.setAttribute('data-artis-html-element-targeting-runtime', '');
  style.textContent = `.${EDITING_CLASS}{cursor:text!important;outline:2px solid #1677ff!important;outline-offset:2px!important}`;
  document.getElementById(EDITING_STYLE_ID)?.remove();
  document.head.appendChild(style);
  element.classList.add(EDITING_CLASS);
  element.setAttribute('contenteditable', 'true');
  element.setAttribute('spellcheck', 'false');

  const cleanup = () => {
    element.removeEventListener('blur', handleBlur);
    element.removeEventListener('input', handleInput);
    element.removeEventListener('keydown', handleKeyDown);
    if (originalContentEditable === null) {
      element.removeAttribute('contenteditable');
    } else {
      element.setAttribute('contenteditable', originalContentEditable);
    }
    if (originalSpellcheck === null) {
      element.removeAttribute('spellcheck');
    } else {
      element.setAttribute('spellcheck', originalSpellcheck);
    }
    element.classList.remove(EDITING_CLASS);
    style.remove();
  };
  const commit = () => {
    if (!active) {
      return;
    }
    active = false;
    const value = readText(element);

    writeText(element, value, originalHtml);
    cleanup();
    options.onCommit?.({ beforeHtml: originalHtml, value });
  };
  const cancel = () => {
    if (!active) {
      return;
    }
    active = false;
    element.innerHTML = originalHtml;
    cleanup();
    options.onCancel?.();
  };
  const handleBlur = () => {
    commit();
  };
  const handleInput = () => options.onInput?.(readText(element));
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      event.stopPropagation();
      commit();
    }
  };

  element.addEventListener('blur', handleBlur);
  element.addEventListener('input', handleInput);
  element.addEventListener('keydown', handleKeyDown);
  element.focus();
  const selection = document.defaultView?.getSelection();

  if (selection) {
    const range = document.createRange();

    range.selectNodeContents(element);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  return { cancel, commit, isActive: () => active };
}

/** @hidden */
export const HTML_INLINE_TEXT_EDITING_CLASS = EDITING_CLASS;
