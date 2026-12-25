import { captureElementEditorSnapshot } from '@galacean/design-system/element-editor';
import type { ElementEditorFieldHandler, ElementEditorValue } from '@galacean/design-system/element-editor';
import { PPTElementEditError } from '../../types';
import { imageCropWrapper } from '../image/image-crop';
import { assertEditable, readOnlyReason, restoreAttributes, rootSVG, SVG_NAMESPACE } from '../svg-elements';
import { clipPathContractReason, clipShape, createClipPath, fitClipPathToImage } from './clipping/clips';
import { replaceRoundedClipRect } from './clipping/rounded-clip-path';
import { roundedClipNeedsPath } from './clipping/rounded-clip-resize';
import { createEffectFilter, filterContractReason } from './filters';
import { createMarker, markerContractReason, markerStrokeColor } from './markers';
import { gradientContractReason } from './paint/gradients';
import { createGradient, createPresetPattern, patternPresetReason } from './paint/paint-resources';
import {
  ensureEditableLocalDefinition,
  insertDefinition,
  localDefinition,
  readUrlReference,
  referenceValue,
  setLocalReference,
  uniqueDefinitionId,
} from './resource-definitions';
import { useReferenceId, useReferenceReason } from './use-reference';

const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink';

function localReferenceReason(element: Element, value: ElementEditorValue, property: string): string | undefined {
  const id = String(value ?? '').trim();

  if (!id || id === 'none') {
    return undefined;
  }
  if (element.localName === 'image' && property === 'filter' && element.hasAttribute('clip-path')) {
    return '带裁剪的图片不能同时设置 filter，请把效果放到精确的图片外层组合';
  }
  if (element.localName === 'image' && property === 'clip-path' && element.hasAttribute('filter')) {
    return '已有 filter 的图片不能同时裁剪，请先移除图片效果';
  }
  if (id.startsWith('__create-')) {
    const allowed =
      property === 'fill'
        ? ['__create-linear', '__create-radial', '__create-pattern']
        : property === 'stroke'
          ? ['__create-linear', '__create-radial']
          : property === 'filter'
            ? ['__create-shadow', '__create-glow']
            : property === 'clip-path'
              ? ['__create-rect', '__create-ellipse', '__create-path']
              : [];

    return allowed.includes(id) ? undefined : '不支持创建此填充资源';
  }
  if (!/^[\w:.-]+$/.test(id)) {
    return '资源 ID 无效';
  }
  const root = rootSVG(element);
  const matches = root ? [root, ...Array.from(root.querySelectorAll('[id]'))].filter(candidate => candidate.id === id) : [];

  if (matches.length > 1) {
    return '资源 ID 在当前页面重复';
  }
  const definition = matches[0];
  const expectedTags =
    property === 'clip-path'
      ? ['clipPath']
      : property === 'filter'
        ? ['filter']
        : property === 'fill'
          ? ['linearGradient', 'radialGradient', 'pattern']
          : ['linearGradient', 'radialGradient'];

  if (!definition || !expectedTags.includes(definition.localName)) {
    return property === 'filter'
      ? '页面中不存在这个效果'
      : property === 'fill' || property === 'stroke'
        ? '页面中不存在这个填充资源'
        : '页面中不存在这个裁剪路径';
  }
  if (root?.isConnected && root.ownerDocument.getElementById(id) !== definition) {
    return '资源引用被页面外的同名元素遮挡';
  }
  if (property === 'filter') {
    const filterReason = filterContractReason(definition);

    if (filterReason) {
      return filterReason;
    }
  }
  if (property === 'clip-path') {
    const clipReason = clipPathContractReason(definition, imageCropWrapper(element) ? undefined : element);

    if (clipReason) {
      return clipReason;
    }
  }
  if ((property === 'fill' || property === 'stroke') && definition.localName !== 'pattern') {
    const gradientReason = gradientContractReason(definition);

    if (gradientReason) {
      return gradientReason;
    }
  }
  if (definition.localName === 'pattern') {
    const patternReason = patternPresetReason(definition);

    if (patternReason) {
      return patternReason;
    }
  }
  if (rootSVG(definition) !== rootSVG(element)) {
    return '资源必须定义在当前页面';
  }

  return undefined;
}

