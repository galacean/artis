import type { ElementMutationOptions } from './element-mutation-session';

/** Save the snapshot of the DOM within the editable range, restoring it while preserving the node identities and the current transient classes specified by `options.transientClasses`. */
export function captureElementEditorSnapshot(
  elements: readonly Element[],
  options: ElementMutationOptions = {},
): () => void {
  const transient = new Set(options.transientClasses);
  const unique = [...new Set(elements)];
  const roots = unique.filter(element => !unique.some(other => other !== element && other.contains(element)));
  const positions = roots.map(node => ({ node, parent: node.parentNode, next: node.nextSibling }));
  const positionsByNode = new Map<Node, (typeof positions)[number]>(positions.map(position => [position.node, position]));
  const nodes: { node: Node; value: string | null; children: Node[]; attributes?: [string, string][] }[] = [];
  const visit = (node: Node) => {
    const attributes =
      node.nodeType === 1
        ? Array.from(
            (node as Element).attributes,
            ({ name, value }) =>
              [
                name,
                name === 'class'
                  ? value
                      .split(/\s+/)
                      .filter(token => token && !transient.has(token))
                      .join(' ')
                  : value,
              ] as [string, string],
          )
        : undefined;

    nodes.push({ node, value: node.nodeValue, children: Array.from(node.childNodes), attributes });
    node.childNodes.forEach(visit);
  };

  roots.forEach(visit);

  return () => {
    const pending = new Set(positions);
    const restorePosition = (position: (typeof positions)[number]) => {
      if (!pending.delete(position)) {return;}
      const { node, parent, next } = position;
      // Restore a captured following sibling first, even when both roots were detached.
      const following = next && positionsByNode.get(next);

      if (following) {restorePosition(following);}
      if (parent) {parent.insertBefore(node, next?.parentNode === parent ? next : null);} else {node.remove();}
    };

    positions.forEach(restorePosition);
    nodes.forEach(({ node, value, children, attributes }) => {
      if (attributes) {
        const element = node as Element;
        const decorations = Array.from(element.classList).filter(token => transient.has(token));

        Array.from(element.attributes).forEach(({ name }) => element.removeAttribute(name));
        attributes.forEach(([name, text]) => {
          if (name !== 'class' || text) {element.setAttribute(name, text);}
        });
        decorations.forEach(token => element.classList.add(token));
      } else {node.nodeValue = value;}
      while (node.firstChild) {node.removeChild(node.firstChild);}
      children.forEach(child => node.appendChild(child));
    });
  };
}
