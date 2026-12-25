import { selectAll } from 'css-select';
import { isTag, isText } from 'domhandler';
import type { AnyNode, Element } from 'domhandler';
import { parse, parseFragment } from 'parse5';
import { adapter } from 'parse5-htmlparser2-tree-adapter';

/** Perform text, attribute, style, or replacement/deletion operations on the selected element. */
export type HtmlElementPatchOperation =
  | { op: 'set-text'; value: string }
  | {
    op: 'set-attributes';
    attributes?: Readonly<Record<string, string>>;
    remove?: readonly string[];
  }
  | {
    op: 'set-styles';
    styles?: Readonly<Record<string, string>>;
    remove?: readonly string[];
  }
  | { op: 'replace-node'; html: string }
  | { op: 'remove-node' }

/** Target HTML, unique selector, and sequential modifications. */
export type ApplyHtmlElementPatchInput = {
  html: string;
  operations: readonly HtmlElementPatchOperation[];
  selector: string;
}

/** mark whether the HTML and content have changed after the modification. */
export type ApplyHtmlElementPatchResult = {
  changed: boolean;
  html: string;
}

/** Detecting errors related to selector, source location, and write content. */
export type HtmlElementPatchErrorCode =
  | 'HTML_ELEMENT_ATTRIBUTE_INVALID'
  | 'HTML_ELEMENT_FRAGMENT_INVALID'
  | 'HTML_ELEMENT_OPERATION_INVALID'
  | 'HTML_ELEMENT_SELECTOR_INVALID'
  | 'HTML_ELEMENT_SELECTOR_NOT_FOUND'
  | 'HTML_ELEMENT_SELECTOR_NOT_UNIQUE'
  | 'HTML_ELEMENT_SOURCE_UNMAPPABLE'
  | 'HTML_ELEMENT_STYLE_INVALID'
  | 'HTML_ELEMENT_URL_UNSAFE'

/** Cannot locate the target or application HTML when modifying the HTML. */
export class HtmlElementPatchError extends Error {
  constructor (
    readonly code: HtmlElementPatchErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'HtmlElementPatchError';
  }
}

type SourceRange = {
  endOffset: number;
  startOffset: number;
}

type ElementSourceLocation = SourceRange & {
  attrs?: Record<string, SourceRange>;
  endTag?: SourceRange;
  startTag?: SourceRange;
}

type SourceLocatedElement = Element & {
  sourceCodeLocation?: ElementSourceLocation;
}

type SourceEdit = SourceRange & {
  value: string;
}

const ATTRIBUTE_NAMES = new Set([
  'alt',
  'checked',
  'class',
  'decoding',
  'disabled',
  'height',
  'href',
  'id',
  'loading',
  'name',
  'placeholder',
  'poster',
  'rel',
  'role',
  'selected',
  'src',
  'srcset',
  'target',
  'title',
  'type',
  'value',
  'width',
]);

const URL_ATTRIBUTES = new Set([
  'action',
  'formaction',
  'href',
  'poster',
  'src',
  'srcset',
  'xlink:href',
]);

const STYLE_PROPERTIES = new Set([
  'align-items',
  'background-color',
  'border-color',
  'border-radius',
  'border-style',
  'border-width',
  'color',
  'display',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'gap',
  'height',
  'justify-content',
  'letter-spacing',
  'line-height',
  'margin',
  'margin-bottom',
  'margin-left',
  'margin-right',
  'margin-top',
  'max-height',
  'max-width',
  'min-height',
  'min-width',
  'object-fit',
  'opacity',
  'padding',
  'padding-bottom',
  'padding-left',
  'padding-right',
  'padding-top',
  'text-align',
  'text-decoration',
  'transform',
  'width',
]);

const REPLACEMENT_FORBIDDEN_TAGS = new Set([
  'embed',
  'iframe',
  'object',
  'script',
  'style',
]);

function patchError (
  code: HtmlElementPatchErrorCode,
  message: string,
): never {
  throw new HtmlElementPatchError(code, message);
}

