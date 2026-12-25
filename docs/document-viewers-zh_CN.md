# 文档卡片、网页预览与 Viewer 插件

[English](document-viewers.md) | 简体中文

上传的 PDF 和 Agent 生成的 PDF 共用阅读器。[文档描述](../packages/app-protocol/src/document.ts)提供入口、版本和文件清单。[App Client](../packages/app-client/README-zh_CN.md#在浏览器中预览文档)负责取文件、选择阅读器和挂载视图。切换阅读器不会改写原件或共享布局。

## 哪些事情由画布负责

以一份演示文稿为例。Agent 在工作区写下一份声明，文件夹里放着页序清单和三张 SVG。画布只需要为这份作品保存一个位置、一组尺寸和一份文件清单。

```tsx
export default <Document id="deck" type="slides.deck" src="output/deck/deck.json" root="output/deck" />;
```

`Document` 是工作区的基础组件，和 `Image`、`Video`、`Audio`、`Text` 一样随宿主提供。普通网页可以省略 `type`。上例加了 `type`，因为 JSON 只能说明文件格式，无法说明里面的 SVG 应该按页播放。启用 Slides 后，工作区会把 `slides.deck` 加入类型声明，并检查清单中的每页是否在作品目录里。关闭插件后，已有卡片保留文件、布局和类型，可以下载。重新启用即可在原地翻页。

[网页插件入口](../packages/plugins/src/web.ts)可以独立提供以下能力。

| 用户在做什么 | 谁负责 | 实际行为 |
| --- | --- | --- |
| 打开一份作品 | Renderer | Slides 按清单读取 SVG，双击卡片后可翻页。HTML 阅读器加载网页包。 |
| 改作品的内容 | Editor | 阅读器声明 `capabilities.edit` 并实现 `editor(context)`。用户选中 HTML 作品后点“编辑作品文件”，可编辑源码或点选静态页面上的文字。Markdown、纯文本使用通用文本编辑器。 |
| 对选中的对象执行操作 | Canvas Actions | 单击选中幻灯片，通过工具栏或右键菜单导出 PPTX、ZIP。UI Design 在发布后提供网页演示、设计系统 Markdown 和 ZIP 导出。 |

[画布操作](../packages/plugins/src/canvas-actions.ts)按选中对象匹配。比如只想给图片加一个操作，插件可以只实现 `canvasActions(item)`，遇到图片返回按钮，其余情况返回空数组。图片仍由画布绘制。宿主按插件和操作 ID 去重，负责展示、取消和下载。只有随应用交付且已启用的可信代码能注册这些操作。从设置安装的 Viewer 在沙箱内只读运行，不能写文件或在宿主工具栏添加按钮。

## 修改怎样保存

假设小林同时改了报名页标题和 CSS。编辑器打开时记录作品版本、文件包摘要、项目恢复次数和各文件的哈希。保存时，服务核对这组信息，在临时工作区验证全部改动，再把整份作品保存为一个版本。如果 Agent 同时改了 CSS，服务会拒绝这次保存。小林可以先复制自己的草稿，再载入最新版本核对。切换编辑方式前也要先保存，避免覆盖另一侧的草稿。

元素编辑只处理 HTML 入口中能唯一定位的静态元素，可以改简单文字、颜色和字号。动态内容需要修改源文件。服务只允许编辑作品 `output/` 下的 HTML、CSS、Markdown、纯文本，每个改动文件最多 2 MiB，可编辑文件合计最多 16 MiB。上传的参考文件和工作区声明保持只读。

工程网页的编辑入口由作品声明决定。设置了 `sourceRoot` 时，网页是从源码生成的，工具栏隐藏“编辑作品文件”，服务端也拒绝直接编辑成品。请让 Agent 修改原工程再构建。普通 HTML、Markdown 和文本文件沿用原有编辑方式。见[工程源码如何随网页保存](agent-workspaces-zh_CN.md#工程源码如何随网页保存)。

## 如何决定打开方式

已有画布数据时调用 `describeDocument(item)`。要核对项目保存的版本时使用 `client.getDocument(projectId, itemId)`。阅读器优先匹配 MIME 类型，缺失或为 `application/octet-stream` 时才参考后缀。

1. 先看单张卡片的选择（包括仅显示附件），然后按作品声明的类型匹配专用阅读器。普通文件再看浏览器的格式偏好。例如将 JSON 默认设为纯文本，`slides.deck` 仍可翻页。
2. 自动模式按优先级选择内置或[官方阅读器](../packages/document-renderers/README-zh_CN.md)。普通文件使用自定义阅读器需要用户主动选择。作品声明了插件提供的类型时，自动匹配对应阅读器。
3. 启动失败时尝试其他可用阅读器，最终回退到原文件下载。禁用保留偏好，卸载清除相关选择。切换或关闭时释放 iframe、事件通道和渲染资源。

## HTTP 网页预览

小林只改了报名页的 CSS。旧标签页应继续加载旧样式，新打开的卡片应显示新样式。为此，服务按入口、依赖路径、内容哈希、大小和 MIME 类型固定**整个网页包**。只改 CSS 也会产生新快照。

```tsx
export default <Document id="page" src="output/site/index.html" root="output/site"/>;
```

`root` 决定收集范围。先将 TSX、npm 依赖和预处理样式构建到输出目录，保留相对路径。CSS 中的 `url()` 相对于样式表，JS 的相对导入以模块为准，页面脚本的 `fetch('./data.json')` 默认相对于网页。

[卡片](../apps/web/src/features/code-workspace/document-card.ts)通过 `previewURL` 获取入口。[客户端](../packages/app-client/README-zh_CN.md)向 `POST /v1/projects/:projectId/items/:itemId/document-preview` 提交入口、清单和 `baseURL`。宿主校验身份、项目归属和正式版本。遇到 `DOCUMENT_STALE` 时先同步画布，再打开预览。

[预览服务](../packages/app-server/src/workspaces/document-preview.ts)签发只读授权，返回形如 `/v1/document-previews/<授权>/<快照>/files/output/site/index.html` 的地址。[文件路由](../packages/app-server/src/http/document-preview-routes.ts)按清单从 `objects/` 读取文件。工作区和沙箱可以离线，App Service 需要在线。

### 授权和 iframe 隔离

- 授权默认 8 小时有效，重启后重新打开文档获取新授权。文件路由支持 `GET`、`HEAD`、预检 `OPTIONS`、Range 和 ETag。缓存复核也检查授权、快照、路径和项目归属。
- `baseURL` 保留 Connect 或代理前缀，仅用于生成地址和安全策略。iframe 无需项目令牌或 Cookie。沙箱省略 `allow-same-origin`，CSP 将脚本、媒体和数据请求限定在该快照目录。
- 缺失依赖时检查清单、裸 npm 导入和外部请求。未保存的静态预览禁用文档脚本。独立宿主可使用内存文件包。

## 制作一个可安装的包

假设小林想让 Agent 把会议记录变成清单，而且换一台电脑也能按原来的样式查看。可以在普通对话里说“做一个可安装的插件，提取待办事项并在画布上显示清单”。Agent 读取 `create-artis-plugin`，将生成规则和预览脚本放进同一个 `.artis-plugin.json`。交付后，用户可以在对话结果或画布卡片上点击“安装插件”，也可以下载文件留待分享。打开项目不会执行安装包。

[完整的清单示例](../skills/create-artis-plugin/references/combined.json)中，技能把待办事项写成字符串数组，阅读器接收这个 JSON 文件。工作区为启用的插件生成类型，声明如下。

```tsx
export default <Document id="tasks" type="user-checklist.list" src="output/tasks.json" />;
```

这里的 `user-checklist` 来自安装包 ID，`list` 是阅读器 ID。给作品标注类型可以让清单直接显示，同时保留普通 JSON 的打开方式。若只需要其中一个功能，可参考[纯技能](../skills/create-artis-plugin/references/skill-only.json)或[纯阅读器](../skills/create-artis-plugin/references/renderer-only.json)。

### 为工作流添加输入模式

[会议待办示例](../skills/create-artis-plugin/references/skill-only.json)把设置页和对话框串在一起。安装并启用后，在输入框中选择“会议待办”。如果服务默认使用表格，这次把格式改为列表、数量改为 2，再粘贴四条记录，Agent 应返回前两条。成功发送后格式回到当前项目的默认值。

一个包可以声明一个 `contributes.composerMode`。填写 `label` 和包内 Skill 的本地 ID `skill`，可选 `icon`、`placeholder` 和 `controls`。宿主把模式 ID 设为 `user-<包 ID>`，给技能 ID 加上模式前缀。控件最多 8 个，每个键只出现一次。

- `{"configKey":"format"}` 读取项目或服务字段。该字段必须显式允许 Agent 读取。个人设置和自由文本都不能绑定。
- 临时字段直接声明 `key`、`title`、`type` 和 `default`。类型支持 `number`、`boolean`、`select`。数字可限制上下界与步长，选择项的值必须唯一。图标菜单的 `icons` 与选项顺序和数量一致。
- 使用 `labelKey`、`placeholderKey`、`titleKey` 和包内 `locales` 翻译文案，字段键和选项值保持稳定。切换语言或模式保留未发送的选择。切换项目、对话或禁用插件会清理对应草稿。
- 绑定的配置加载完成后才可发送。服务端检查字段集合和取值，再将所选技能及 `pluginPreferences["user-<包 ID>"]` 交给 Agent。安装包无需也不能注册宿主 React 代码或服务端工具。

启动本地 Web 后运行 `pnpm accept plugin-agent --composer --agent codex --web http://127.0.0.1:4381/`。该命令在独立的 Connect 环境调用真实模型，创建、下载和安装一个新插件，并检查控件能否限制输出条数。

### 插件设置怎样生效

同一个字段按本轮选择、项目覆盖、服务默认值、插件内置默认值的顺序生效。首页设置服务默认值，项目内修改只记录改动过的项目字段。点击字段旁的恢复按钮并保存，这个项目就会重新跟随服务。UI Design 的服务默认规范只能选内置规范，项目内还可以选本项目独有的规范。

例如 Frame Loop 的新作品默认每秒 12 帧。小林打开一个项目，在“设置 → 插件”点击 Frame Loop 旁边的齿轮，将默认帧率改成 8。下一轮 Agent 把 8 写到新作品的 JSON。已经保存的动画仍按各自的帧率播放。小林选择两倍速观看时，另一台电脑上的同事仍按自己的偏好播放。

| 字段范围 | 保存位置 | 项目恢复时 |
| --- | --- | --- |
| `user` 个人偏好 | 当前浏览器，按服务和插件身份隔离 | 保留 |
| `project` 项目默认值 | App Service 分开保存服务默认值和项目覆盖 | 只恢复项目覆盖，未覆盖的字段继续跟随服务 |
| `service` 服务设置 | App Service，同服务的所有项目共享 | 保留 |

插件只声明一份顶层 `config`。阅读器、编辑器和画布操作按插件读取宿主合并后的值。自定义阅读器的调用方式为 `window.renderViewer(root, file, config, { locale, messages })`。模板和类型约束见[组合示例](../skills/create-artis-plugin/references/combined.json)和[配置协议](../packages/app-protocol/src/plugin-config.ts)。没有配置的插件不显示齿轮。只包含项目配置的插件需先打开项目。

```json
{
  "config": {
    "autoplay": { "title": "自动播放", "scope": "user", "type": "boolean", "default": true },
    "defaultFps": { "title": "新作品帧率", "scope": "project", "type": "number", "default": 12, "min": 1, "max": 120, "step": 1, "agent": true }
  }
}
```

宿主从声明生成开关、数字、文本和下拉选项。服务端也检查类型、取值范围和作用范围。`app_plugin_settings` 只保存覆盖值。保存时按范围核对修订号，同一请求的项目和服务改动在一个事务中完成。两人同时编辑时，较晚的过期提交被拒绝，重新打开即可读取新值。恢复默认会清空当前页面所列范围的覆盖值。删除项目会清理该项目的设置。

只有显式声明 `agent: true` 的项目或服务字段才写进任务的 `.artis/context/plugins/<插件 ID>.json` 只读快照。个人偏好不会注入。任务中途调整配置会在下一轮生效。请勿在配置里保存令牌或其他秘密。UI Design 的默认设备、输出和设计系统也使用共享配置表，工作流和草稿仍由自己的业务表管理。

停用和卸载保留配置。自定义插件按规范化后的整包摘要区分身份，重新安装相同包可以继续用原来的配置。即使插件名和 ID 都相同，内容发生变化也会获得独立的配置。

### 临时选择和多窗口编辑

UI Design 对话框使用项目默认值。假设项目默认做移动端原型，小林在发送前改为桌面端。本次请求带上桌面端参数，发送成功后下一次创作回到移动端。发送失败时可以直接重试。修改项目默认值会更新尚未手动选择的控件，保留正在输入的文字。切换对话或刷新页面会清空临时参数。恢复已有工作流时使用该工作流保存的参数。

个人偏好按服务、插件身份和字段分别保存。两个窗口同时打开设置时，小林可以在一个窗口改播放倍速，在另一个窗口改新作品的帧率。保存时只写入相对打开表单时发生变化的个人字段。两个窗口都主动修改同一项个人偏好时，以最后一次保存为准。项目和服务设置仍由服务端检查修订号。

### 插件如何提供翻译

官方插件在各自目录的 `locales.ts` 中维护翻译。安装包可在顶层提供可选的 `locales`，用语言标记对应一组纯文本。翻译键只在当前插件内有效。以下是一个字段的节选。

```json
{
  "config": {
    "speed": { "type": "number", "scope": "user", "title": "Playback speed", "titleKey": "config.speed", "default": 1 }
  },
  "locales": { "zh-CN": { "config.speed": "播放倍速" } }
}
```

插件和阅读器名称用 `nameKey`，配置标题用 `titleKey`，说明用 `descriptionKey`，下拉项用 `labelKey`。按当前语言标记、基础语言、原文字段的顺序取值。切换语言不会改变字段名、选项值、指令或未保存的输入。沙箱阅读器的第四个参数包含当前语言和该插件的消息表。阅读器应为缺少的消息提供原文。配置表单的业务错误可用 `errors.<错误码>`，保存冲突等通用提示由宿主翻译。

### 交付前怎样试跑

每个阅读器都要带一份 `sample`。例如清单插件可以提供 `{"name":"tasks.json","mediaType":"application/json","text":"[\"买牛奶\"]"}`。文本用 `text`，二进制用 `base64`，解码后每份最多 256 KiB。样本会随插件一起下载，使用虚构数据，避免包含项目隐私。

`extension_package` 先检查包结构、入口和依赖，再把本次检查的编号发给打开该项目的网页。网页在独立的沙箱 iframe 中用样本调用阅读器，检查是否启动、是否报错和是否有可见内容，随后销毁试跑窗口。服务在 30 秒内收到通过结果才发布附件。缺少网页响应时，请保持项目页面打开再试。安装时网页会再试跑一次。试跑只覆盖这份样本的初始展示，播放控制和其他输入需要单独验收。

### 为什么用插件卡片

Agent 仍然用 `Document` 交付一个文件。宿主识别 `.artis-plugin.json` 后，在[卡片](../apps/web/src/features/code-workspace/plugin-package-card.tsx)上显示名称、版本、能力和安装状态。单击卡片可以从浮动工具栏打开审核框，双击进入卡片后可以查看详情、下载或安装。卡片只检查包格式，不把其中的脚本当作普通网页执行。无效文件仍可下载。

对话中的作品结果使用本次保存回执里的项目资源哈希和大小。例如第二轮把 1.0 改为 2.0，从第一轮打开时仍然审核 1.0。安装前会再次验证包和试跑阅读器。安装与启用分两步执行，启用时服务会核对用户确认的包指纹。如果启用失败，已安装的包保持关闭，用户可以重试。相同 ID 的其他内容需要先从设置中卸载已安装的版本。

### 安装和运行

1. 从画布或本轮产物点击“安装插件”。如果已有外部文件或网址，可从“设置 → 插件 → 安装插件”载入。网址支持 HTTPS 和本机回环 HTTP，跨站下载要求 CORS，浏览器不附带凭据、不跟随重定向。
2. 检查生成规则和可读取的格式。“仅安装”保留关闭状态，“安装并启用”在安装成功后立即启用。启用会影响整个服务，下一轮 Agent 任务才会得到新技能。文字指令可能引导 Agent 使用已有工具。
3. App Service 保存整个包。其他浏览器连接同一个服务时，从目录取得已启用阅读器的文件类型和脚本摘要。打开匹配的卡片时，才按摘要请求脚本。普通文件的打开偏好仍保存在浏览器里。
4. 停用后，新的请求无法再取得脚本。浏览器刷新目录后卸载视图，专用卡片可下载原件。重新启用恢复预览。等使用该插件的任务结束后即可卸载，项目文件保留。

阅读器在隔离的 iframe 中执行 `window.renderViewer(root, file)`，只收到入口的 `name`、`mediaType` 和 `bytes`。只安装可信来源的包。自定义插件不能注册服务端代码、MCP 工具、宿主编辑器或画布操作。

### 打包和验收

需要第三方库时，把依赖安装到阅读器项目中，在 `viewer.js` 中导入。将[阅读器示例](../skills/create-artis-plugin/references/renderer-only.json)复制为 `manifest.json`。只删去目标阅读器的 `script` 字段，保留样例文件。执行以下命令将入口和依赖打包为一个浏览器脚本，并校验插件协议及 8 MiB 上限。

```sh
artis-workspace pack-viewer --entry viewer.js --manifest manifest.json --out reader.artis-plugin.json
```

从源码运行时，先在仓库根目录执行 `pnpm --filter @galacean/artis-workspace... build`，然后用 `node packages/workspace/bin/artis-workspace pack-viewer --root <阅读器目录>` 加上上述三个文件参数。所有相对路径都从 `--root` 解析。该命令无需启动服务。

在已构建的项目中启动网页服务，执行 `pnpm accept plugin-packages --web http://127.0.0.1:3001/`。该用例自行启动临时 Connect，验证安装、跨浏览器查看、重启、停用、恢复和卸载。

用真实模型验收时，执行 `pnpm accept plugin-agent --web http://127.0.0.1:3001/ --agent codex`。该命令使用本机已配置的运行时，会产生两轮模型用量。
