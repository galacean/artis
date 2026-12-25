# 整合 Artis 畫布

Artis 執行於瀏覽器環境，接入時需要已掛載且有非零尺寸的容器。以下示例展示從建立例項、載入元素到銷燬例項的最小生命週期。

## 接入注意事項

- 在客戶端容器掛載且尺寸非零後建立例項。
- 每個例項只呼叫一次 `run()`；整體換稿時釋放舊例項並建立新例項。
- 可撤銷寫入使用 Command/Operations，儲存業務 Schema 與穩定業務 ID。
- 解除安裝時解綁宿主監聽並呼叫 `dispose()`；初始化失敗也須釋放例項。

模式選擇和執行輸入詳見 [Artis API](../../api/artis/) 與[SceneArtis 接入專題](../developer-scene/)。

## 安裝與執行環境

```bash
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

`@galacean/effects-math` 是 peer dependency，版本以 npm 包宣告為準。Artis 依賴瀏覽器 DOM、Canvas 和 WebGL；SSR 應用須等客戶端容器掛載後再建立例項。容器應具有穩定的非零寬高：

```css
.artis-host {
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 1px;
  min-height: 1px;
  overflow: hidden;
}
```

## 最小接入

在 `run()` 前訂閱需要的事件。每個例項只呼叫一次 `run()`；整體換稿時應釋放舊例項並建立新例項。

```ts
import { Artis, ArtisItemType } from '@galacean/artis'
import type { ItemSchema } from '@galacean/artis'

const items: ItemSchema[] = [{
  type: ArtisItemType.TEXT,
  id: 'title',
  name: 'Title',
  property: {
    position: [120, 80],
    width: 320,
    text: 'Hello Artis',
    fontSize: 48,
    fontFamily: 'sans-serif',
    lineHeight: 56,
    color: [0, 0, 0, 1],
  },
}]

export async function mountCanvas (container: HTMLElement): Promise<() => void> {
  const artis = new Artis(container, { enableHistory: true })
  const onReady = (): void => console.info('Artis ready')
  artis.on('artis.ready', onReady)
  try {
    await artis.run({ items })
  } catch (error) {
    artis.dispose()
    throw error
  }

  return () => {
    artis.off('artis.ready', onReady)
    artis.dispose()
  }
}
```

## 構造期配置

透過 `ArtisOptions` 配置例項的初始狀態。執行期設定應使用對應 namespace。

| 欄位 | 預設值 | 用途 |
| --- | --- | --- |
| `background` | 未設定 | `color`、`image`、`chess-board` 或 `dot-board` 背景 |
| `enableHistory` | `true` | 是否記錄可撤銷命令 |
| `maxHistoryLength` | `100` | History 上限；須為大於等於 1 的整數 |
| `states` / `defaultState` | `[]` / `move` | 追加的 State 與初始 State ID |
| `preferences` | 內建偏好 | 頁面、元素、標尺、截圖、尺寸適配和非同步載入初值 |
| `gizmoConfigs` | `[]` | 產品級 Gizmo 配置覆蓋，按陣列順序合併 |
| `perf` | `false` | 從構造階段啟用效能採集；接收報告仍需啟用 monitor |
| `fallbackSize` | `[1024, 1024]` | 無有效資源尺寸時的兜底值；寬高須為正有限數 |
| `fontLoadMaxAttempts` | `3` | 字型最大載入次數，包含首次請求，最小為 1 |
| `editGotoPlaying` | `true` | 編輯重新整理後 Renderer 是否繼續播放 |
| `assetImportProvider` | 未設定 | 宿主檔案上傳與 Effect 預處理能力 |
| `contextRecovery` | 未設定 | WebGL context 丟失和恢復回撥；設定後自動啟用 |

`preferences` 表示終端使用者偏好，`gizmoConfigs` 表示產品互動預設值，二者不可互相替代。見 [Gizmo 配置](../developer-gizmo-config/) 和 [Artis API](../../api/artis/)。

## 寫入、撤銷與儲存

需要進入 History 的修改應透過 `artis.command` 或封裝 Command 的 `artis.operations` 執行，並等待非同步 Command 的 `completion`：

```ts
const create = artis.command.execute('item.create', { schemas: [schema] })
await create.completion

const update = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [160, 80] },
})
await update.completion

