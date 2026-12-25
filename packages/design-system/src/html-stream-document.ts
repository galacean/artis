import { html, parse, serialize } from 'parse5';
import type { DefaultTreeAdapterMap } from 'parse5';

/** A stream of HTML content with an updated version number. */
export type HtmlStreamDocumentPart = {
  content: string;
  revision: number;
}

/** When merging streaming HTML content into a standalone document, the necessary fragments and resource information are required. */
export type FinalizeHtmlStreamDocumentInput = {
  parts: readonly HtmlStreamDocumentPart[];
  replacements?: Readonly<Record<string, string>>;
}

type HtmlNode = DefaultTreeAdapterMap['node']
type HtmlElement = DefaultTreeAdapterMap['element']
type HtmlParentNode = DefaultTreeAdapterMap['parentNode']
type HtmlTemplate = DefaultTreeAdapterMap['template']

const PICTURE_KEY_ATTRIBUTE = 'data-hm-html-picture-key';
const RESOLVED_ATTRIBUTE = 'data-hm-image-resolved';
const MEDIA_SOURCE_TAGS = new Set([
  'audio',
  'embed',
  'iframe',
  'img',
  'source',
  'video',
]);

function isElement (node: HtmlNode): node is HtmlElement {
  return 'tagName' in node && Array.isArray(node.attrs);
}

function isParentNode (node: HtmlNode): node is HtmlParentNode {
  return 'childNodes' in node && Array.isArray(node.childNodes);
}

function isTemplate (element: HtmlElement): element is HtmlTemplate {
  return element.tagName === 'template' && 'content' in element;
}

function readAttribute (element: HtmlElement, name: string): string | undefined {
  return element.attrs.find(attribute => attribute.name === name)?.value;
}

function writeAttribute (element: HtmlElement, name: string, value: string): void {
  const attribute = element.attrs.find(item => item.name === name);

  if (attribute) {
    attribute.value = value;

    return;
  }
  element.attrs.push({ name, value });
}

function cssUrl (url: string): string {
  return `url("${url.replace(/["\\\n\r]/g, character => `\\${character}`)}")`;
}

function writeBackgroundImage (element: HtmlElement, url: string): void {
  const currentStyle = readAttribute(element, 'style') || '';
  const styleWithoutBackground = currentStyle
    .replace(/(?:^|;)\s*background-image\s*:[^;]*/gi, '')
    .replace(/^\s*;+|;+\s*$/g, '');

  writeAttribute(
    element,
    'style',
    `${styleWithoutBackground}${styleWithoutBackground ? ';' : ''}background-image:${cssUrl(url)}`,
  );
}

function applyReplacement (element: HtmlElement, url: string): void {
  if (element.tagName === 'picture') {
    visitElements(element, child => {
      if (child !== element && (child.tagName === 'source' || child.tagName === 'img')) {
        applyReplacement(child, url);
      }
    });
  } else if (element.tagName === 'object') {
    writeAttribute(element, 'data', url);
  } else if (MEDIA_SOURCE_TAGS.has(element.tagName)) {
    writeAttribute(element, 'src', url);
    if (element.tagName === 'img' || element.tagName === 'source') {
      writeAttribute(element, 'srcset', url);
    }
  } else if (element.namespaceURI === html.NS.HTML) {
    writeBackgroundImage(element, url);
  } else {
    writeAttribute(element, 'data-hm-image-url', url);
  }
  writeAttribute(element, RESOLVED_ATTRIBUTE, 'true');
}

function visitElements (node: HtmlNode, visitor: (element: HtmlElement) => void): void {
  if (isElement(node)) {
    visitor(node);
  }
  if (!isParentNode(node)) {
    return;
  }
  node.childNodes.forEach(child => {
    visitElements(child, visitor);
  });
  if (isElement(node) && isTemplate(node)) {
    visitElements(node.content, visitor);
  }
}

function finalizeParsedDocument (
  document: DefaultTreeAdapterMap['document'],
  replacements: Readonly<Record<string, string>>,
): void {
  const visit = (node: HtmlNode): void => {
    if (!isParentNode(node)) {
      return;
    }
    node.childNodes = node.childNodes.filter(child => {
      if (
        isElement(child) &&
        child.tagName === 'template' &&
        readAttribute(child, 'data-hm-html-pictures') !== undefined
      ) {
        return false;
      }
      visit(child);

      return true;
    });
    if (isElement(node) && isTemplate(node)) {
      visit(node.content);
    }
  };

  visit(document);
  visitElements(document, element => {
    const key = readAttribute(element, PICTURE_KEY_ATTRIBUTE)?.trim();
    const replacement = key ? replacements[key] : undefined;

    if (replacement) {
      applyReplacement(element, replacement);
    }
  });
}

function orderedHtml (parts: readonly HtmlStreamDocumentPart[]): string {
  if (parts.length === 0) {
    throw new Error('HTML stream 至少需要一个分片');
  }
  const ordered = [...parts].sort((left, right) => left.revision - right.revision);

  ordered.forEach((part, index) => {
    const expectedRevision = index + 1;

    if (!Number.isInteger(part.revision) || part.revision !== expectedRevision) {
      throw new Error(`HTML stream revision 必须从 1 连续递增，缺少 revision ${expectedRevision}`);
    }
    if (typeof part.content !== 'string') {
      throw new Error(`HTML stream revision ${part.revision} content 无效`);
    }
  });
  const html = ordered.map(part => part.content).join('');

  if (!html.trim()) {
    throw new Error('HTML stream 内容为空');
  }

  return html;
}

/** Merge consecutive HTML fragments into an independent document that does not rely on the editor's runtime. */
export function finalizeHtmlStreamDocument ({
  parts,
  replacements = {},
}: FinalizeHtmlStreamDocumentInput): string {
  const document = parse(orderedHtml(parts));

  finalizeParsedDocument(document, replacements);

  return serialize(document);
}
