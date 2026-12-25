# @galacean/ppt-editor

[English](./README.md) | 简体中文

为以 SVG 表示的幻灯片添加 React 属性面板。将当前选中的 SVG 元素传给 `PPTSvgInspector`，用户就能调整文字、样式、图片和几何属性，并撤销修改。

使用 `.pptx` 文件时，需要先将幻灯片转换为 SVG。应用负责页面切换、放映、字体加载、图片上传、保存和 PPTX 导出。

## 安装

示例使用提供 `PPTSvgInspector` 的 `beta` 版本，需安装 React 和 React DOM 18 或更高版本。请在应用入口引入示例中的样式表。

```sh
pnpm add @galacean/ppt-editor@beta @galacean/design-system@beta
```

## 快速开始

```tsx
import '@galacean/ppt-editor/styles.css';

import { PPTSvgInspector } from '@galacean/ppt-editor';
import type { ElementEditorMutation } from '@galacean/design-system/element-editor';

export function SlideInspector({
  element,
  onMutation,
}: {
  element: Element | null;
  onMutation: (mutation: ElementEditorMutation) => void;
}) {
  return <PPTSvgInspector element={element} onMutation={onMutation} />;
}
```

## 组件

### `PPTSvgInspector`

用于编辑 SVG 元素和页面根节点（默认匹配 `body > svg`）的属性面板。字段配置在选中元素时初始化；如需为当前元素更换配置，重新挂载组件即可。

Props：

- `element: Element | null`：当前选中的 SVG 元素或页面根节点
- `originalElement?: Element`：编辑包装节点时对应的原始元素
- `disabled?: boolean`：禁用全部编辑控件
- `transientClasses?: Iterable<string>`：读取和写入样式时忽略的选区/悬停类名
- `onMutation?(mutation)`、`onSession?(session)`、`onInteractionEnd?()`：修改事务与交互结束回调
- `onFontFamilyChange?(value, session)`、`fontLoading?: boolean`：默认直接写入 SVG；传入 `onFontFamilyChange` 时由宿主加载字体并通过 `session` 提交
- `onBusyChange?(busy)`：图片替换等异步操作进行中时通知宿主
- `onPageResize?(size)`、`pageSizeLimits?: { min: number; max: number }`：交由宿主统一修改整套页面尺寸及范围限制
- `createElementSchema?(element)`、`pageSchema?: ElementEditorSchema`：覆盖默认元素或页面字段配置
- `getPatternLabel?(value)`：自定义 SVG pattern 填充显示名称
- `QuickEditPanel`、`TextArea`、`renderImageReplacement`、`renderNativeObject`：宿主替换面板容器、多行文本、图片替换和原生 PPT 对象展示

## 公共 API

| 入口 | 用途 |
| --- | --- |
| `PPTSvgInspector`、`PPTSvgInspectorProps`、`PPTSvgInspectorImageProps`、`PPTSvgInspectorTextAreaProps` | SVG 元素和页面属性编辑面板 |
| `PPT_ELEMENT_SCHEMA`、`PPT_PAGE_SCHEMA`、`PPT_FIELD_HANDLERS` | 默认字段配置与 SVG 字段处理器 |
| `createPPTElementSession`、`createPPTPageSession`、`inspectPPTField` | 创建带撤销/重做的编辑会话与单字段读取 |
| `applyPPTElementChange`、`PPTElementEditError` | 应用元素修改与编辑错误类型 |
| `readPPTElement`、`readPPTNativeObject`、`readPPTMultilineText` | 读取元素属性、PPT 原生对象和多行文本 |
| `readRenderGeometry`、`readPPTSelectionBounds`、`capturePPTBaselineGeometry`、`readPPTBaselineGeometry` | 读取与快照 SVG 几何和选区包围盒 |
| `getPPTResourceOptions`、`readUrlReference`、`samePPTResourceOrigin`、`validatePPTLink` | 查询 SVG `<defs>` 资源并校验链接 |
| `replacePPTImageSource`、`requiresPPTImageCropFitRebase`、`parsePPTImageFit`、`formatPPTImageFit`、`PPT_IMAGE_POSITION_OPTIONS` | 替换图片源与裁切/填充对齐工具 |
| `capturePPTComputedStyle`、`prepareLineHeightPageScale`、`restorePPTPageBackground` | 计算样式快照、行高缩放与页面背景重置工具 |
