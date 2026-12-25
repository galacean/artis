# 配置 Gizmo 外觀與互動

GizmoConfig 用於配置線寬、顏色、畫筆、遮罩、縮放步長和手柄行為等引數，使用獨立於 `preferences` 的配置入口。內建 definition、預設值和型別以 `@galacean/effects-plugin-editor-gizmo` 的 2D 匯出和 [Artis API](../../api/artis/) 為準。

## 構造期預設值

使用 `gizmoConfig(definition, partial)` 將配置定義與增量值組合：

```ts
import { Artis, gizmoConfig, maskConfig, viewportNavigationConfig } from '@galacean/artis'

const artis = new Artis(container, {
  gizmoConfigs: [
    gizmoConfig(maskConfig, { brushSize: 30 }),
    gizmoConfig(viewportNavigationConfig, { zoomStep: 0.05 }),
  ],
})
```

注入會複用 `ConfigManager.set` 的合併語義：只覆蓋 partial 中的欄位，其他欄位保留預設值。同一 token 的多條覆蓋按陣列順序合併，後者疊加前者。構造配置是產品預設基線，不是鎖定值。

`gizmoConfigs` 設定 Gizmo 的預設外觀與互動，`preferences` 管理使用者偏好。初始化時，標尺的 `enabled` 與 `linesVisible` 以 `preferences.ruler` 為準。

## 執行期讀取與更新

```ts
const configs = artis.gizmoManager.configs
const current = configs.get(maskConfig)
configs.set(maskConfig, { brushSize: current.brushSize + 4 })

const off = configs.onChange(maskConfig, change => {
  console.log(change.partial, change.previous, change.current)
})

configs.reset(maskConfig)
off()
```

| API | 行為 |
| --- | --- |
| `get(definition)` | 首次讀取時裝入預設值，返回只讀凍結副本 |
| `set(definition, partial)` | 頂層淺合併；值未變化時不發事件 |
| `reset(definition)` | 恢復 definition 預設值 |
| `onChange(definition, listener)` | 監聽指定 token；返回解綁函式 |

不要原地修改 `get()` 返回的物件或巢狀值。內建配置主要依賴 TypeScript 做欄位檢查；只有 definition 宣告 `validate` 時才有額外執行期校驗。

## 內建配置族

常用內建 token 按用途分為：

| 用途 | 配置 |
| --- | --- |
| 視口滾輪縮放/平移 | `viewportNavigationConfig` |
| 標尺顯示、參考線互動與吸附 | `rulerConfig` |
| 視口包圍盒、界外遮罩、安全區 | `viewportOverlayConfig` |
| 預選、框選區域與影片預覽 | `selectionPreviewConfig` |
| 移動/縮放吸附參考線 | `selectionSnapConfig` |
| 變換線框、手柄、標籤與元素圖示 | `resizeSelectionConfig` |
| 圖片裁切、擴邊網格 | `imageCutConfig`、`imageExpandConfig` |
| 畫筆蒙版 | `maskConfig` |
| Sprite 文字精準編輯框 | `spriteTextEditConfig` |
| 影片/生成器反饋圖示 | `iconConfig` |
| 元素建立線框 | `itemCreateConfig` |
| Loading shader | `loadingConfig` |
| Effects 子元素編輯許可權 | `effectsEditModeConfig` |

具體欄位、預設值和型別以 [Artis API](../../api/artis/) 中的配置型別為準，避免在手冊維護第二份完整欄位表。

## SceneArtis 差異

SceneArtis 構造完成後會強制將 `viewportOverlayConfig.outerMaskEnabled` 設為 `false`。構造引數中的該欄位覆蓋不會保留；若產品需要界外遮罩，應在例項建立後透過執行期 ConfigManager 設定。

## 自定義配置

自定義 Gizmo 可使用 `defineConfig` 定義帶業務字首的 token，並把它加入 `ArtisOptions.gizmoConfigs`。不同 definition 若使用相同 ID 會衝突。內建 Gizmo 的顏色使用 `0xRRGGBBAA` 格式（如不透明藍色 `0x3B82F6FF`）；末兩位是 alpha，`00` 為全透明，`FF` 為不透明。半透明填充須在顏色值中指定 alpha，不再使用獨立的 alpha 配置欄位。線寬、命中距離和手柄尺寸應在不同 DPR 與縮放級別驗證。

見[擴充專題](../developer-extensions/)瞭解自定義 Gizmo 和 State 的生命週期。
