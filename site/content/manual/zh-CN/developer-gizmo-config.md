# 配置 Gizmo 外观与交互

GizmoConfig 用于配置线宽、颜色、画笔、遮罩、缩放步长和手柄行为等参数，使用独立于 `preferences` 的配置入口。内置 definition、默认值和类型以 `@galacean/effects-plugin-editor-gizmo` 的 2D 导出和 [Artis API](../../api/artis/) 为准。

## 构造期默认值

使用 `gizmoConfig(definition, partial)` 将配置定义与增量值组合：

```ts
import { Artis, gizmoConfig, maskConfig, viewportNavigationConfig } from '@galacean/artis'

const artis = new Artis(container, {
  gizmoConfigs: [
    gizmoConfig(maskConfig, { brushSize: 30 }),
    gizmoConfig(viewportNavigationConfig, { zoomStep: 0.05 }),
  ],
})
```

注入会复用 `ConfigManager.set` 的合并语义：只覆盖 partial 中的字段，其他字段保留默认值。同一 token 的多条覆盖按数组顺序合并，后者叠加前者。构造配置是产品默认基线，不是锁定值。

`gizmoConfigs` 设置 Gizmo 的默认外观与交互，`preferences` 管理用户偏好。初始化时，标尺的 `enabled` 与 `linesVisible` 以 `preferences.ruler` 为准。

## 运行期读取与更新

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

| API | 行为 |
| --- | --- |
| `get(definition)` | 首次读取时装入默认值，返回只读冻结副本 |
| `set(definition, partial)` | 顶层浅合并；值未变化时不发事件 |
| `reset(definition)` | 恢复 definition 默认值 |
| `onChange(definition, listener)` | 监听指定 token；返回解绑函数 |

不要原地修改 `get()` 返回的对象或嵌套值。内置配置主要依赖 TypeScript 做字段检查；只有 definition 声明 `validate` 时才有额外运行期校验。

## 内置配置族

常用内置 token 按用途分为：

| 用途 | 配置 |
| --- | --- |
| 视口滚轮缩放/平移 | `viewportNavigationConfig` |
| 标尺显示、参考线交互与吸附 | `rulerConfig` |
| 视口包围盒、界外遮罩、安全区 | `viewportOverlayConfig` |
| 预选、框选区域与视频预览 | `selectionPreviewConfig` |
| 移动/缩放吸附参考线 | `selectionSnapConfig` |
| 变换线框、手柄、标签与元素图标 | `resizeSelectionConfig` |
| 图片裁切、扩边网格 | `imageCutConfig`、`imageExpandConfig` |
| 画笔蒙版 | `maskConfig` |
| Sprite 文本精准编辑框 | `spriteTextEditConfig` |
| 视频/生成器反馈图标 | `iconConfig` |
| 元素创建线框 | `itemCreateConfig` |
| Loading shader | `loadingConfig` |
| Effects 子元素编辑权限 | `effectsEditModeConfig` |

具体字段、默认值和类型以 [Artis API](../../api/artis/) 中的配置类型为准，避免在手册维护第二份完整字段表。

## SceneArtis 差异

SceneArtis 构造完成后会强制将 `viewportOverlayConfig.outerMaskEnabled` 设为 `false`。构造参数中的该字段覆盖不会保留；若产品需要界外遮罩，应在实例创建后通过运行期 ConfigManager 设置。

## 自定义配置

自定义 Gizmo 可使用 `defineConfig` 定义带业务前缀的 token，并把它加入 `ArtisOptions.gizmoConfigs`。不同 definition 若使用相同 ID 会冲突。内置 Gizmo 的颜色使用 `0xRRGGBBAA` 格式（如不透明蓝色 `0x3B82F6FF`）；末两位是 alpha，`00` 为全透明，`FF` 为不透明。半透明填充须在颜色值中指定 alpha，不再使用独立的 alpha 配置字段。线宽、命中距离和手柄尺寸应在不同 DPR 与缩放级别验证。

见[扩展专题](../developer-extensions/)了解自定义 Gizmo 和 State 的生命周期。
