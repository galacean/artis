# 元素编辑器业务接入

选择规则、表单 schema、元素修改是三个独立边界。例如，HTML 编辑器可在宿主的 schema 中排除整棵 SVG 子树。其他业务使用自己的规则和 `ElementEditorSchema`，不需要修改 HTML 面板或扩充 `HtmlQuickEditValues`。

| 层 | 职责 |
| --- | --- |
| Artis | iframe、命中、选择规则与事件；不依赖表单或 Tailwind 编辑器 |
| design-system/element-editor | 无 React 的字段协议、属性绑定、原值记录、原子修改与恢复 |
| design-system/html-style-authoring | Tailwind/CSS 解析、Token 和 class/style 改写 |
| design-system-ui | 基础字段控件、HTML 组合控件和 schema 表单渲染 |
| 接入业务 | 自己的 schema/选择范围、会话生命周期、全局历史、AI 与文档保存 |

## SVG 业务示例

```tsx
import { useEffect, useState } from 'react';
import { SchemaElementEditor } from '@galacean/design-system-ui';
import type { ElementEditorSchema } from '@galacean/design-system/element-editor';
import type { Artis } from '@galacean/artis';

const svgSchema: ElementEditorSchema = {
  id: 'my-svg-editor',
  selection: { namespace: 'svg', excludeSelector: 'defs, clipPath, mask, symbol, metadata' },
  sections: [{ title: '外观', fields: [
    { key: 'fill', label: '填充', control: 'color', binding: { kind: 'style', property: 'fill' } },
    { key: 'stroke', label: '描边色', control: 'color', binding: { kind: 'style', property: 'stroke' } },
    { key: 'strokeWidth', label: '描边宽度', control: 'number', min: 0, binding: { kind: 'attribute', name: 'stroke-width' } },
    { key: 'viewBox', label: '视图范围', control: 'text', binding: { kind: 'attribute', name: 'viewBox' },
      visibleWhen: (_values, element) => element.localName === 'svg' },
  ] }],
};

export function SvgBusinessEditor({ artis, cardId }: { artis: Artis; cardId: string }) {
  const [element, setElement] = useState<Element | null>(null);
  useEffect(() => {
    const targeting = artis.htmlCard.elementTargeting;
    const off = targeting.on('selectionchange', selection => setElement(selection?.element ?? null));
    const entered = targeting.enter(cardId, { ...svgSchema.selection, selectableRoot: 'body', sourceFile: 'drawing.html' });
    if (!entered) off();
    return () => { off(); if (entered) targeting.exit(); };
  }, [artis, cardId]);
  return <SchemaElementEditor schema={svgSchema} element={element} />;
}
```

默认表单自带撤销、重做、重置。切换节点会创建新的局部会话；需要跨节点撤销时接入宿主历史。业务应为 `viewBox` 等复合字符串添加自己的 `validate`，示例仅展示绑定方式。

## 选择规则

`artis.htmlCard.elementTargeting.enter(cardId, options)` 接受可序列化规则：

| 配置 | 含义 |
| --- | --- |
| `namespace` | `html`、`svg`、`all`；省略时保持历史的全部命名空间行为 |
| `includeSelector` | 只选中匹配此 CSS selector 的节点 |
| `excludeSelector` | 排除此 selector 的节点及全部后代 |
| `selectableRoot` | 限定根节点，默认 `body` |

规则同时作用于 iframe 点击/悬停、宿主命中、代码 `select()` 和回传消息校验。同一卡片切换规则会重建选择会话。HTML 默认规则是 `{ namespace: 'html', excludeSelector: 'svg' }`；SVG 业务独立进入自己的编辑模式，不把 SVG 范围合并到 HTML 编辑模式。

## 字段与绑定

字段包含 `key`、`label`、`control`、`binding`。可选 `options`、`min`、`max`、`step`、`defaultValue`、`validate(value, element)`、`visibleWhen(values, element)`。