function escapeText (value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function serializeEditableText (value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(escapeText)
    .join('<br>');
}

function isEditableTextChild (node: AnyNode): boolean {
  return isText(node) || (isTag(node) && node.name === 'br');
}

function escapeAttribute (value: string): string {
  return escapeText(value).replace(/"/g, '&quot;');
}

function normalizedAttributeName (value: string): string {
  const name = value.trim().toLowerCase();
  const allowed = ATTRIBUTE_NAMES.has(name) ||
    /^aria-[a-z0-9_.:-]+$/.test(name) ||
    (/^data-[a-z0-9_.:-]+$/.test(name) && !name.startsWith('data-artis-'));

  if (!allowed || name === 'style' || name.startsWith('on')) {
    patchError('HTML_ELEMENT_ATTRIBUTE_INVALID', `不允许修改 HTML 属性: ${value}`);
  }

  return name;
}

function validateUrl (attributeName: string, value: string): void {
  if (!URL_ATTRIBUTES.has(attributeName)) {
    return;
  }
  const compact = [...value].filter(character => character.charCodeAt(0) > 0x20).join('').toLowerCase();

  if (compact.includes('javascript:') || compact.includes('vbscript:')) {
    patchError('HTML_ELEMENT_URL_UNSAFE', `HTML 属性 ${attributeName} 包含不安全的 URL`);
  }
}

function normalizedStyleProperty (value: string): string {
  const property = value.trim().toLowerCase();

  if (!STYLE_PROPERTIES.has(property)) {
    patchError('HTML_ELEMENT_STYLE_INVALID', `不允许修改 CSS 属性: ${value}`);
  }

  return property;
}

function validateStyleValue (property: string, value: string): string {
  const normalized = value.trim();

  if (/expression\s*\(|javascript\s*:/i.test(normalized)) {
    patchError('HTML_ELEMENT_STYLE_INVALID', `CSS 属性 ${property} 包含不安全的值`);
  }

  return normalized;
}

function splitCssDeclarations (value: string): string[] {
  const declarations: string[] = [];
  let current = '';
  let depth = 0;
  let quote: '"' | '\'' | undefined;
  let escaped = false;

  for (const character of value) {
    if (escaped) {
      current += character;
      escaped = false;
      continue;
    }
    if (character === '\\') {
      current += character;
      escaped = true;
      continue;
    }
    if (quote) {
      current += character;
      if (character === quote) {
        quote = undefined;
      }
      continue;
    }
    if (character === '"' || character === '\'') {
      current += character;
      quote = character;
      continue;
    }
    if (character === '(') {
      depth += 1;
    }
    if (character === ')' && depth > 0) {
      depth -= 1;
    }
    if (character === ';' && depth === 0) {
      declarations.push(current);
      current = '';
      continue;
    }
    current += character;
  }
  declarations.push(current);

  return declarations;
}

function parseInlineStyle (value: string): Map<string, string> {
  const styles = new Map<string, string>();

  splitCssDeclarations(value).forEach(declaration => {
    const separator = declaration.indexOf(':');

    if (separator <= 0) {
      return;
    }
    const property = declaration.slice(0, separator).trim().toLowerCase();
    const propertyValue = declaration.slice(separator + 1).trim();

    if (property && propertyValue) {
      styles.set(property, propertyValue);
    }
  });

  return styles;
}

function serializeInlineStyle (styles: ReadonlyMap<string, string>): string {
  return Array.from(styles, ([property, value]) => `${property}: ${value}`).join('; ');
}

function walkElements (node: AnyNode, visit: (element: Element) => void): void {
  if (isTag(node)) {
    visit(node);
  }
  if ('children' in node && Array.isArray(node.children)) {
    node.children.forEach(child => {
      walkElements(child, visit);
    });
  }
}

function validateReplacementFragment (fragmentHtml: string): void {
  if (!fragmentHtml.trim()) {
    patchError('HTML_ELEMENT_FRAGMENT_INVALID', 'replace-node 的 HTML 片段不能为空');
  }
  const fragment = parseFragment(fragmentHtml, { treeAdapter: adapter });
  const meaningful = fragment.children.filter(node =>
    !isText(node) || node.data.trim().length > 0,
  );

  if (meaningful.length !== 1 || !isTag(meaningful[0])) {
    patchError('HTML_ELEMENT_FRAGMENT_INVALID', 'replace-node 必须包含单一根元素');
  }
  walkElements(meaningful[0], element => {
    if (REPLACEMENT_FORBIDDEN_TAGS.has(element.name)) {
      patchError('HTML_ELEMENT_FRAGMENT_INVALID', `replace-node 不允许包含 <${element.name}>`);
    }
    Object.entries(element.attribs).forEach(([name, value]) => {
      if (name.startsWith('on')) {
        patchError('HTML_ELEMENT_FRAGMENT_INVALID', `replace-node 不允许包含事件属性 ${name}`);
      }
      validateUrl(name, value);
    });
  });
}

function resolveTarget (html: string, selector: string): SourceLocatedElement {
  if (!selector.trim()) {
    patchError('HTML_ELEMENT_SELECTOR_INVALID', 'HTML 元素 selector 不能为空');
  }
  const document = parse(html, {
    sourceCodeLocationInfo: true,
    treeAdapter: adapter,
  });
  let matches: Element[];

  try {
    matches = selectAll(selector, document.children);
  } catch {
    patchError('HTML_ELEMENT_SELECTOR_INVALID', `HTML 元素 selector 无法解析: ${selector}`);
  }
  if (matches.length === 0) {
    patchError('HTML_ELEMENT_SELECTOR_NOT_FOUND', 'HTML 元素 selector 未命中任何元素');
  }
  if (matches.length !== 1) {
    patchError(
      'HTML_ELEMENT_SELECTOR_NOT_UNIQUE',
      `HTML 元素 selector 必须唯一命中，实际命中 ${matches.length} 个元素`,
    );
  }

  return matches[0] as SourceLocatedElement;
}

function assertRange (range: SourceRange | undefined, label: string): SourceRange {
  if (!range || !Number.isInteger(range.startOffset) || !Number.isInteger(range.endOffset)) {
    patchError('HTML_ELEMENT_SOURCE_UNMAPPABLE', `${label} 无法映射回 HTML 源码`);
  }

  return range;
}

function startTagInsertOffset (html: string, startTag: SourceRange): number {
  const source = html.slice(startTag.startOffset, startTag.endOffset);
  const closing = /\/?\s*>$/.exec(source);

  if (!closing) {
    patchError('HTML_ELEMENT_SOURCE_UNMAPPABLE', '目标元素起始标签无法映射回 HTML 源码');
  }

  return startTag.startOffset + closing.index;
}

function applySourceEdits (html: string, edits: readonly SourceEdit[]): string {
  const ordered = [...edits].sort((left, right) => right.startOffset - left.startOffset);
  let previousStart = html.length;
  let result = html;

  ordered.forEach(edit => {
    if (edit.startOffset < 0 || edit.endOffset < edit.startOffset || edit.endOffset > previousStart) {
      patchError('HTML_ELEMENT_OPERATION_INVALID', 'HTML 元素操作产生了重叠的源码修改');
    }
    result = result.slice(0, edit.startOffset) + edit.value + result.slice(edit.endOffset);
    previousStart = edit.startOffset;
  });

  return result;
}

function terminalOperation (
  operations: readonly HtmlElementPatchOperation[],
): Extract<HtmlElementPatchOperation, { op: 'replace-node' | 'remove-node' }> | undefined {
  const terminal = operations.find(operation =>
    operation.op === 'replace-node' || operation.op === 'remove-node',
  );

  if (terminal && operations.length !== 1) {
    patchError('HTML_ELEMENT_OPERATION_INVALID', `${terminal.op} 必须是当前 patch 的唯一操作`);
  }

  return terminal;
}

function validateOperations (operations: readonly HtmlElementPatchOperation[]): void {
  operations.forEach(operation => {
    if (!operation || typeof operation !== 'object') {
      patchError('HTML_ELEMENT_OPERATION_INVALID', 'HTML 元素 patch 操作必须是对象');
    }
    if (operation.op === 'set-text') {
      if (typeof operation.value !== 'string') {
        patchError('HTML_ELEMENT_OPERATION_INVALID', 'set-text 的 value 必须是字符串');
      }

      return;
    }
    if (operation.op === 'set-attributes') {
      if (operation.attributes !== undefined &&
          (!operation.attributes || typeof operation.attributes !== 'object' ||
            Array.isArray(operation.attributes))) {
        patchError('HTML_ELEMENT_OPERATION_INVALID', 'set-attributes 的 attributes 必须是对象');
      }
      if (operation.remove !== undefined && !Array.isArray(operation.remove)) {
        patchError('HTML_ELEMENT_OPERATION_INVALID', 'set-attributes 的 remove 必须是数组');
      }
      if (operation.remove?.some(value => typeof value !== 'string')) {
        patchError('HTML_ELEMENT_OPERATION_INVALID', 'set-attributes 的 remove 只能包含字符串');
      }

      return;
    }
    if (operation.op === 'set-styles') {
      if (operation.styles !== undefined &&
          (!operation.styles || typeof operation.styles !== 'object' ||
            Array.isArray(operation.styles))) {
        patchError('HTML_ELEMENT_OPERATION_INVALID', 'set-styles 的 styles 必须是对象');
      }
      if (operation.remove !== undefined && !Array.isArray(operation.remove)) {
        patchError('HTML_ELEMENT_OPERATION_INVALID', 'set-styles 的 remove 必须是数组');
      }
      if (operation.remove?.some(value => typeof value !== 'string')) {
        patchError('HTML_ELEMENT_OPERATION_INVALID', 'set-styles 的 remove 只能包含字符串');
      }

      return;
    }
    if (operation.op === 'replace-node') {
      if (typeof operation.html !== 'string') {
        patchError('HTML_ELEMENT_OPERATION_INVALID', 'replace-node 的 html 必须是字符串');
      }

      return;
    }
    if (operation.op !== 'remove-node') {
      patchError('HTML_ELEMENT_OPERATION_INVALID', 'HTML 元素 patch 包含未知操作');
    }
  });
}

/**
 * Modify the unique matching element in order and return the new HTML.
 * @throws Throws HtmlElementPatchError when the selector is invalid, the matched count is not one, or the operation is invalid.
 */
export function applyHtmlElementPatch ({
  html,
  operations,
  selector,
}: ApplyHtmlElementPatchInput): ApplyHtmlElementPatchResult {
  if (typeof html !== 'string' || !html.trim()) {
    patchError('HTML_ELEMENT_OPERATION_INVALID', '待修改 HTML 不能为空');
  }
  // Validate the runtime boundary without narrowing the typed readonly union
  // to Array.isArray's any[] inside the operation handlers below.
  const inputOperations: unknown = operations;

  if (!Array.isArray(inputOperations) || inputOperations.length === 0 || inputOperations.length > 16) {
    patchError('HTML_ELEMENT_OPERATION_INVALID', 'HTML 元素 patch 操作数量必须在 1 到 16 之间');
  }
  validateOperations(operations);

  const target = resolveTarget(html, selector);
  const location = target.sourceCodeLocation;
  const targetRange = assertRange(location, '目标元素');
  const terminal = terminalOperation(operations);

  if (terminal) {
    if (terminal.op === 'replace-node') {
      validateReplacementFragment(terminal.html);
    }
    const nextHtml = html.slice(0, targetRange.startOffset) +
      (terminal.op === 'replace-node' ? terminal.html : '') +
      html.slice(targetRange.endOffset);

    return { changed: nextHtml !== html, html: nextHtml };
  }

  const nextAttributes = new Map(Object.entries(target.attribs));
  const changedAttributes = new Set<string>();
  let nextText: string | undefined;

  operations.forEach(operation => {
    if (operation.op === 'set-text') {
      if (
        REPLACEMENT_FORBIDDEN_TAGS.has(target.name) ||
        target.children.some(child => !isEditableTextChild(child))
      ) {
        patchError('HTML_ELEMENT_OPERATION_INVALID', 'set-text 只允许修改由文本和换行组成的安全元素');
      }
      nextText = operation.value;

      return;
    }
    if (operation.op === 'set-attributes') {
      operation.remove?.forEach((value: string) => {
        const name = normalizedAttributeName(value);

        nextAttributes.delete(name);
        changedAttributes.add(name);
      });
      Object.entries(operation.attributes || {}).forEach(([rawName, value]) => {
        const name = normalizedAttributeName(rawName);

        if (typeof value !== 'string') {
          patchError('HTML_ELEMENT_ATTRIBUTE_INVALID', `HTML 属性 ${name} 的值必须是字符串`);
        }
        validateUrl(name, value);
        nextAttributes.set(name, value);
        changedAttributes.add(name);
      });

      return;
    }
    if (operation.op === 'set-styles') {
      const styles = parseInlineStyle(nextAttributes.get('style') || '');

      operation.remove?.forEach((value: string) => styles.delete(normalizedStyleProperty(value)));
      Object.entries(operation.styles || {}).forEach(([rawProperty, value]) => {
        const property = normalizedStyleProperty(rawProperty);

        if (typeof value !== 'string') {
          patchError('HTML_ELEMENT_STYLE_INVALID', `CSS 属性 ${property} 的值必须是字符串`);
        }
        const normalizedValue = validateStyleValue(property, value);

        if (normalizedValue) {
          styles.set(property, normalizedValue);
        } else {
          styles.delete(property);
        }
      });
      const style = serializeInlineStyle(styles);

      if (style) {
        nextAttributes.set('style', style);
      } else {
        nextAttributes.delete('style');
      }
      changedAttributes.add('style');
    }
  });

  const edits: SourceEdit[] = [];

  if (nextText !== undefined) {
    const startTag = assertRange(location?.startTag, '目标元素起始标签');
    const endTag = assertRange(location?.endTag, '目标元素结束标签');

    edits.push({
      startOffset: startTag.endOffset,
      endOffset: endTag.startOffset,
      value: serializeEditableText(nextText),
    });
  }

  if (changedAttributes.size > 0) {
    const startTag = assertRange(location?.startTag, '目标元素起始标签');
    const additions: string[] = [];

    changedAttributes.forEach(name => {
      const range = location?.attrs?.[name];
      const value = nextAttributes.get(name);

      if (range) {
        edits.push({
          ...range,
          value: value === undefined ? '' : `${name}="${escapeAttribute(value)}"`,
        });
      } else if (value !== undefined) {
        additions.push(`${name}="${escapeAttribute(value)}"`);
      }
    });
    if (additions.length > 0) {
      const offset = startTagInsertOffset(html, startTag);

      edits.push({
        startOffset: offset,
        endOffset: offset,
        value: ` ${additions.join(' ')}`,
      });
    }
  }

  const nextHtml = applySourceEdits(html, edits);

  return { changed: nextHtml !== html, html: nextHtml };
}