export const PPT_LOCAL_REFERENCE_FIELD_HANDLER: ElementEditorFieldHandler = {
  targets: (element, binding) => {
    const root = binding.property === 'clip-path' ? rootSVG(element) : undefined;

    return root ? [element, root] : [element];
  },
  read: (element, { property = '' }) => {
    const reason = readOnlyReason(element);
    const raw = referenceValue(element, property);

    if (reason) {
      return { value: null, disabledReason: reason };
    }
    if (!raw || raw === 'none') {
      return { value: 'none' };
    }
    const match = readUrlReference(raw);

    if (!match && ['fill', 'stroke'].includes(property) && !/^url\s*\(/i.test(raw)) {
      return { value: 'none' };
    }

    return match ? { value: match } : { value: null, disabledReason: '当前不是受支持的同页资源引用' };
  },
  validate: (element, value, binding) => localReferenceReason(element, value, binding.property ?? ''),
  apply: (element, value, { property = '' }, context) => {
    assertEditable(element);
    const reason = localReferenceReason(element, value, property);

    if (reason) {
      throw new PPTElementEditError('VALUE', reason);
    }
    const id = String(value ?? '').trim();

    if (id.startsWith('__create-')) {
      const root = rootSVG(element);

      if (!root) {
        throw new PPTElementEditError('TARGET', '当前页面没有可创建资源的 SVG 根节点');
      }
      const undo = captureElementEditorSnapshot([root], context);

      try {
        const document = element.ownerDocument;
        const kind = id.slice('__create-'.length);
        const prefix =
          property === 'fill'
            ? kind === 'pattern'
              ? 'ppt-pattern'
              : `ppt-${kind}-fill`
            : property === 'filter'
              ? `ppt-${kind}`
              : property === 'clip-path'
                ? `ppt-${kind}-clip`
                : `ppt-${kind}-stroke`;
        const definitionId = uniqueDefinitionId(root, prefix);
        const definition =
          property === 'filter'
            ? createEffectFilter(document, definitionId, kind === 'glow' ? 'glow' : 'shadow')
            : property === 'clip-path'
              ? (() => {
                  const clip = createClipPath(
                    document,
                    definitionId,
                    kind === 'ellipse' ? 'ellipse' : kind === 'path' ? 'path' : 'rect',
                  );

                  fitClipPathToImage(clip, element);

                  return clip;
                })()
              : kind === 'pattern'
                ? createPresetPattern(document, definitionId)
                : createGradient(document, kind === 'radial' ? 'radialGradient' : 'linearGradient', definitionId);

        insertDefinition(root, definition);
        setLocalReference(element, property, definitionId);
        if (property === 'clip-path') {
          const wrapper = imageCropWrapper(element);

          if (wrapper) {
            wrapper.setAttribute('data-pptx-crop', '1');
          }
        }

        return {
          undo,
          redo: captureElementEditorSnapshot([root], context),
        };
      } catch (error) {
        undo();
        throw error;
      }
    }
    const cropWrapper = property === 'clip-path' ? imageCropWrapper(element) : undefined;

    if (property === 'clip-path' && cropWrapper && id && id !== 'none') {
      const root = rootSVG(element);

      if (!root) {
        throw new PPTElementEditError('TARGET', '当前页面没有 SVG 根节点');
      }
      const undo = captureElementEditorSnapshot([root], context);

      try {
        element.setAttribute(property, `url(#${id})`);
        cropWrapper.setAttribute('data-pptx-crop', '1');
        const editable = ensureEditableLocalDefinition(element, property, ['clipPath']);
        const definition = editable?.definition ?? element.ownerDocument.getElementById(id);

        if (!definition) {
          throw new PPTElementEditError('VALUE', '裁剪路径不存在');
        }
        fitClipPathToImage(definition, element);
        if (roundedClipNeedsPath(element, definition)) {
          const shape = clipShape(definition);

          if (shape) {
            replaceRoundedClipRect(shape);
          }
        }

        return {
          undo,
          redo: captureElementEditorSnapshot([root], context),
        };
      } catch (error) {
        undo();
        throw error;
      }
    }
    if (property === 'clip-path' && id && id !== 'none') {
      const root = rootSVG(element);

      if (!root) {
        throw new PPTElementEditError('TARGET', '当前页面没有 SVG 根节点');
      }
      const undo = captureElementEditorSnapshot([root], context);

      try {
        setLocalReference(element, property, id);
        const definition = localDefinition(element, property, ['clipPath']);

        if (definition && roundedClipNeedsPath(element, definition)) {
          const editable = ensureEditableLocalDefinition(element, property, ['clipPath']);
          const shape = editable && clipShape(editable.definition);

          if (shape) {
            replaceRoundedClipRect(shape);
          }
        }

        return { undo, redo: captureElementEditorSnapshot([root], context) };
      } catch (error) {
        undo();
        throw error;
      }
    }
    if (property === 'clip-path' && (!id || id === 'none')) {
      const wrapper = imageCropWrapper(element);

      if (wrapper?.getAttribute('data-pptx-crop') === '1') {
        const root = rootSVG(element);

        if (!root) {
          throw new PPTElementEditError('TARGET', '当前页面没有 SVG 根节点');
        }
        const undo = captureElementEditorSnapshot([root], context);

        try {
          element.removeAttribute(property);
          element.style.removeProperty(property);
          wrapper.removeAttribute('data-pptx-crop');

          return {
            undo,
            redo: captureElementEditorSnapshot([root], context),
          };
        } catch (error) {
          undo();
          throw error;
        }
      }
    }
    const undo = restoreAttributes(element, [property, 'style']);

    try {
      setLocalReference(element, property, !id || id === 'none' ? null : id);

      return { undo, redo: captureElementEditorSnapshot([element], context) };
    } catch (error) {
      undo();
      throw error;
    }
  },
};

/** Validate the format, length, and allowed protocol of the link. Return undefined on success, and return a failure message on failure. */
export function validatePPTLink(value: ElementEditorValue): string | undefined {
  const href = String(value ?? '').trim();

  if (!href) {
    return undefined;
  }
  if (href.length > 2048 || /\s|[<>"]/.test(href) || /^(?:javascript|data|vbscript):/i.test(href)) {
    return '链接地址无效';
  }
  if (href.startsWith('#')) {
    return /^#slide-[1-9]\d*$/.test(href) ? undefined : '页内链接必须是 #slide-N';
  }
  if (href.startsWith('/') || href.startsWith('./') || href.startsWith('../') || /^(?:https?|mailto):/i.test(href)) {
    return undefined;
  }

  return '链接仅支持 http、https、mailto、相对路径或页内跳转';
}

export const PPT_LINK_FIELD_HANDLER: ElementEditorFieldHandler = {
  targets: element => {
    const anchor = element.closest('a');

    return anchor ? [anchor, element] : [element];
  },
  read: element => {
    const anchor = element.closest('a');
    const reason = readOnlyReason(element);
    const value = anchor?.getAttribute('href') ?? anchor?.getAttributeNS(XLINK_NAMESPACE, 'href') ?? '';

    return reason ? { value: null, disabledReason: reason } : { value };
  },
  validate: (_element, value) => validatePPTLink(value),
  apply: (element, value, _binding, context) => {
    assertEditable(element);
    const anchor = element.closest('a');
    const reason = validatePPTLink(value);

    if (reason) {
      throw new PPTElementEditError('VALUE', reason);
    }
    const href = String(value ?? '').trim();

    if (!anchor && !href) {
      return { undo: () => {}, redo: () => {} };
    }
    if (!anchor && href && element.querySelector('a')) {
      throw new PPTElementEditError('VALUE', '对象内部已有链接，不能在外层再创建嵌套链接');
    }
    const parent = anchor?.parentElement ?? element.parentElement;

    if (!parent) {
      throw new PPTElementEditError('TARGET', '当前对象没有可创建链接的父级');
    }
    const undo = captureElementEditorSnapshot([parent], context);

    try {
      if (anchor && !href) {
        const onlyLinkAttributes = Array.from(anchor.attributes).every(({ name }) =>
          ['href', 'xlink:href'].includes(name),
        );

        if (onlyLinkAttributes) {
          while (anchor.firstChild) {
            parent.insertBefore(anchor.firstChild, anchor);
          }
          parent.removeChild(anchor);
        } else {
          anchor.removeAttribute('href');
        }
      } else if (anchor) {
        anchor.setAttribute('href', href);
        anchor.removeAttributeNS(XLINK_NAMESPACE, 'href');
      } else {
        const nextAnchor = element.ownerDocument.createElementNS(SVG_NAMESPACE, 'a');

        nextAnchor.setAttribute('href', href);
        parent.insertBefore(nextAnchor, element);
        nextAnchor.appendChild(element);
      }

      return { undo, redo: captureElementEditorSnapshot([parent], context) };
    } catch (error) {
      undo();
      throw error;
    }
  },
};

export const PPT_USE_REFERENCE_FIELD_HANDLER: ElementEditorFieldHandler = {
  targets: element => [element],
  read: element => {
    const reason = readOnlyReason(element);
    const id = useReferenceId(element);

    return reason || !id ? { value: 'none', disabledReason: reason } : { value: id };
  },
  validate: (element, value) => useReferenceReason(element, String(value ?? '')),
  apply: (element, value, _binding, context) => {
    assertEditable(element);
    const reason = useReferenceReason(element, String(value ?? ''));

    if (reason) {
      throw new PPTElementEditError('VALUE', reason);
    }
    const id = String(value ?? '').trim();
    const undo = captureElementEditorSnapshot([element], context);

    try {
      if (!id || id === 'none') {
        element.removeAttribute('href');
        element.removeAttributeNS(XLINK_NAMESPACE, 'href');
      } else {
        element.setAttribute('href', `#${id}`);
        element.removeAttributeNS(XLINK_NAMESPACE, 'href');
      }

      return { undo, redo: captureElementEditorSnapshot([element], context) };
    } catch (error) {
      undo();
      throw error;
    }
  },
};

function markerReferenceReason(element: Element, value: ElementEditorValue): string | undefined {
  const id = String(value ?? '').trim();

  if (!id || id === 'none') {
    return undefined;
  }
  if (id === '__create-triangle') {
    try {
      markerStrokeColor(element);

      return undefined;
    } catch (error) {
      return error instanceof Error ? error.message : '箭头所在对象必须使用纯色描边';
    }
  }
  if (!/^[\w:.-]+$/.test(id)) {
    return '箭头 ID 无效';
  }
  const root = rootSVG(element);
  const matches = root ? [root, ...Array.from(root.querySelectorAll('[id]'))].filter(candidate => candidate.id === id) : [];

  if (matches.length > 1) {
    return '箭头 ID 在当前页面重复';
  }
  const marker = element.ownerDocument.getElementById(id);

  if (!marker || marker.localName !== 'marker') {
    return '页面中不存在这个箭头';
  }
  if (rootSVG(marker) !== rootSVG(element)) {
    return '箭头必须定义在当前页面';
  }
  const contractReason = markerContractReason(marker, element);

  if (contractReason) {
    return contractReason;
  }

  return undefined;
}

export const PPT_MARKER_REFERENCE_FIELD_HANDLER: ElementEditorFieldHandler = {
  targets: element => [element],
  read: (element, { property = '' }) => {
    const reason = readOnlyReason(element);
    const match = new RegExp(`^url\\(\\s*#([\\w:.-]+)\\s*\\)$`).exec(element.getAttribute(property) ?? '');
    const marker = match?.[1] ? element.ownerDocument.getElementById(match[1]) : null;

    if (reason) {
      return { value: null, disabledReason: reason };
    }
    if (marker && marker.localName !== 'marker') {
      return { value: null, disabledReason: '当前引用不是可导出的箭头' };
    }

    return { value: match?.[1] ?? 'none' };
  },
  validate: (element, value) => markerReferenceReason(element, value),
  apply: (element, value, { property = '' }, context) => {
    assertEditable(element);
    const reason = markerReferenceReason(element, value);

    if (reason) {
      throw new PPTElementEditError('VALUE', reason);
    }
    const id = String(value ?? '').trim();

    if (id === '__create-triangle') {
      const root = rootSVG(element);

      if (!root) {
        throw new PPTElementEditError('TARGET', '当前页面没有可编辑 SVG 根节点');
      }
      const undo = captureElementEditorSnapshot([root], context);

      try {
        const markerId = uniqueDefinitionId(root, property === 'marker-start' ? 'ppt-start-arrow' : 'ppt-end-arrow');
        const marker = createMarker(element.ownerDocument, markerId, 'triangle', markerStrokeColor(element));

        insertDefinition(root, marker);
        element.setAttribute(property, `url(#${markerId})`);

        return {
          undo,
          redo: captureElementEditorSnapshot([root], context),
        };
      } catch (error) {
        undo();
        throw error;
      }
    }
    const undo = restoreAttributes(element, [property, 'style']);

    try {
      if (!id || id === 'none') {
        element.removeAttribute(property);
      } else {
        element.setAttribute(property, `url(#${id})`);
      }

      return { undo, redo: captureElementEditorSnapshot([element], context) };
    } catch (error) {
      undo();
      throw error;
    }
  },
};
