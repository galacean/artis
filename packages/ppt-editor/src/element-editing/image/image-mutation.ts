import { captureElementEditorSnapshot, readElementEditState } from '@galacean/design-system/element-editor';
import type { ElementEditorTransaction, ElementMutationOptions } from '@galacean/design-system/element-editor';
import { rootSVG } from '../svg-elements';
import { captureImageCropOrigin, imageCropWrapper } from './image-crop';
import { inheritPPTResourceOrigin, localDefinition } from '../resources/resource-definitions';

type ClipState = {
  node: Element;
  id: string;
  content: string;
  copy: Element;
  restore: () => void;
};

type ImageState = {
  scope: Element;
  restoreImage: () => void;
  restoreOrigin: () => void;
  clip?: ClipState;
};

function captureState(image: Element, options: ElementMutationOptions): ImageState {
  const scope = imageCropWrapper(image) ?? image;
  const clip = localDefinition(image, 'clip-path', ['clipPath']);

  return {
    scope,
    restoreImage: captureElementEditorSnapshot([scope], options),
    restoreOrigin: captureImageCropOrigin(image),
    ...(clip ? {
      clip: {
        node: clip,
        id: clip.id,
        content: readElementEditState(clip, options).content,
        copy: clip.cloneNode(true) as Element,
        restore: captureElementEditorSnapshot([clip], options),
      },
    } : {}),
  };
}

function hasDefinitionReference(root: Element, definition: Element, except?: Element): boolean {
  const id = definition.id;

  if (!id) {return false;}
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const url = new RegExp(`url\\(\\s*(['"]?)#${escaped}\\1\\s*\\)`, 'i');

  for (const element of [root, ...Array.from(root.querySelectorAll('*'))]) {
    if (element === except || definition.contains(element)) {continue;}
    if (element.localName === 'style' && url.test(element.textContent ?? '')) {return true;}
    for (const attribute of Array.from(element.attributes)) {
      if (url.test(attribute.value)) {return true;}
      if (['href', 'xlink:href'].includes(attribute.name) && attribute.value.trim() === `#${id}`) {return true;}
    }
  }

  return false;
}

function setClipReference(image: Element, id: string): void {
  const style = (image as SVGElement).style;
  const reference = `url(#${id})`;

  if (style?.getPropertyValue('clip-path')) {
    style.setProperty('clip-path', reference, style.getPropertyPriority('clip-path'));
  } else {
    image.setAttribute('clip-path', reference);
  }
}

function cloneClipWithUniqueIds(root: Element, state: ClipState): Element {
  const copy = state.copy.cloneNode(true) as Element;
  const ids = new Set([root.id, ...Array.from(root.querySelectorAll('[id]'), element => element.id)]);

  if (root.isConnected) {
    for (const element of Array.from(root.ownerDocument.querySelectorAll('[id]'))) {ids.add(element.id);}
  }
  const replacements = new Map<string, string>();

  for (const node of [copy, ...Array.from(copy.querySelectorAll('[id]'))]) {
    const old = node.id;

    if (!old) {continue;}
    let next = old;
    let index = 2;

    while (ids.has(next)) {next = `${old}-${index++}`;}
    ids.add(next);
    replacements.set(old, next);
    node.id = next;
  }
  for (const node of [copy, ...Array.from(copy.querySelectorAll('*'))]) {
    for (const attribute of Array.from(node.attributes)) {
      let value = attribute.value.replace(/url\(\s*(['"]?)#([^\s)'"]+)\1\s*\)/gi, (match, quote: string, id: string) =>
        replacements.has(id) ? `url(${quote}#${replacements.get(id)}${quote})` : match,
      );

      if (['href', 'xlink:href'].includes(attribute.name) && value.startsWith('#')) {
        value = replacements.has(value.slice(1)) ? `#${replacements.get(value.slice(1))}` : value;
      }
      if (value !== attribute.value) {
        if (attribute.namespaceURI) {node.setAttributeNS(attribute.namespaceURI, attribute.name, value);} else {node.setAttribute(attribute.name, value);}
      }
    }
  }
  const parent = state.node.parentNode;

  if (parent && root.contains(parent)) {parent.insertBefore(copy, state.node.nextSibling);} else {
    const defs = Array.from(root.children).find(element => element.localName === 'defs');

    if (!defs) {throw new Error('图片裁剪路径已不存在');}
    defs.append(copy);
  }
  inheritPPTResourceOrigin(copy, state.node);

  return copy;
}

/** Capture only the selected picture, its crop metadata, and its own clip resource. */
export function capturePPTImageMutation(image: Element, options: ElementMutationOptions = {}): {
  rollback: () => void;
  finish: () => ElementEditorTransaction;
} {
  const root = rootSVG(image);

  if (!root) {throw new Error('当前图片没有可编辑页面');}
  const rollback = captureElementEditorSnapshot([root], options);
  const beforeNodes = new Set([root, ...Array.from(root.querySelectorAll('*'))]);
  const before = captureState(image, options);

  return {
    rollback,
    finish: () => {
      const after = captureState(image, options);
      const temporary = new Set<Element>();

      if (after.clip && !beforeNodes.has(after.clip.node)) {temporary.add(after.clip.node);}

      const restore = (state: ImageState) => {
        const currentScope = imageCropWrapper(image) ?? image;

        state.restoreImage();
        state.restoreOrigin();
        if (currentScope !== image && currentScope !== state.scope &&
            !currentScope.children.length && !currentScope.textContent?.trim()) {currentScope.remove();}
        if (state.clip) {
          const { node, id, content } = state.clip;
          const matches = [root, ...Array.from(root.querySelectorAll('[id]'))].filter(element => element.id === id);
          const current = matches.length === 1 ? matches[0] : undefined;

          if (current === node && readElementEditState(node, options).content === content) {
            // The desired resource is still unchanged.
          } else if ((!current && !node.isConnected) || (current === node && !hasDefinitionReference(root, node, image))) {
            state.clip.restore();
          } else {
            const copy = cloneClipWithUniqueIds(root, state.clip);

            temporary.add(copy);
            setClipReference(image, copy.id);
          }
        }
        for (const definition of temporary) {
          if (root.contains(definition) && !hasDefinitionReference(root, definition)) {definition.remove();}
        }
      };

      return { undo: () => restore(before), redo: () => restore(after) };
    },
  };
}
