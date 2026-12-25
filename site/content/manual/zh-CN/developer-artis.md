# 集成 Artis 画布

Artis 运行于浏览器环境，接入时需要已挂载且有非零尺寸的容器。以下示例展示从创建实例、加载元素到销毁实例的最小生命周期。

## 接入注意事项

- 在客户端容器挂载且尺寸非零后创建实例。
- 每个实例只调用一次 `run()`；整体换稿时释放旧实例并创建新实例。
- 可撤销写入使用 Command/Operations，保存业务 Schema 与稳定业务 ID。
- 卸载时解绑宿主监听并调用 `dispose()`；初始化失败也须释放实例。

模式选择和运行输入详见 [Artis API](../../api/artis/) 与[SceneArtis 接入专题](../developer-scene/)。

## 安装与运行环境

```bash
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

`@galacean/effects-math` 是 peer dependency，版本以 npm 包声明为准。Artis 依赖浏览器 DOM、Canvas 和 WebGL；SSR 应用须等客户端容器挂载后再创建实例。容器应具有稳定的非零宽高：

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

在 `run()` 前订阅需要的事件。每个实例只调用一次 `run()`；整体换稿时应释放旧实例并创建新实例。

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

## 构造期配置

通过 `ArtisOptions` 配置实例的初始状态。运行期设置应使用对应 namespace。

| 字段 | 默认值 | 用途 |
| --- | --- | --- |
| `background` | 未设置 | `color`、`image`、`chess-board` 或 `dot-board` 背景 |
| `enableHistory` | `true` | 是否记录可撤销命令 |
| `maxHistoryLength` | `100` | History 上限；须为大于等于 1 的整数 |
| `states` / `defaultState` | `[]` / `move` | 追加的 State 与初始 State ID |
| `preferences` | 内置偏好 | 页面、元素、标尺、截图、尺寸适配和异步加载初值 |
| `gizmoConfigs` | `[]` | 产品级 Gizmo 配置覆盖，按数组顺序合并 |
| `perf` | `false` | 从构造阶段启用性能采集；接收报告仍需启用 monitor |
| `fallbackSize` | `[1024, 1024]` | 无有效资源尺寸时的兜底值；宽高须为正有限数 |
| `fontLoadMaxAttempts` | `3` | 字体最大加载次数，包含首次请求，最小为 1 |
| `editGotoPlaying` | `true` | 编辑刷新后 Renderer 是否继续播放 |
| `assetImportProvider` | 未设置 | 宿主文件上传与 Effect 预处理能力 |
| `contextRecovery` | 未设置 | WebGL context 丢失和恢复回调；设置后自动启用 |

`preferences` 表示终端用户偏好，`gizmoConfigs` 表示产品交互默认值，二者不可互相替代。见 [Gizmo 配置](../developer-gizmo-config/) 和 [Artis API](../../api/artis/)。

## 写入、撤销与保存

需要进入 History 的修改应通过 `artis.command` 或封装 Command 的 `artis.operations` 执行，并等待异步 Command 的 `completion`：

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

`artis.command.executePlan()` 可以将 2 到 4 条支持的同步命令合并为一次可撤销事务。每步的 `commandId` 决定 `args` 的补全和类型检查；可用 `AtomicCommandStep` 声明步骤数组，通过 `getAtomicPlanCommands()` 查询当前实例已注册的可用命令。

```ts
artis.command.executePlan([
  { commandId: 'transform.move', args: { itemIds: ['title'], deltaPosition: [24, 0] } },
  { commandId: 'item.setVisibility', args: { itemIds: ['label'], visible: true } },
])
```

保存时，将 `artis.item.getItemSchemas(undefined, true)` 得到的 `items` 与 `artis.operations.rulerData` 得到的 `ruler` 一并持久化。直接修改低层 Element、Item、Store 或 Player 不会进入 History，也可能绕过同步边界。`scene.datachange` 可在拖动及异步资源更新期间高频触发，持久化应防抖、节流或按版本覆盖。

`Artis` 的业务 ID 与 Player 运行时 ID 可能不同；持久化只保存稳定且唯一的业务 ID。常用 namespace 包括 `element`、`operations`、`item`、`command`、`history`、`selection`、`view`、`states`、`gizmos`、`preferences`、`keybinding` 和 `screenshot`。完整符号和类型见 [API 参考](../../api/artis/)。

## 事件、错误与恢复

在 `run()` 前注册 `artis.ready`、`scene.loaded` 和业务事件。`scene.datachange` 适合触发持久化队列；`artis.error` 与 `artis.warning` 用于宿主诊断。完整事件 payload、时序及恢复行为见 [事件与状态专题](../developer-events/)。

若配置 `contextRecovery`，Artis 会处理 WebGL context 丢失和恢复。恢复期间可能拦截写入。`recreate()` 返回新实例，原实例的业务监听不会自动迁移；应替换引用并重新绑定监听。重建前等待命令和异步资源工作完成。

## 资源、截图与 UMD

本地图片、视频和 Effect 导入通过宿主提供的 `assetImportProvider` 完成。局部截图可使用 `artis.screenshot.generateByItemIds()`。HTML Card 会先按当前尺寸栅格化，再与其他元素组合。

### 卡片截图

海报导出通常需要画布上的旋转和裁切效果。要标注网页上的按钮，则需要用户点击时卡片内部的可见区域。两种截图都可以从 `artis.screenshot` 获取。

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

`captureCard` 返回未应用场景变换的 PNG data URL。默认策略 `fail` 在卡片无法截图时让这一组返回 `undefined`，批量导出的其他组仍可继续。选择 `placeholder` 会在原位置绘制缺图符号。截图专用样式 `cardCaptureStyle` 只在捕获期间生效。

SDK 创建的隔离 HTML 卡片需要允许脚本和 Blob 模块。使用 ESM 构建时请保留随包发布的 `dist/capture/` 资源，首次截图时会按需加载。采用自有 HTTP 预览的 Node 宿主可从 `@galacean/artis/capture` 导入 `captureAssets`，把 `bridge` 文件作为内联脚本附在 iframe 入口响应末尾，把 `renderer` 文件作为 JavaScript 模块提供给该入口的 `?__artis_capture=v1` 请求。两者沿用预览访问控制和 CSP。第三方页面未接入截图脚本时，宿主无法直接读取其隔离内容。

UMD 部署须先加载 GE runtime，再按依赖顺序加载插件，最后加载 Artis。`editor-gizmo` 依赖 GUI、rich-text 和 multimedia 插件；各插件全局名称及完整脚本示例见[包级参考](https://github.com/galacean/artis/blob/HEAD/packages/artis/README.md#load-the-umd-build-from-a-cdn)。生产环境请自托管 CDN 资源。

### 在 Artis App 的阅读器中接入标注

在可信阅读器的挂载函数里使用 `DocumentContext.annotation`。例如，一张卡片播放多页演示文稿时，用户可以用画布标注工具点选当前页，也可以点击阅读器自己的标注按钮。后一种方式通过 `request()` 打开可编辑的草稿。用户确认发送后才创建任务。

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

每张卡片可以注册一个 Surface。内部 ID 在这张卡片的同一版本中应保持稳定。`hitTest([x, y], signal)` 接收卡片可见区域内的相对坐标，左上角为 `[0, 0]`，右下角为 `[1, 1]`。它可以异步返回结果，350 毫秒后回退到普通画布标注。可选的 `rect` 按相同比例填写左、上、宽、高。只把用户愿意发送的少量信息放入 `metadata`。

通过命中结果的 `controls` 可以声明颜色、范围、下拉框和开关控件。`applyControl(id, value, phase)` 处理临时预览、对比原样和恢复，分别对应 `preview`、`preview-original`、`reset`。不要将临时预览写入作品。最终消息保留被修改控件的原值和目标值。

## 接入清单

- 容器构造时已挂载且尺寸非零；
- Item ID 唯一且稳定，业务持久化不保存 Player ID；
- 写操作经 Command/Operations，异步操作等待 Promise 或 `completion`；
- 高频数据事件经过合并处理；
- 卸载时解绑宿主事件并调用 `dispose()`；
- 只从 `@galacean/artis` 包根导入。

## 只引入画布的产品还需要什么

上面的最小生命周期无需 Agent、daemon、模型凭据或 Studio 协作服务。宿主按自己的产品需求补上工具 UI、持久化、资源与导出即可。

将 `items` 和 `ruler` 一并写入宿主数据服务；重新打开时传入新实例的 `run({ items, ruler })`，恢复业务元素和标尺。仅收到 `scene.datachange` 不代表后端已保存，需处理节流、请求失败和版本覆盖。生产项目应提供明确的保存状态。

上传和生成资源应有稳定 URL；截图得到的是图像结果，不能代替可编辑 schemas 的保存。需要导出能力时按元素类型组合相应模块，不要求先接模型。后续若加入 Agent，沿[自有 Agent 接入](../developer-agent-integration/)添加 Bridge，无需重建产品外壳。