`number` 用于纯数值（如 opacity、无单位 SVG attribute）；CSS 长度通常使用 `length`。需要固定单位的数字控件时显式配置 `unit: 'px'`，例如 `{ key: 'strokeWidth', label: '描边宽度', control: 'number', unit: 'px', binding: { kind: 'style', property: 'stroke-width' } }`。读取 `2px` 显示为 `2`，写入 `3` 保留为 `3px`；遇到 `em` 等不匹配的值会保留原字符串展示，不截断单位或变成空值。

### 预设与自定义数值

`length` 控件支持 `presets`、`units`、`defaultUnit`、`customDefault`，与数值范围 `min/max/step` 配合使用。CSS 关键字属于预设，不应放入单位列表。HTML 面板按属性配置：字间距“默认”、宽高“自动/适应内容”、行高“默认”、外边距“自动”；padding、圆角等不提供无效的 auto。

```ts
{
  key: 'tracking', label: '字间距', control: 'length',
  presets: [{ label: '默认', value: 'normal' }],
  units: [{ label: 'px', value: 'px' }, { label: 'em', value: 'em' }],
  defaultUnit: 'px', customDefault: 0,
  binding: { kind: 'style', property: 'letter-spacing' },
}
```

选择“自定义”只改变控件状态，不改写 DOM。待确认时选择单位同样不提交；输入后 Enter 或失焦提交，建议值未编辑时需要 Enter 确认，Escape 返回原模式。选择一个具体预设则直接应用该预设。行高通过单位值 `''` 表示倍数（如 `1.5`），与 `px/em/rem/%` 分开处理。

`calc()`、`var()`、不在允许单位内的值及复合长度保持原样，以只读“自定义表达式”展示，悬停可查看原值。用户明确选择预设或确认新数值后才替换；切换模式不会丢掉表达式。Token 选择仍通过独立的设计 Token 入口进行，不与 CSS 预设混为一个选项集。

### 表达式与 Token 操作闭环

`inspectElementStyleValue(element, property, value, options)` 从被编辑文档读取当前 CSS 计算值、已识别的 Token 及精确匹配候选，不使用画布 bounding box。HTML 宿主通过 `getStyleInspection` 提供该结果；通用 schema 表单自动读取。尺寸或视口变化、资源加载后会更新展示。变量无法解析时保留原值并显示“当前无法计算”，不把浏览器回退尺寸当作表达式结果。

“改为固定数值”将当前可用的计算值填入待确认输入框，同时说明确认后会替换表达式或解除 Token 关联；切换与查看不写入 DOM。建议值冻结在进入编辑时，避免视口变化覆盖正在输入的草稿。确认相同数值也可以解除绑定，此时传递 `detachToken: true`；该参数必须随 `onStyleChange` 或批量修改进入公共事务。

命名 Tailwind class 的 Token 绑定与任意值 class 分开展示。例如 `w-lg` 可以显示“Token · lg”，`w-[24px]` 仅表示固定数值。输入或拖拽不会自动绑定 Token；存在精确匹配时显示可选建议，多个同值 Token 均列出，明确选中后才写入对应命名 class。支持按编辑文档的字体大小换算 px/rem/em，无法安全比较的表达式不做猜测匹配。

`tailwindClassToken` 表示明确绑定，写入时会移除覆盖当前属性的 inline 声明。`detachToken` 表示明确使用字面值，不因数值相同而保留或恢复命名绑定。绑定、解除、替换均通过同一事务进入撤销/重做和属性重置；canonical HTML 保留选择后的原表达式或命名 class。业务需透传编辑意图，不能只传最终数值。

控件包括 `text`、`textarea`、`number`、`length`、`color`、`select`、`font-family`。`custom` 控件通过 `renderField(field, { value, state, onChange, onInteractionEnd, element })` 提供；拖动结束或输入提交时调用 `onInteractionEnd()` 关闭历史分组。复杂路径编辑可使用业务组件或直接调用 session。

