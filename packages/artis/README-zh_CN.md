# @galacean/artis

[English](./README.md) | 简体中文

`@galacean/artis` 是基于 Galacean Effects 的浏览器画布编辑运行时，提供两种使用模式：

- `Artis`：以应用提供的 `ItemSchema[]` 为数据源，适合海报、白板、卡片和素材编排编辑器。
- `SceneArtis`：以 Galacean Effects `JSONScene` 为数据源，适合动画预览、多场景和多尺寸视图编辑。

两种模式都提供元素操作、命令、撤销重做、选区、视口、Gizmo、截图和事件能力。

## 安装

```bash
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

请同时安装 `@galacean/effects-math@1.2.1`。Artis 依赖浏览器 DOM、Canvas 和 WebGL，应在客户端创建实例。SSR 应用需要在客户端挂载阶段再初始化。

如果同时使用 `@galacean/export-media`，请分别测试预览和导出。导出器使用独立的运行环境，画布加载的插件不会自动供导出器使用。使用 CDN 时，请将 Effects 及其插件的版本与所安装的 Artis 包保持一致。

容器在构造前必须已经挂载，并且有非零宽高：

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

## 选择使用模式

| 需求 | 使用模式 | 数据源 |
| --- | --- | --- |
| 应用直接维护元素数组 | `Artis` | `ItemSchema[]` |
| 已有 Effects JSONScene | `SceneArtis` | `spec.JSONScene` 或 URL |
| 需要元素 CRUD、选区、组合和历史 | `Artis` | Item 数据 |
| 需要动画播放、多场景或多尺寸视图 | `SceneArtis` | Scene 数据 |
| 需要将编辑结果回写 JSONScene | `SceneArtis` | `exportScene*()` 返回值 |

自定义编辑器变体继承 `BaseArtis`。详见[扩展指南](https://github.com/galacean/artis/blob/HEAD/site/content/manual/zh-CN/developer-extensions.md)。

详细的模式选择见[站点 Artis 接入指南](https://github.com/galacean/artis/blob/HEAD/site/content/manual/zh-CN/developer-artis.md)和[SceneArtis 接入指南](https://github.com/galacean/artis/blob/HEAD/site/content/manual/zh-CN/developer-scene.md)。

## Artis 最小接入

`run()` 前绑定需要观察的事件。实例就绪时会在 `run()` 返回前触发 `artis.ready`。为每个元素设置唯一且稳定的 ID，以便保存和恢复修改。

```ts
import { Artis, ArtisItemType } from '@galacean/artis'
import type { ArtisRunInput, ItemSchema } from '@galacean/artis'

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

export async function mountArtis (container: HTMLElement): Promise<() => void> {
  const artis = new Artis(container, {
    background: { type: 'color', color: '#ffffff' },
    enableHistory: true,
    maxHistoryLength: 100,
  })

  const onReady = (): void => console.log('Artis ready')
  artis.on('artis.ready', onReady)

  const input: ArtisRunInput = { items }
  await artis.run(input)

  // 返回宿主的卸载函数；组件卸载或路由离开时调用。
  return () => {
    artis.off('artis.ready', onReady)
    artis.dispose()
  }
}
```

同一个实例只调用一次 `run()`。整体换稿时，释放旧实例后创建新实例。

## SceneArtis 最小接入

`SceneArtis` 可以接收已经解析的 `JSONScene`，也可以接收远程 URL。使用 URL 时，资源服务器需要允许浏览器跨域请求。

```ts
import { SceneArtis } from '@galacean/artis'
import type { SceneArtisRunInput, spec } from '@galacean/artis'

export async function mountSceneArtis (
  container: HTMLElement,
  scene: spec.JSONScene,
): Promise<() => void> {
  const artis = new SceneArtis(container)
  const input: SceneArtisRunInput = {
    sources: [{
      url: scene,
      views: [{
        viewSize: [1080, 1920],
        safeArea: [80, 80, 80, 80],
      }],
    }],
  }

  await artis.run(input)

  const nextScene = artis.exportSnapshot().entries[1]
  if (nextScene) {
    const result = await artis.switchScene(nextScene.id)
    if (!result.ok) console.error('Scene switch failed', result.reason)
  }

  return () => artis.dispose()
}
```

每个 source 生成一个原始场景；每个 `views` 项再生成一个尺寸变体。`run()` 和 `reproduce()` 不能并发调用。完整输入、播放和导出方式见[站点开发者文档](https://github.com/galacean/artis/blob/HEAD/site/content/manual/zh-CN/developer-scene.md)。

## 编辑、保存与生命周期

- 需要进入撤销/重做历史的修改应通过 `artis.command` 或封装了 Command 的 `artis.operations` 执行，并等待异步 Command 的 `completion`。
- 卸载时调用 `dispose()` 并清理宿主监听。`recreate()` 会返回新实例，应用需要替换引用并重新绑定事件。
- `gizmoConfigs` 配置产品默认交互，`preferences` 保存终端用户偏好。

### 修改元素并保留撤销历史

在前面的示例中，`await artis.run(input)` 后调用 `await moveTitle(artis)`，可以移动标题。随后可用 `artis.history.undo()` 撤销这次修改。

```ts
import type { Artis } from '@galacean/artis'