if (artis.history.canUndo()) artis.history.undo()
```

`artis.command.executePlan()` 可以將 2 到 4 條支援的同步命令合併為一次可撤銷事務。每步的 `commandId` 決定 `args` 的補全和型別檢查；可用 `AtomicCommandStep` 宣告步驟陣列，透過 `getAtomicPlanCommands()` 查詢當前例項已註冊的可用命令。

```ts
artis.command.executePlan([
  { commandId: 'transform.move', args: { itemIds: ['title'], deltaPosition: [24, 0] } },
  { commandId: 'item.setVisibility', args: { itemIds: ['label'], visible: true } },
])
```

儲存時，將 `artis.item.getItemSchemas(undefined, true)` 得到的 `items` 與 `artis.operations.rulerData` 得到的 `ruler` 一併持久化。直接修改低層 Element、Item、Store 或 Player 不會進入 History，也可能繞過同步邊界。`scene.datachange` 可在拖動及非同步資源更新期間高頻觸發，持久化應防抖、節流或按版本覆蓋。

`Artis` 的業務 ID 與 Player 執行時 ID 可能不同；持久化只儲存穩定且唯一的業務 ID。常用 namespace 包括 `element`、`operations`、`item`、`command`、`history`、`selection`、`view`、`states`、`gizmos`、`preferences`、`keybinding` 和 `screenshot`。完整符號和型別見 [API 參考](../../api/artis/)。

## 事件、錯誤與恢復

在 `run()` 前註冊 `artis.ready`、`scene.loaded` 和業務事件。`scene.datachange` 適合觸發持久化佇列；`artis.error` 與 `artis.warning` 用於宿主診斷。完整事件 payload、時序及恢復行為見 [事件與狀態專題](../developer-events/)。

若配置 `contextRecovery`，Artis 會處理 WebGL context 丟失和恢復。恢復期間可能攔截寫入。`recreate()` 返回新例項，原例項的業務監聽不會自動遷移；應替換引用並重新繫結監聽。重建前等待命令和非同步資源工作完成。

## 資源、截圖與 UMD

本地圖片、影片和 Effect 匯入透過宿主提供的 `assetImportProvider` 完成。區域性截圖可使用 `artis.screenshot.generateByItemIds()`；HTML Card 會先按當前尺寸柵格化，再與其他元素組合。

### 卡片截圖

匯出海報時，通常要保留畫布上的旋轉和裁切效果。標註網頁按鈕時，則需要點選當下卡片內的可見區域。兩種截圖都可以用 `artis.screenshot` 取得。

```ts
const card = await artis.screenshot.captureCard(id, {
  cardCaptureMode: 'viewport',
  cardPixelRatio: 2,
});

const preview = await artis.screenshot.generateByItemIds(ids, {
  cardCaptureMode: 'viewport',
  onCardCaptureFailure: 'placeholder',
});
```

`captureCard` 會傳回尚未套用場景變換的 PNG 資料 URL。預設策略 `fail` 會讓無法擷取卡片的群組傳回 `undefined`，其他群組仍可繼續匯出。`placeholder` 會在原位置顯示缺圖符號。`cardCaptureStyle` 僅在擷取期間生效。

SDK 建立的隔離 HTML 卡片需允許指令碼和 Blob 模組。使用 ESM 時請保留 `dist/capture/`，首次截圖時會按需載入。自行提供 HTTP 預覽的 Node 宿主可從 `@galacean/artis/capture` 匯入 `captureAssets`，將 `bridge` 內容作為行內指令碼附加至 iframe 入口回應末尾，並對該入口的 `?__artis_capture=v1` 請求提供 `renderer` JavaScript 模組。兩者均沿用預覽的存取控制與 CSP。隔離的第三方頁面需自行接入截圖指令碼。

UMD 部署須先載入 GE runtime，再按依賴順序載入外掛，最後載入 Artis。`editor-gizmo` 依賴 GUI、rich-text 和 multimedia 外掛；各外掛全域性名稱及完整指令碼示例見[包級參考](https://github.com/galacean/artis/blob/HEAD/packages/artis/README.md#load-the-umd-build-from-a-cdn)。生產環境請自託管 CDN 資源。

### 在 Artis App 閱讀器中接入標註

在可信任閱讀器的掛載函式中使用選用的 `DocumentContext.annotation`。使用者可以透過畫布工具點選目前投影片，也可以按閱讀器的標註按鈕。`request()` 會開啟可編輯的草稿，使用者確認傳送後才建立任務。

```ts
const current = () => ({
  id: pages[index],
  label: title,
  role: 'slide',
  metadata: { page: index + 1, source: pages[index] },
});
const surface = context.annotation?.registerSurface({
  id: 'slides.page',
  hitTest: () => current(),
});
button.onclick = () => surface?.request({ target: current() });
return () => surface?.dispose();
```

每張卡片可註冊一個 Surface。同一版本內的物件 ID 應保持穩定。`hitTest([x, y], signal)` 接收卡片可見區域的相對座標，左上為 `[0, 0]`，右下為 `[1, 1]`。可非同步傳回結果，超過 350 毫秒就改用一般畫布標註。選用的 `rect` 以相同比例填寫左、上、寬、高。`metadata` 只放使用者願意分享的必要資訊。

命中結果的 `controls` 可宣告顏色、範圍、下拉式選單和開關。用 `applyControl(id, value, phase)` 處理 `preview`、`preview-original` 和 `reset`，分別用於預覽、比對原樣及還原。請勿將暫時預覽寫入作品。訊息只保留變更欄位的原值和目標值。

## 接入清單

- 容器構造時已掛載且尺寸非零；
- Item ID 唯一且穩定，業務持久化不儲存 Player ID；
- 寫操作經 Command/Operations，非同步操作等待 Promise 或 `completion`；
- 高頻資料事件經過合併處理；
- 解除安裝時解綁宿主事件並呼叫 `dispose()`；
- 只從 `@galacean/artis` 包根匯入。

## 只引入畫布的產品還需要什麼

上面的最小生命週期無需 Agent、daemon、模型憑據或 Studio 協作服務。宿主按自己的產品需求補上工具 UI、持久化、資源與匯出即可。

將 `items` 和 `ruler` 一併寫入宿主資料服務；重新開啟時傳入新例項的 `run({ items, ruler })`，恢復業務元素和標尺。僅收到 `scene.datachange` 不代表後端已儲存，需處理節流、請求失敗和版本覆蓋。生產專案應提供明確的儲存狀態。

上傳和生成資源應有穩定 URL；截圖得到的是影象結果，不能代替可編輯 schemas 的儲存。需要匯出能力時按元素型別組合相應模組，不要求先接模型。後續若加入 Agent，沿[自有 Agent 接入](../developer-agent-integration/)新增 Bridge，無需重建產品外殼。
