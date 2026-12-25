# 整合元素編輯器 UI

`@galacean/design-system-ui` 提供 React 表單和 HTML 預覽；`@galacean/design-system/element-editor` 提供與 UI 無關的 schema、欄位繫結和修改事務。業務宿主負責選擇範圍、全域性歷史、許可權和文件儲存。

## 選擇業務元素

業務透過 `ElementEditorSchema` 定義可編輯欄位及選擇範圍，不需要修改 UI 包的內建面板。SVG 示例：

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

選擇規則同時作用於 iframe 點選/懸停、宿主命中、程式碼 `select()` 和回傳訊息校驗。同一卡片更新規則時會重建選擇會話。HTML 與 SVG 業務應使用各自明確的 namespace 和 exclude/include selector。

## 欄位與繫結

欄位可宣告 `key`、`label`、`control`、`binding`，以及 `options`、`min/max/step`、`defaultValue`、`validate` 和 `visibleWhen`。

| Binding | 行為 |
| --- | --- |
| `{ kind: 'style', property }` | 讀取 CSS authored/computed 值並寫回；無法表達為 Tailwind 時可回退 inline |
| `{ kind: 'attribute', name }` | 精確讀寫 attribute，保留大小寫；`null` 或空字串移除屬性 |
| `{ kind: 'text' }` | 編輯葉子文字；包含子元素時拒絕寫入，避免破壞結構 |
| `{ kind: 'handler', name }` | 委託宿主註冊的 `ElementEditorFieldHandler` |

`number` 用於純數值，CSS 長度通常用 `length`。`length` 可定義單位、預設及自定義預設值；關鍵字如 `auto` 應作為預設而不是單位。`calc()`、`var()` 和不可安全解析的值應保留原表示式，不要靜默覆蓋。

Token 建議只在存在精確匹配時展示；使用者明確選擇 Token、固定數值或解除關聯後才寫入 DOM。業務需把 `tailwindClassToken` 與 `detachToken` 等編輯意圖帶入修改事務，不能只傳最終 CSS 值。

## History 與儲存

`SchemaElementEditor` 預設提供本地撤銷、重做和重置。業務有全域性歷史時傳入 `onMutation(mutation)`，宿主呼叫 mutation 的 `undo/redo`；可用 `showActions={false}` 隱藏區域性操作欄。`changed` 為 false 時不要記錄新歷史。

簡單場景將 `schema` 和 `element` 交給元件即可。若需要跨節點或解除安裝面板後仍保留會話，由宿主建立並快取 `createElementEditorSession()`；不要在每次 render 時新建會話。schema 在會話期間保持穩定，替換欄位或選擇策略時顯式更換 `schema.id` / `sessionKey`。

儲存由宿主負責。HTML 場景應序列化完整 canonical document，而不是隻儲存表單 values，否則會丟失 SVG/DOM 節點樹。非同步字型載入返回的 undo/redo 應與樣式事務一併進入宿主歷史。

## 自定義控制元件與字型

複雜欄位可註冊 `ElementEditorFieldHandler`；自定義控制元件透過 `renderField()` 實現，並在連續拖動/輸入結束時呼叫 `onInteractionEnd()` 關閉歷史分組。

`HtmlElementQuickEditPanel` 的 `renderField` 用於替換普通樣式行中的控制元件，`getFieldOptions` 用於配置佔位文字、行內透明度只讀狀態和取消回撥。`ElementEditorFieldControl` 的 `dropdown` 為選擇欄位啟用下拉框，`opacityInputReadOnly` 將顏色欄位的行內透明度輸入設為只讀。

字型選項來自宿主字型庫和系統字型。使用 `prepareElementFont()` 與宿主的 `resolveStylesheets` 載入網路字型；載入成功後再應用樣式，失敗則清理新增 stylesheet 並保留原值。字型資源 URL、代理策略和持久化由宿主配置，SDK 不內建業務域名。

## 接入驗收

- HTML/SVG 選擇範圍互相隔離，滑鼠選擇和主動 `select()` 一致；
- 開啟表單、讀取預設值和切換節點不會寫入 DOM；
- 修改、批次事務、undo/redo 和 reset 可恢復值及 Token 繫結；
- 不覆蓋無關 attribute，包含子節點的文字元素不可被整體替換；
- 儲存並重新開啟完整文件後，節點樹、屬性和樣式均保留。