| 绑定 | 行为 |
| --- | --- |
| `{ kind: 'style', property }` | 读取 authored/computed CSS，写入复用 Tailwind/inline 适配器；无法用当前 Tailwind 规则表达时回退 inline |
| `{ kind: 'attribute', name }` | 精确读写 attribute，保留 `viewBox` 大小写；`null` 或空字符串移除属性 |
| `{ kind: 'text' }` | 编辑叶子节点文字；包含子元素时拒绝写入，避免破坏 SVG 结构 |

`defaultValue` 只影响展示，不会在打开表单时写入 DOM。SVG presentation attribute 可能被 class/inline CSS 覆盖：需要修改可见样式时优先选择 `style`；业务需要维护 SVG 原始属性时显式选择 `attribute`，不要自动混写两种来源。

## 历史与保存

默认历史按输入交互合并，颜色拖动不会逐帧堆积撤销记录。

值与绑定关系均未变化时不写入新历史。`session.isDirty` 比较当前 authored DOM 与初始基线，值及来源关系均恢复时为 false，但历史仍可撤销。仅数值相同、绑定关系改变时仍属于修改。底层事务返回 `changed` 和 `beforeState`，宿主应在 `changed` 为 false 时跳过历史记录。手动数值使用 `detachToken` 保持字面值，不自动恢复原 Token；重置或撤销才恢复原来的命名 class 或表达式。

宿主有全局历史时，传入 `onMutation(mutation)` 收取 `{ label, element, elements, undo, redo }`。此时表单不再创建独立撤销栈；宿主应调用收到的 `undo/redo`，以同步 DOM 与表单。可用 `showActions={false}` 隐藏局部操作栏。

无 UI 场景使用 `createElementEditorSession(schema, element)`，提供 `read()`、`apply([{ key, value }])`、`endInteraction()`、`reset()`、`undo()`、`redo()`、`subscribe()`。批量 apply 先验证全部字段，写入失败时回滚；`endInteraction()` 结束连续字段修改的历史分组。

模型、会话和 schema 类型统一从 `@galacean/design-system/element-editor` 引入，不需要安装 React 或 Ant Design；UI 组件从 `@galacean/design-system-ui` 引入。

业务已有跨节点历史时，可直接使用 `createElementMutationSession(element, { transientClasses })`。它的 `apply([{ binding, value, options? }])` 和 `reset([{ binding, options? }])` 返回 `{ undo, redo }`，不创建历史栈。样式 `options` 复用 Tailwind authoring 配置，保留 breakpoint/state、Token 和 inline 策略。宿主可以用同一套事务处理单值、组合属性、间距、圆角、移动和缩放。

`transientClasses` 由宿主传入，用于撤销/重做时保留当前的选择标记。公共模型不认识 Artis 或其他画布的内部 class。使用 Artis 选择时，应传入业务所用的选中、hover、文字编辑及状态预览标记。

## 自定义字段处理器

字段需要分组修改或专用读写规则时，使用 `handler` 绑定。业务实现
`ElementEditorFieldHandler`，再通过稳定的 `handlers` 注册表传入表单：

```tsx
const handlers = { 'group.fill': groupFillHandler };
const schema: ElementEditorSchema = {
  id: 'group-editor',
  selection: { namespace: 'svg' },
  sections: [{ title: '外观', fields: [{
    key: 'fill', label: '填充', control: 'color',
    binding: { kind: 'handler', name: 'group.fill' },
  }] }],
};

<SchemaElementEditor
  schema={schema}
  element={element}
  handlers={handlers}
  onMutation={recordMutation}
/>
```

`groupFillHandler` 是业务提供的处理器，负责读取值、声明修改对象和执行修改，
可选提供校验。`onMutation` 接入宿主历史；省略时使用局部历史。具体类型见
`@galacean/design-system/element-editor` 的 `ElementEditorFieldHandler`。
表单支持混合值，以及用于长文本属性的 `textarea` 控件。