export async function moveTitle(artis: Artis) {
  const command = artis.command.execute('item.updateProperty', {
    itemId: 'title',
    property: { position: [160, 80] },
  })
  await command.completion
}
```

创建或替换图片等资源时，请捕获 `completion` 抛出的错误，并检查 `command.failures`。即使等待结束，也可能有个别文件加载失败。能读取 HTTP 响应时，失败记录会包含 `status`。浏览器无法读取响应时，可查看 `error` 和 `resourceUrl`。

### 持久化编辑

监听 `scene.datachange`，合并短时间内的连续修改后再保存。用 `artis.item.getItemSchemas(undefined, true)` 读取元素和层级，用 `artis.operations.rulerData` 读取标尺。SceneArtis 使用 `exportSnapshot()` 和 `reproduce()` 保存和恢复编辑状态，使用 `exportScene*()` 导出播放数据。

### 恢复与交互配置

`recreate()` 返回的是新实例，此时它已经触发过 `artis.ready`。替换原来的引用并重新绑定事件，再更新界面。通过 `gizmoConfigs` 配置默认交互，用 `preferences` 保存个人偏好。

详见[事件与宿主集成](../../site/content/manual/zh-CN/developer-events.md)、[Gizmo 配置](../../site/content/manual/zh-CN/developer-gizmo-config.md)和[排障指南](../../site/content/manual/zh-CN/developer-troubleshooting.md)。

## 公共入口

请从包的主入口导入公开接口。

```ts
import { Artis, SceneArtis } from '@galacean/artis'
import type { ArtisOptions } from '@galacean/artis'
```

`@galacean/artis/core`、`@galacean/artis/utils`、`@galacean/artis/artis`、`@galacean/artis/features` 和 `@galacean/artis/shared` 都不是公共子路径。

### 截取 HTML 卡片

调用 `await artis.screenshot.captureCard(id, { cardCaptureMode: 'viewport' })` 可以截取已挂载卡片的当前可见区域，得到 PNG 数据 URL。截图失败时默认返回 `undefined`。

直接部署 ESM 构建产物时，请将 `dist/capture/` 和 `dist/index.mjs` 一起部署。提供隔离 HTML 预览的 Node 宿主可以从 `@galacean/artis/capture` 导入 `captureAssets`。接入方式和失败处理见[卡片截图](https://github.com/galacean/artis/blob/HEAD/site/content/manual/zh-CN/developer-artis.md#卡片截图)。

## 文档

- [Artis 开发文档导览](https://github.com/galacean/artis/blob/HEAD/site/content/manual/zh-CN/developer-overview.md)
- [集成 Artis 画布](https://github.com/galacean/artis/blob/HEAD/site/content/manual/zh-CN/developer-artis.md)
- [集成 SceneArtis 场景](https://github.com/galacean/artis/blob/HEAD/site/content/manual/zh-CN/developer-scene.md)
- [数据契约与运行环境](https://github.com/galacean/artis/blob/HEAD/site/content/manual/zh-CN/developer-data.md)

仓库级开发、文档检查和发布校验命令见[开发指南](../../docs/developing-zh_CN.md)。

## 通过 CDN 引入 UMD

页面必须先加载 ge 并暴露下表约定的全局名，再加载 Artis：

| npm 包 | 需要的全局变量 |
| --- | --- |
| `@galacean/effects` | `ge` |
| `@galacean/effects-plugin-editor-gizmo` | `ge.editorGizmoPlugin` |
| `@galacean/effects-plugin-ffd` | `ge.ffdPlugin` |
| `@galacean/effects-plugin-gui` | `ge.gui`（注意不是 `ge.guiPlugin`） |
| `@galacean/effects-plugin-model` | `ge.modelPlugin` |
| `@galacean/effects-plugin-multimedia` | `ge.multimediaPlugin` |
| `@galacean/effects-plugin-rich-text` | `ge.richTextPlugin` |
| `@galacean/effects-plugin-spine` | `ge.spinePlugin` |

`editor-gizmo` 的 UMD 依赖 GUI、rich-text 和 multimedia 插件，必须在这三个插件之后加载；Artis 最后加载。下面的示例按此顺序排列。

将已安装的 `@galacean/artis` 包中的 `dist/index.min.js` 复制到网站的 `/vendor/artis/index.min.js`，或将示例中的路径换成你的 CDN 地址。

```html
<!-- 1. 先加载 ge 运行时（必须最先） -->
<script src="https://unpkg.com/@galacean/effects@2.11.2/dist/index.min.js"></script>

<!-- 2. 再加载 Artis 构建所需的全部插件，均须早于 Artis -->
<script src="https://unpkg.com/@galacean/effects-plugin-gui@2.11.2/dist/index.min.js"></script>
<script src="https://unpkg.com/@galacean/effects-plugin-rich-text@2.11.2/dist/index.min.js"></script>
<script src="https://unpkg.com/@galacean/effects-plugin-model@2.11.2/dist/index.min.js"></script>
<script src="https://unpkg.com/@galacean/effects-plugin-multimedia@2.11.2/dist/index.min.js"></script>
<script src="https://unpkg.com/@galacean/effects-plugin-spine@2.11.2/dist/index.min.js"></script>
<script src="https://unpkg.com/@galacean/effects-plugin-ffd@2.11.2/dist/index.min.js"></script>
<script src="https://unpkg.com/@galacean/effects-plugin-editor-gizmo@2.11.2/dist/index.min.js"></script>

<!-- 3. 最后加载 Artis UMD -->
<script src="/vendor/artis/index.min.js"></script>
<script>
  const { Artis, SceneArtis } = window.artis;
</script>
```
