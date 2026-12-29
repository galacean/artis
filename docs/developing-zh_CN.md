# Artis 开发指南

[English](./developing.md) | 简体中文

面向从源码开发、测试和发布 Artis 的贡献者，命令均从仓库根目录执行。App 使用方法见[用户手册](../site/content/manual/zh-CN/studio-workspace.md)，CLI 用户见 [Connect README](../apps/connect/README-zh_CN.md)。

| 开发任务 | 阅读入口 |
| --- | --- |
| 启动 Studio、调试后端或配对本机 Agent | [选择启动方式](#agent-子项目) |
| 准备提交或排查 CI 失败 | [按改动选择检查](#校验) |
| 接入或部署 App Service | [架构、扩展点与连接](app-services-zh_CN.md) |
| 修改 Agent、会话或工作区 | [运行与工作区契约](agent-workspaces-zh_CN.md) |
| 修改上传、附件、作品结果或项目存档 | [项目文件与存档](project-files-zh_CN.md) |
| 接入网页预览 | [HTTP 文档预览](document-viewers-zh_CN.md#http-网页预览) |
| 开发阅读器或 Viewer 插件 | [Viewer 扩展](document-viewers-zh_CN.md) |
| 开发业务插件、工作区 Skill 或幻灯片 | [插件设计与验收](../packages/plugins/README-zh_CN.md) |
| 调整包版本 | [包版本管理](#包版本管理) |
| 发布静态站点与 App | [GitHub Pages](../site/README-zh_CN.md#github-pages) |
| 选择回归范围、执行验收 | [App Service 测试指南](app-service-integration-zh_CN.md) |

## 环境与安装

- Node.js `>= 24.0.0`
- pnpm `>= 10.0.0`

```bash
pnpm install --frozen-lockfile
```

## 本地开发

| 要做什么 | 从哪里开始 |
| --- | --- |
| 调试画布 SDK | `pnpm dev` 打开 [Artis](http://localhost:3000/)，同一服务可切换到 [SceneArtis](http://localhost:3000/?mode=scene) |
| 调试 Design System | `pnpm dev:design-system`，默认端口 3002 |
| 修改 Studio、Agent 或后端 | 见下方[启动方式](#agent-子项目) |
| 预览文档站 | 首次运行或更新内容后执行 `make site-data`，再用 `pnpm dev:site` 打开 8000 端口。见[文档数据](#文档数据) |

固定端口被占用时 Vite 会退出。macOS 和 Linux 上可用 `pnpm app:down --include-demos --dry-run` 预览当前 worktree 的 App、站点和演示进程，`make stop-dev` 会停止它们。

## Agent 子项目

### 选择启动方式

| 场景 | 在仓库根目录运行 | 会启动什么 |
| --- | --- | --- |
| 从源码体验本机 Agent | `pnpm app:up -- --only local` | [Studio](http://localhost:3001/) 和本机 daemon |
| 边改边调试 | `pnpm dev:agent`（即 `dev:agent:local`） | Web 和 daemon，并监听共享服务代码的变化 |
| 网页连接已有服务 | `pnpm dev:agent:remote` | 只启动 Web，连接目标见下方代理示例 |
| 验证 CLI 配对 | `pnpm app:up -- --only connect` | Web 和当前仓库的 Connect，默认打开配对页 |
| 体验容器中的 Agent | `pnpm app:up -- --only opensandbox` | OpenSandbox 后端和[带鉴权的开发代理](http://127.0.0.1:4031/)，先按[宿主说明](../apps/backend/README-zh_CN.md#启动)配置 |
| 单独调试容器后端 | `pnpm dev:agent:backend` | 只启动后端并监听源码变化。先在终端导出[后端环境变量](../apps/backend/README-zh_CN.md#启动)，将 `ARTIS_BACKEND_DATA_DIR` 设为绝对路径 |

`pnpm app:up` 默认启动本机服务、Connect 和已配置的 OpenSandbox。要对比本机直连和配对两种方式，可用 `pnpm app:up -- --only local,connect --no-open`。`--no-open` 让终端打印配对链接，浏览器由你手动打开。两者共用 Web，项目默认分别保存在 `.aa/` 和 `.aa/connect-demo/`。`--only` 明确指定的服务无法启动或复用时，命令会报错。

已有服务支持浏览器直接访问时，可用 `VITE_ARTIS_SERVER_URL` 指定地址。需要同源转发时，下面的配置会把网页发往 `/artis-api` 的请求转给指定后端。

```sh
ARTIS_SERVER_PROXY_TARGET=http://127.0.0.1:4181 \
VITE_ARTIS_SERVER_URL=/artis-api \
pnpm dev:agent:remote
```

这个示例只配置转发。服务要求令牌时，使用宿主提供的[鉴权连接](app-services-zh_CN.md#启动和连接)或对应的开发代理。请勿将服务密钥写入 `VITE_*`。

### 查看和停止服务

在另一个终端运行 `pnpm app:status`，查看当前 worktree 的服务、端口和连接目标。启动器通过 `.aa/services/` 找到已登记的实例，核对后会复用匹配的进程。用 `app:up` 验证后端改动时，先停掉旧进程再启动。

同时执行多个 `app:up` 时，同一 checkout 的预检、构建和启动依次进行，后一个等待后重新检查并复用服务。启动器异常退出后等待会解除，无需删除锁文件。

- **端口被占用**时，`pnpm app:status` 会显示 PID 和能查到的工作目录。直接在当前终端运行 `pnpm app:up` 即可处理，无需找回最初启动服务的终端。
- **要用原端口**时，核对 `app:up` 列出的目录和服务，选择停止旧实例再启动。当前目录的健康服务会复用，配置不匹配或异常时可确认重启。停止范围包括同一启动器管理的服务及其子进程，已连接的页面会断开。无法确认归属的进程不会提供停止选项。按回车取消。
- **要保留旧实例**时，可选临时换端口，脚本中可运行 `pnpm app:up -- --only local --auto-ports`。Web 与后端的连接会一起更新。`app:status` 显示原端口和临时端口，重复启动会复用仍在运行的实例。停机后恢复原配置，`.env.local` 不变。如果换端口会导致已运行的服务连错目标，请先停止相关服务。固定使用两套端口见[服务配置](#服务配置)。
- **数据目录被占用**时，先停止持有该目录的实例。不要删除数据库锁。
- **停止服务**时，Ctrl+C 只关闭本次启动的子进程。`pnpm app:down -- --dry-run` 可预览范围，`pnpm app:down` 会停止当前 worktree 的 App 服务，包括复用的进程。项目和独立管理的 Docker 或虚拟机会保留。

如果另一个目录的 Artis 实例占用了配置的端口，`pnpm app:down` 会在处理完当前目录后单独询问是否停止它。直接回车保留它。非交互运行、`--dry-run`、`--force` 和 `--include-demos` 都会保留其他目录的实例。状态查询和交互处理支持 macOS 和 Linux，其他系统请从启动终端停止服务。

### 服务配置

同一台电脑上可以同时运行两个 worktree。第一份使用默认配置，第二份在 SDK 根目录写入自己的 `.env.local`，或在启动时临时覆盖端口。

```sh
ARTIS_WEB_PORT=3101 ARTIS_PORT=4100 pnpm app:up -- --only local,connect
```

第二份 App 从 3101 打开，连接 4100 上的 daemon。Connect 共用 3101 的网页，配对服务另选可用端口。两个 worktree 默认各用自己的 `.aa/`。若手动设置了 `ARTIS_AGENT_DATA_DIR`，请分别指定目录，换端口无法解决同一数据库的写入冲突。

| 配置项 | 默认值 | 谁使用 |
| --- | --- | --- |
| `ARTIS_WEB_PORT` | 3001 | Web、daemon 的允许来源、本地 Landing 和 Connect |
| `ARTIS_PORT` | 4000 | daemon 监听和 Web 开发连接 |
| `ARTIS_SITE_PORT` | 8000 | 本地站点 |
| `ARTIS_BACKEND_PORT` | 4181 | OpenSandbox 后端和本机代理 |
| `ARTIS_BACKEND_WEB_PORT` | 4031 | OpenSandbox 代理入口和默认允许来源 |
| `ARTIS_CONNECT_PORT` | 0 | 启动器传给 CLI，0 表示自动分配 |

启动器优先读进程环境，再读根目录 `.env.local`。OpenSandbox 还可在 `apps/backend/.env` 提供其余参数。使用显式的 `ARTIS_BACKEND_ORIGINS` 时，请同步维护允许访问的网页来源。端口由 `scripts/service-config.mjs` 统一解析。长期使用的端口建议写入各自的 `.env.local`，这样单独启动站点、查询状态和运行验收脚本时也能读到相同设置。

### 注册外部宿主

外部模块导出 `services` 数组，使用同一个模块路径和服务 ID 管理进程。

```sh
pnpm app:up -- --services /path/to/host/services.mjs --only example
pnpm app:status -- --services /path/to/host/services.mjs --only example
pnpm app:down -- --services /path/to/host/services.mjs --only example --dry-run
pnpm app:down -- --services /path/to/host/services.mjs --only example
```

模块只注册要交给本地工具管理的进程，已部署的服务可直接供 App 连接。模块接口和示例见[宿主管理包](../packages/service-host/README-zh_CN.md)。

### 本地 Connect 调试

要同时启动 Web 和 Connect，运行 `pnpm app:up -- --only connect`。如果已有开发服务器或 Pages 预览，直接在仓库根目录运行配对页提供的 `pnpm app:connect --app-url …`。先确认当前终端使用 Node.js 24+ 并已安装仓库依赖。缺少 CLI 或运行依赖的构建产物时，命令会自动构建，重连会复用已有产物。修改源码后请主动运行 `pnpm --filter @galacean/artis-connect... build`。

以下步骤仅用于验证全局链接。先在另一个终端用 `pnpm dev:agent:remote` 启动 Web，再从仓库根目录运行以下命令。请确保 pnpm 的全局可执行文件目录已加入当前终端的 `PATH`。

```sh
pnpm --filter @galacean/artis-connect... build
pnpm --dir apps/connect link --global
artis-connect --app-url http://localhost:3001 --data-dir .aa/connect-demo
```

自定义 Web 端口时同步修改 `--app-url`。也可以用 `ARTIS_CONNECT_BIN` 指定 `app:up` 要测试的 CLI 可执行文件。配对与授权原理见 [App Service](app-services-zh_CN.md#connect-配对与授权)，自动验收见[测试指南](app-service-integration-zh_CN.md#connect-连接)。

## 校验

| 改动范围 | 建议检查 |
| --- | --- |
| 单个包 | `pnpm --filter <包名> test`。跨包改动可直接跑 `pnpm check:ts` 和 `pnpm test`，无需先构建 |
| 演示应用 | `pnpm test:demos` 覆盖 `web-packages/` 下的演示 |
| 服务地址、API 路由、共享包与宿主的依赖 | `pnpm lint`，按[服务依赖边界](app-services-zh_CN.md#服务依赖边界)定位问题 |
| 本地启动器、Viewer 打包或 Pages 构建脚本 | `pnpm test:scripts`，这些脚本测试独立于 `pnpm test` |
| CLI、后端入口、Skill 或随包分发的资源 | [验证构建产物](#源码和发布产物各自怎样验证)，确认安装后能启动和读取资源 |
| 站点与 App 联合部署 | 按 [Pages 指南](../site/README-zh_CN.md#构建与预览)在目标子路径下检查导航和配对 |

首次运行前安装 Chromium 和 FFmpeg，确保终端能找到 `ffmpeg` 和 `ffprobe`。工作区测试会生成一段短视频，读取视频信息并提取封面。Ubuntu 可运行 `sudo apt-get update && sudo apt-get install -y ffmpeg`，macOS 可运行 `brew install ffmpeg`。

提交 PR 前运行 `pnpm ci:verify`。这个命令已包含 `pnpm lint` 和 `pnpm test:scripts`。[CI](../.github/workflows/ci.yml) 另跑 `pnpm check:connect-package --all-packages`。

创建、重新打开或推送新提交到 PR 时，CI 会取消同一 PR 上仍在运行的旧检查，并使用 `/preview/fork/` 子路径验收 Pages。普通分支推送不会单独触发 CI。推送 Git 标签时会独立运行检查。推送到 `main` 时，[部署工作流](../.github/workflows/deploy-site.yml) 调用同一套 CI，按正式站点路径验收并发布通过检查的产物。

### Artis 浏览器 E2E

```sh
pnpm --filter @galacean/artis exec playwright install chromium
```

在 `packages/artis/tests/e2e/cases/<case-name>/` 下添加 `index.html`、`main.ts` 和 `styles.css`。用 `pnpm --filter @galacean/artis test:e2e:serve` 在 4101 端口浏览案例，`test:e2e` 从源码构建并在浏览器中验证交互、渲染和资源释放。

已构建 SDK 时，`pnpm --filter @galacean/artis verify` 会检查包边界、ESM、CJS、类型声明和浏览器案例。发布前的 `verify:release` 会先运行该包的测试并重新构建。

## 构建

`pnpm build` 按依赖顺序构建公共包、daemon、Connect 和 OpenSandbox 后端。要单独生成 Studio 网页，用 `pnpm --filter @galacean/artis-agent-web build`。要把站点和 App 部署到同一子路径，用 `pnpm build:pages`，输出到 `.pages/`。

### 源码和发布产物各自怎样验证

源码测试用 `*.test.ts(x)`，通过 `tsconfig.base.json` 直接引用源码。构建时关闭源码别名。用 `*.artifact.ts` 检查发布包中的入口和资源，例如 CLI 需要的 Skill 文件。

发布产物测试会在 Chromium 中分别加载媒体导出包的 ESM 和 CJS 入口，验证插件注册、富文本画面和批量序列帧 ZIP。首次运行前执行 `pnpm --filter @galacean/artis exec playwright install chromium`。

```sh
pnpm build
pnpm test:artifacts
```

## 包版本管理

用 `make version` 更新受影响的[公开包](../scripts/release-packages.mjs)，将版本改动随 PR 提交。打包时，`workspace:*` 会替换为精确版本。若 Connect 需要新版 App Server，或内置的 daemon 有变更，记得同时升级 Connect。选择 npm 标签不会修改版本号。

合入后，维护者在 GitHub Actions 中运行 [Publish npm packages](../.github/workflows/npm-publish.yml)。选 `Dry Run` 可查看产物，选 `main` 上的 `Publish` 可在同一次运行中预演并审批发布。

在本地用 `pnpm run publish:list` 查看清单，用 `pnpm run publish:dry-run --tag beta` 预演。报告和压缩包保存在 `.artifacts/`。三个命令默认选中所有公开包，可用 `--group cli` 或重复传入 `--filter` 缩小范围。在包名后加 `...` 可包含仓库内的运行依赖。

发布流程会构建待发包及其构建依赖，只打包并验收选中且尚未发布的版本。例如，发布 Connect 时会构建内置的 daemon，但不会单独发布 daemon。只有待发清单包含 Connect 时才检查 CLI 安装和配对。

新包用本地命令首发，后续版本可继续在本地发布，也可配置信任后用 Actions 发布。登录有权限的 npm 账号，在与 `origin/main` 一致的干净工作区运行 `pnpm run publish --tag beta --filter @galacean/artis`。用 `--tag` 指定 npm 发布渠道，可选 `alpha`、`beta` 或 `latest`。核对清单后按终端提示确认。

本地命令和 Actions 都只将验收过的压缩包发布到 npm，Git 标签由维护者手动管理。确认各包版本发布成功后，如需打标签，请使用发布摘要中的提交 SHA 或 `release.json` 的 `sha` 字段，避免在 `main` 更新后误标其他提交。

## 文档数据

手册维护在 `site/content/manual/`，包介绍维护在各包 README。`make site-data` 把手册、API、README 和搜索索引写入 `site/data/`，该目录不提交。只同步手册可用 `make manual-sync`。

API 版本和数据地址由 `site/docs.config.json` 配置。目标版本与当前包版本一致时读取本地源码，否则读取对应 Git 标签；缺少标签或网络不可用时，可恢复完整快照后重建。需要保留历史版本和译文时，先恢复相应归档，检查 manifest 后再发布。需要强制重建已有 API 快照时，运行以下命令。

```bash
pnpm exec galacean-docs api generate --config site/docs.config.json --force
```

修改公共 API 时同步类型、TSDoc、示例与手册。翻译经 `api extract` 和 `api apply` 更新后运行 `make search-index`。独立托管和 `make build-site` 的路由限制见[站点说明](../site/README-zh_CN.md)。完整多语言站点使用 [Pages 构建](../site/README-zh_CN.md#github-pages)。

## 清理与维护

排查构建缓存时，`pnpm clean:declaration` 清理 TypeScript 增量记录，保留手写声明。`pnpm clean:all` 还会删除所有工作区和根目录的 `node_modules/`，之后需重新安装依赖。

## 怎样查找和运行脚本

`pnpm accept --list` 列出可单独运行的验收场景。每次选择一个场景，例如 `pnpm accept slides --web http://localhost:3001`。涉及真实模型和创建沙箱的命令需要额外参数，见[验收说明](app-service-integration-zh_CN.md)。浏览器测试支持环境变量 `ARTIS_BROWSER_CHANNEL=chrome`。

服务启停使用 `pnpm app:up`、`pnpm app:status` 和 `pnpm app:down`。开发脚本与进程识别在 `scripts/dev/`，验收场景在 `tests/acceptance/`，脚本测试在 `scripts/tests/`。新增验收场景时同时登记到 `scripts/accept.mjs`，运行 `pnpm test:scripts` 检查。
