import { captureElementEditorSnapshot } from '@galacean/design-system/element-editor';
import type {
  ElementEditorFieldHandler,
  ElementEditorHandlerBinding,
  ElementEditorValue,
} from '@galacean/design-system/element-editor';
import { PPTElementEditError } from '../types';
import { validateElementAttribute, writeAttribute } from '../element-editing/svg-attributes';
import { SVG_NAMESPACE } from '../element-editing/svg-elements';
import { createGradient, createPresetPattern } from '../element-editing/resources/paint/paint-resources';
import {
  createPageBackground,
  findPageBackground,
  pageBackgroundColor,
  pageBackgroundKind,
  readPageViewBox,
} from './page-svg';
import { insertDefinition, uniqueDefinitionId } from '../element-editing/resources/resource-definitions';
import { writeSolidPaint } from '../element-editing/resources/paint/solid-paint';

function getPageField(binding: ElementEditorHandlerBinding): string {
  return binding.property ?? '';
}

function requirePageRoot(element: Element): Element {
  if (element.localName !== 'svg') {throw new PPTElementEditError('TARGET', '只能从页面根节点编辑页面设置');}

  return element;
}

function parsePageDimension(value: ElementEditorValue, label: string): number {
  const number = Number(value);

  if (!Number.isInteger(number) || number <= 0 || number > 100000) {throw new PPTElementEditError('VALUE', `${label}必须是 1 到 100000 的整数`);}

  return number;
}

function parseBackgroundColor(element: Element, value: ElementEditorValue): string {
  const next = String(value ?? '').trim();
  const stop = element.ownerDocument.createElementNS(SVG_NAMESPACE, 'stop');

  validateElementAttribute(stop, 'stop-color', next);
  if (next) {
    const probe = element.ownerDocument.createElementNS('http://www.w3.org/1999/xhtml', 'span');

    probe.style.color = next;
    if (!probe.style.color) {throw new PPTElementEditError('VALUE', '请输入有效的背景颜色');}
  }

  return next;
}

const readPage: ElementEditorFieldHandler['read'] = (element, binding) => {
  try {
    const root = requirePageRoot(element);
    const key = getPageField(binding);

    if (key === 'page.width' || key === 'page.height') {
      const viewBox = readPageViewBox(root);

      if (!viewBox) {return { value: null, disabledReason: '页面 viewBox 无效' };}

      return {
        value: viewBox[key === 'page.width' ? 'width' : 'height'],
        disabledReason: '页面尺寸由整套文稿统一管理，请在文稿设置中调整',
      };
    }
    const background = findPageBackground(root);

    if (key === 'background.kind') {return { value: pageBackgroundKind(background) };}
    if (key === 'background.color') {return { value: pageBackgroundColor(background) };}

    return { value: null, disabledReason: '未知页面字段' };
  } catch (error) {
    return {
      value: null,
      disabledReason: error instanceof Error ? error.message : '页面设置不可编辑',
    };
  }
};

const validatePage: NonNullable<ElementEditorFieldHandler['validate']> = (element, value, binding) => {
  try {
    requirePageRoot(element);
    const key = getPageField(binding);

    if (key === 'page.width') {
      return '页面尺寸由整套文稿统一管理，请在文稿设置中调整';
    }
    if (key === 'page.height') {
      return '页面尺寸由整套文稿统一管理，请在文稿设置中调整';
    }
    if (key === 'background.kind') {
return ['none', 'solid', 'linearGradient', 'radialGradient', 'pattern'].includes(String(value))
        ? undefined
        : '页面背景只支持无、纯色、渐变或图案';
}
    if (key === 'background.color') {
      parseBackgroundColor(element, value);

      return undefined;
    }

    return '未知页面字段';
  } catch (error) {
    return error instanceof Error ? error.message : '页面设置值无效';
  }
};

const applyPage: ElementEditorFieldHandler['apply'] = (element, value, binding, context) => {
  const root = requirePageRoot(element);
  const undo = captureElementEditorSnapshot([root], context);

  try {
    const key = getPageField(binding);

    if (key === 'page.width' || key === 'page.height') {
      const viewBox = readPageViewBox(root);

      if (!viewBox) {throw new PPTElementEditError('VALUE', '页面 viewBox 无效');}
      const next = {
        ...viewBox,
        [key === 'page.width' ? 'width' : 'height']: parsePageDimension(value, '页面尺寸'),
      };
      const background = findPageBackground(root);

      root.setAttribute('viewBox', [next.x, next.y, next.width, next.height].join(' '));
      if (background) {
        background.setAttribute('width', String(next.width));
        background.setAttribute('height', String(next.height));
      }
    } else if (key === 'background.kind') {
      const kind = String(value);
      const viewBox = readPageViewBox(root);

      if (!viewBox) {throw new PPTElementEditError('VALUE', '页面 viewBox 无效');}
      let background = findPageBackground(root);

      if (kind === 'none') {
        background?.remove();
      } else if (kind === 'solid') {
        background ??= createPageBackground(root, '#FFFFFF');
        writeAttribute(background as SVGElement, 'fill', '#FFFFFF');
      } else {
        background ??= createPageBackground(root, '#FFFFFF');
        const prefix = kind === 'pattern' ? 'ppt-page-pattern' : `ppt-page-${kind}`;
        const definitionId = uniqueDefinitionId(root, prefix);
        const definition =
          kind === 'pattern'
            ? createPresetPattern(root.ownerDocument, definitionId)
            : createGradient(
                root.ownerDocument,
                kind === 'radialGradient' ? 'radialGradient' : 'linearGradient',
                definitionId,
              );

        insertDefinition(root, definition);
        writeAttribute(background as SVGElement, 'fill', `url(#${definitionId})`);
      }
    } else if (key === 'background.color') {
      const next = parseBackgroundColor(root, value);
      const existing = findPageBackground(root);

      if (!next) {
        existing?.remove();
      } else {
        const background = existing ?? createPageBackground(root, '#FFFFFF');

        if (!writeSolidPaint(background as SVGElement, 'fill', next)) {writeAttribute(background as SVGElement, 'fill', next);}
      }
    } else {
      throw new PPTElementEditError('ATTRIBUTE', '未知页面字段');
    }

    return {
      undo,
      redo: captureElementEditorSnapshot([root], context),
    };
  } catch (error) {
    undo();
    throw error;
  }
};

export const PPT_PAGE_FIELD_HANDLER: ElementEditorFieldHandler = {
  targets: element => {
    const background = findPageBackground(element);

    return background ? [element, background] : [element];
  },
  read: readPage,
  validate: validatePage,
  apply: applyPage,
};
