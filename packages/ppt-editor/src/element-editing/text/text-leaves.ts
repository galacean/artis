/** Find the range of a continuous content in an SVG text. */
export type TextRange = { start: number; end: number };
export type TextLeaf = TextRange & { node: Text };

/**
 * Read SVG text nodes in document order, with their UTF-16 offsets relative to the paragraph. Return an empty array if no matching text is found.
 * @param text Include logical line breaks and remove SVG source code indentation.
 */
export function textLeaves(root: Element, text: string) {
  const leaves: TextLeaf[] = [];
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let offset = 0;

  while (walker.nextNode()) {
    const node = walker.currentNode as Text;

    if (!node.length) {
      continue;
    }
    if (
      node.parentNode === root &&
      root.childElementCount &&
      !node.data.trim() &&
      !text.startsWith(node.data, offset)
    ) {
      continue;
    }
    if (!node.data.replace(/\u00a0/g, '') && !text.startsWith(node.data, offset)) {
      continue;
    }
    while (text[offset] === '\n' && !text.startsWith(node.data, offset)) {
      offset++;
    }
    if (!text.startsWith(node.data, offset)) {
      return [];
    }
    leaves.push({ node, start: offset, end: offset + node.length });
    offset += node.length;
  }

  return text.slice(offset).replace(/\n/g, '') ? [] : leaves;
}
