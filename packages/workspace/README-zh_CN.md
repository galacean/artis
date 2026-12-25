# @galacean/artis-workspace

[English](./README.md) | 简体中文

用这个命令行工具把 Agent 生成的文件声明为 Artis 作品，并检查文件和声明是否匹配。直接使用 [Studio](../../apps/web/README-zh_CN.md) 时，服务会为你准备工作区。

## 检查第一件作品

使用 Node.js 24+ 和 pnpm 10+。在 Artis 仓库根目录安装依赖后，选一个新的专用目录。初始化会生成 Agent 指令，请避免使用已有代码项目的根目录。

```sh
pnpm --filter @galacean/artis-workspace... build
node packages/workspace/bin/artis-workspace init --root ./creative-project
```

把下面一行保存为 `creative-project/works/welcome.tsx`，再从仓库根目录运行检查命令。

```tsx
export default <Text id="welcome" text="Hello Artis" />
```

```sh
node packages/workspace/bin/artis-workspace build --root ./creative-project
```

输出中的 `workId` 应为 `welcome`，`status` 为 `ready`。遇到 `invalid` 时，按 `diagnostics` 中的提示修正声明或补齐文件。离线检查只验证本地文件。要在画布中看到作品，还需要 Artis 服务将它保存到项目。

## 交付需要构建的网页

普通 HTML 直接使用 `src` 和 `root`。对于 React、Vue 等生成静态网页的工程，把源码、配置、资源和锁文件放在 `output/tour/`，将 `dist/` 留给生成文件。在 `works/tour.tsx` 声明两个范围。

```tsx
export default <Document
  id="tour"
  sourceRoot="output/tour"
  root="output/tour/dist"
  src="output/tour/dist/index.html"
/>;
```

在工程目录安装项目依赖，把资源基址设为相对路径（Vite 可用 `base: './'`）。回到工作区根目录执行以下命令。

```sh
artis-workspace build-work tour
artis-workspace check
```

第一条命令默认执行 `npm run build`。使用其他命令时可以写 `artis-workspace build-work tour -- npm run site`。工作区在临时副本中执行，复用工程已安装的依赖。请先检查构建脚本。工具不会自动安装包。每次修改源码后重新构建，收到项目保存回执后才算交付。构建失败时上一版仍可打开。

`dist/` 和 `artis-build.json` 由工具维护。请勿放入手写文件。工作区只保留已交付的工程文件，恢复后按需在工程目录执行 `npm ci`。用 `artis-workspace help projects` 查看示例。

## 打包自定义阅读器

用 `artis-workspace pack-viewer` 在本地生成可安装的插件。入口脚本应为 `window.renderViewer` 赋值。先安装所需的浏览器依赖，再到清单的 `contributes.renderers` 中，省略目标阅读器的 `script` 字段，保留匹配格式的 `sample`。每次只打包一个入口。

```sh
artis-workspace pack-viewer --entry viewer.js --manifest manifest.json --out reader.artis-plugin.json
```

无需启动 Artis 服务。命令会把入口与依赖合并成一个脚本，检查插件格式和 8 MiB 上限。相对路径从当前目录或 `--root` 指定的目录解析。在 Studio 的「设置 → 插件」中安装生成的文件。

## 引用文件

例如，将视频和封面放进 `output/clip/` 后，在 `works/clip.tsx` 中写入以下声明。

```tsx
export default <Video id="clip" src="output/clip/video.mp4" poster="output/clip/cover.png" />
```

- 每个 `works/*.tsx` 文件只声明一件作品，文件名与 `id` 一致。只使用自闭合标签和静态字符串属性，工具不会执行 JavaScript。
- 支持 `Image`、`Video`、`Audio`、`Document` 和 `Text`。文件路径相对于工作区根目录。输入文件在 `references/`，作品在 `output/`，临时材料放在 `scratch/`。
- 修改已经引用的文件时可保留原声明。作品内容更新后，位置、分组和卡片尺寸仍由画布管理。

## 项目指令和命令行工具

Artis 会更新工作区中的 `AGENTS.md`。要跨项目使用一套创作方法，可在「设置 → 插件」安装并启用 Skill。手改生成的指令会被覆盖。使用 `.artis/` 以外的目录存放作品和临时材料。

如果服务已把 `artis-workspace` 加入命令搜索路径，在工作区根目录运行下列命令。

| 需要做什么 | 命令 |
| --- | --- |
| 查看组件写法和错误提示 | `artis-workspace help components`、`artis-workspace help diagnostics` |
| 查看可用插件类型和示例 | `artis-workspace help plugins` 或 `artis-workspace help plugins slides` |
| 查看输入或作品 | `artis-workspace context --inputs`、`artis-workspace context --works` |
| 检查修改 | `artis-workspace check` 优先连接运行中的服务，`artis-workspace build` 离线检查 |
| 检查同一文件的两份修改 | `artis-workspace conflicts --file output/page.html` |
| 提交合并后的文件 | `artis-workspace resolve --review <reviewId> --from scratch/merged.html`，使用上一步返回的 ID |

`artis-workspace --version` 会显示工具和协议版本。更新容器中的工作区工具时，参阅[版本匹配与恢复](../../docs/agent-workspaces-zh_CN.md#怎样判断工作区协议是否匹配)。

普通文件使用 `Document`。需要按顺序播放一组 SVG 等业务视图时，在 `Document` 上指定插件声明的 `type`，如 `type="slides.deck"`。已调用 `slides_publish` 的作品会自动生成声明，不要再手写一份。参见[工作区说明](../../docs/agent-workspaces-zh_CN.md)。
