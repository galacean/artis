import { readOnlyReason } from './svg-elements';

const NATIVE_ROOT_SELECTOR = [
  '[data-icon]',
  '[data-pptx-source-ref]',
  '[data-pptx-source-proxy]',
  '[data-pptx-native-ref]',
  '[data-pptx-ref]',
  '[data-pptx-replace-with]',
  '[data-pptx-native]:not(metadata)',
  '[data-pptx-native-authority]',
  '[data-pptx-part="geometry"]',
  '[data-pptx-part="geometry-detail"]',
  '[data-pptx-part="geometry-preview"]',
  '[data-pptx-part="txbody"]',
].join(',');

/** Types distinguishing protected native PPT objects. */
export type PPTNativeObjectKind =
  | 'chart'
  | 'table'
  | 'formula'
  | 'icon'
  | 'connector'
  | 'shape'
  | 'picture'
  | 'group'
  | 'protected';

/** Check the overall information of the native object when selecting it. */
export interface PPTNativeObjectValue {
  element: Element;
  kind: PPTNativeObjectKind;
  label: string;
  description: string;
  authority: 'json' | 'svg' | 'protected';
  readOnlyReason: string;
}

function outermostNativeMarker(element: Element): Element | undefined {
  let root: Element | undefined;

  for (
    let current: Element | null = element;
    current && current.localName !== 'svg';
    current = current.parentElement
  ) {
    if (current.matches(NATIVE_ROOT_SELECTOR)) {
      root = current;
    }
  }

  return root;
}

function nativeObjectRoot(marker: Element): Element {
  let root = marker;

  if (marker.localName === 'g') {
    return root;
  }

  for (
    let parent = marker.parentElement;
    parent &&
    parent.localName === 'g' &&
    parent.childElementCount === 1;
    parent = parent.parentElement
  ) {
    root = parent;
  }

  return root;
}

function classifyNativeObject(
  root: Element,
  marker: Element,
): Pick<PPTNativeObjectValue, 'kind' | 'label' | 'description'> {
  const canonical =
    marker.getAttribute('data-pptx-replace-with') ??
    root.getAttribute('data-pptx-replace-with');
  const compatible =
    marker.getAttribute('data-pptx-native') ??
    root.getAttribute('data-pptx-native');
  const canonicalKind = canonical?.trim().toLowerCase();
  const compatibleKind = compatible?.trim().toLowerCase();

  if (canonicalKind !== undefined && compatibleKind !== undefined && canonicalKind !== compatibleKind) {
    return {
      kind: 'protected',
      label: 'PowerPoint 原生对象',
      description: '原生对象标记存在冲突，当前仅支持查看。',
    };
  }

  const replacement = canonicalKind ?? compatibleKind;

  if (replacement === 'chart') {
    return {
      kind: 'chart',
      label: '原生图表',
      description: '图表由 PowerPoint 原始数据管理，当前仅支持查看，暂不支持在画布中修改内部内容。',
    };
  }
  if (replacement === 'table') {
    return {
      kind: 'table',
      label: '原生表格',
      description:
        '表格由 PowerPoint 原始数据管理，当前仅支持查看，暂不支持在画布中修改单元格内容。',
    };
  }
  if (replacement === 'formula') {
    return {
      kind: 'formula',
      label: '公式',
      description:
        '公式由结构化公式数据管理，当前仅支持查看，不能通过普通文字面板修改。',
    };
  }
  if (
    marker.matches('[data-icon]') ||
    root.matches('[data-icon]') ||
    marker.closest('[data-icon]')
  ) {
    return {
      kind: 'icon',
      label: '图标',
      description: '图标由资源流程管理，当前仅支持查看，不能作为普通 PPT 对象修改。',
    };
  }

  const objectKind =
    marker.getAttribute('data-pptx-object') ??
    root.getAttribute('data-pptx-object');

  if (objectKind === 'connector') {
    return {
      kind: 'connector',
      label: 'PowerPoint 原生连接线',
      description: '该连接线保留 PowerPoint 原始结构，当前仅支持查看。',
    };
  }
  if (objectKind === 'picture') {
    return {
      kind: 'picture',
      label: 'PowerPoint 原生图片',
      description: '该图片保留 PowerPoint 原始结构，当前仅支持查看。',
    };
  }
  if (objectKind === 'group') {
    return {
      kind: 'group',
      label: 'PowerPoint 原生组合',
      description: '该组合保留 PowerPoint 原始结构，当前仅支持查看。',
    };
  }
  if (objectKind === 'shape') {
    return {
      kind: 'shape',
      label: 'PowerPoint 原生图形',
      description: '该图形保留 PowerPoint 原始结构，当前仅支持查看。',
    };
  }

  return {
    kind: 'protected',
    label: 'PowerPoint 原生对象',
    description: '该对象保留 PowerPoint 原始结构，当前仅支持查看，不能通过普通 SVG 属性面板修改。',
  };
}

/** Find the outermost protected native object containing the selected node so children cannot be edited as independent objects. */
export function readPPTNativeObject(
  element: Element,
): PPTNativeObjectValue | undefined {
  const marker = outermostNativeMarker(element);

  if (!marker) {
    return undefined;
  }
  const root = nativeObjectRoot(marker);
  const classified = classifyNativeObject(root, marker);
  const authority =
    (marker.getAttribute('data-pptx-native-authority') ??
      root.getAttribute('data-pptx-native-authority')) === 'json'
      ? 'json'
      : classified.kind === 'icon' || classified.kind === 'protected'
        ? 'protected'
        : 'svg';

  return {
    element: root,
    ...classified,
    authority,
    readOnlyReason: readOnlyReason(root) ?? classified.description,
  };
}