## 会话生命周期

简单场景传入 `schema` 和 `element`。会话身份为 `schema.id + element + sessionKey + handlers`，父组件创建等价的 inline schema 不会丢失历史。处理器注册表应保持引用稳定。schema 定义在会话中保持不变；替换字段、验证器或选择策略时，应改变 `schema.id` 或 `sessionKey`，显式开启新会话。不要把变化的 schema 对象引用作为重置协议。

需要切换节点、卸载面板后仍保留历史时，由业务缓存会话，使用受控入口：

```tsx
import { createElementEditorSession } from '@galacean/design-system/element-editor';
import { SchemaElementEditor } from '@galacean/design-system-ui';

// 在业务控制器中创建并按元素缓存，不要在每次 render 时创建。
const session = createElementEditorSession(svgSchema, selectedElement, {
  onMutation: mutation => history.push(mutation),
  transientClasses: runtimeClasses,
});

// 表单只渲染及订阅这个会话，不接管它的生命周期或历史。
<SchemaElementEditor session={session} />;
```

表单不负责网络上传或业务版本。保存继续使用宿主已有的 `serializeCanonicalHtmlFromWindow` 和 HTML artifact 提交链路：清理选择标记、序列化整份文档、按 revision/hash 提交。只保存表单 values 会丢失 SVG 节点树，不能替代文档保存。

## HTML 业务配置

宿主通过自己的 HTML schema 定义选择范围、文案、分组和排序。`HtmlElementQuickEditPanel` 接受可替换的 `schema`；SDK 的 `DEFAULT_HTML_QUICK_EDIT_SCHEMA` 只是参考展示预设，不定义业务选择范围。Token、圆角、间距等组合控件由 UI 提供，实际修改委托公共事务模块。

`HtmlElementQuickEditPanel` 的 `renderField` 用于替换普通样式行中的控件，`getFieldOptions` 用于配置占位文字、行内透明度只读状态和取消回调。`ElementEditorFieldControl` 的 `dropdown` 为选择字段启用下拉框，`opacityInputReadOnly` 将颜色字段的行内透明度输入设为只读。

HTML 面板的 `onStyleBatchChange` 和 `onStyleBatchReset` 为必填回调。接入方必须将一次轴向修改或组合重置作为一个事务提交；面板不再退回逐字段调用。Tailwind 样式预览统一使用 `renderHtmlTailwindContextPreview(element, { breakpoint, state })`。

### 字体加载与持久化

字体选项来自字体库和系统字体。网络字体由宿主配置资源地址，使用 `prepareElementFont(element, stack, { resolveStylesheets })`（从 `design-system/fonts` 导入）在被编辑元素的文档中加载。返回的 `{ undo, redo }` 管理新加 stylesheet 的引用计数；应与样式事务一同记录。系统字体不发起网络请求，加载失败时清理新依赖并保留原样式。

在宿主中显示字体加载状态和错误提示。等样式表与字体文件加载成功，再应用 Tailwind 或内联字体属性，将新增链接写入保存的 HTML。将资源变更与字段修改记录在同一次操作中，撤销、重做或整元素重置时一起恢复。资源代理地址由宿主配置。

通用 SVG/其他业务使用 `ElementEditorSchema` 和 `SchemaElementEditor`。两种入口共用中性的 `ElementEditorFieldControl` 和无 UI 修改模块，通用表单不依赖 HTML 面板。`attribute`/`text` 绑定不会误用同名 CSS 属性的百分比或 CSS 校验规则。

## 接入验收

1. HTML 模式不能选 SVG，SVG 模式不能选 HTML；主动 select 和鼠标选择结果一致。
2. 打开表单、读取默认值、切换节点不改写 DOM。
3. 修改、批量修改、撤销、重做、重置均恢复正确的属性和样式。
4. 不覆盖无关 attribute，不用文本修改替换包含子节点的 SVG。
5. 保存整份文档后重新打开，确认节点树、属性和样式都保留。
