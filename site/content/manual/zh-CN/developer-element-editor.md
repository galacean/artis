# 集成元素编辑器 UI

`@galacean/design-system-ui` 提供 React 表单和 HTML 预览；`@galacean/design-system/element-editor` 提供与 UI 无关的 schema、字段绑定和修改事务。业务宿主负责选择范围、全局历史、权限和文档保存。

## 选择业务元素

业务通过 `ElementEditorSchema` 定义可编辑字段及选择范围，不需要修改 UI 包的内置面板。SVG 示例：

```tsx
import { useEffect, useState } from 'react'
import { SchemaElementEditor } from '@galacean/design-system-ui'
import type { ElementEditorSchema } from '@galacean/design-system/element-editor'
import type { Artis } from '@galacean/artis'

const schema: ElementEditorSchema = {
  id: 'my-svg-editor',
  selection: { namespace: 'svg', excludeSelector: 'defs, clipPath, mask, symbol, metadata' },
  sections: [{ title: 'Appearance', fields: [
    { key: 'fill', label: 'Fill', control: 'color', binding: { kind: 'style', property: 'fill' } },
    { key: 'strokeWidth', label: 'Stroke width', control: 'number', min: 0,
      binding: { kind: 'attribute', name: 'stroke-width' } },
  ] }],
}

export function SvgEditor ({ artis, cardId }: { artis: Artis; cardId: string }) {
  const [element, setElement] = useState<Element | null>(null)
  useEffect(() => {
    const targeting = artis.htmlCard.elementTargeting
    const off = targeting.on('selectionchange', selection => setElement(selection?.element ?? null))
    const entered = targeting.enter(cardId, { ...schema.selection, selectableRoot: 'body' })
    if (!entered) off()
    return () => { off(); if (entered) targeting.exit() }
  }, [artis, cardId])
  return <SchemaElementEditor schema={schema} element={element} />
}
```

选择规则同时作用于 iframe 点击/悬停、宿主命中、代码 `select()` 和回传消息校验。同一卡片更新规则时会重建选择会话。HTML 与 SVG 业务应使用各自明确的 namespace 和 exclude/include selector。

## 字段与绑定

字段可声明 `key`、`label`、`control`、`binding`，以及 `options`、`min/max/step`、`defaultValue`、`validate` 和 `visibleWhen`。

| Binding | 行为 |
| --- | --- |
| `{ kind: 'style', property }` | 读取 CSS authored/computed 值并写回；无法表达为 Tailwind 时可回退 inline |
| `{ kind: 'attribute', name }` | 精确读写 attribute，保留大小写；`null` 或空字符串移除属性 |
| `{ kind: 'text' }` | 编辑叶子文本；包含子元素时拒绝写入，避免破坏结构 |
| `{ kind: 'handler', name }` | 委托宿主注册的 `ElementEditorFieldHandler` |

`number` 用于纯数值，CSS 长度通常用 `length`。`length` 可定义单位、预设及自定义默认值；关键字如 `auto` 应作为预设而不是单位。`calc()`、`var()` 和不可安全解析的值应保留原表达式，不要静默覆盖。

Token 建议只在存在精确匹配时展示；用户明确选择 Token、固定数值或解除关联后才写入 DOM。业务需把 `tailwindClassToken` 与 `detachToken` 等编辑意图带入修改事务，不能只传最终 CSS 值。

## History 与保存

`SchemaElementEditor` 默认提供本地撤销、重做和重置。业务有全局历史时传入 `onMutation(mutation)`，宿主调用 mutation 的 `undo/redo`；可用 `showActions={false}` 隐藏局部操作栏。`changed` 为 false 时不要记录新历史。

简单场景将 `schema` 和 `element` 交给组件即可。若需要跨节点或卸载面板后仍保留会话，由宿主创建并缓存 `createElementEditorSession()`；不要在每次 render 时新建会话。schema 在会话期间保持稳定，替换字段或选择策略时显式更换 `schema.id` / `sessionKey`。

保存由宿主负责。HTML 场景应序列化完整 canonical document，而不是只保存表单 values，否则会丢失 SVG/DOM 节点树。异步字体加载返回的 undo/redo 应与样式事务一并进入宿主历史。

## 自定义控件与字体

复杂字段可注册 `ElementEditorFieldHandler`；自定义控件通过 `renderField()` 实现，并在连续拖动/输入结束时调用 `onInteractionEnd()` 关闭历史分组。

`HtmlElementQuickEditPanel` 的 `renderField` 用于替换普通样式行中的控件，`getFieldOptions` 用于配置占位文字、行内透明度只读状态和取消回调。`ElementEditorFieldControl` 的 `dropdown` 为选择字段启用下拉框，`opacityInputReadOnly` 将颜色字段的行内透明度输入设为只读。

字体选项来自宿主字体库和系统字体。使用 `prepareElementFont()` 与宿主的 `resolveStylesheets` 加载网络字体；加载成功后再应用样式，失败则清理新增 stylesheet 并保留原值。字体资源 URL、代理策略和持久化由宿主配置，SDK 不内置业务域名。

## 接入验收

- HTML/SVG 选择范围互相隔离，鼠标选择和主动 `select()` 一致；
- 打开表单、读取默认值和切换节点不会写入 DOM；
- 修改、批量事务、undo/redo 和 reset 可恢复值及 Token 绑定；
- 不覆盖无关 attribute，包含子节点的文本元素不可被整体替换；
- 保存并重新打开完整文档后，节点树、属性和样式均保留。
