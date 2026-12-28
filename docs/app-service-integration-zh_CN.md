# App Service 测试指南

[English](app-service-integration.md) | 简体中文

从仓库根目录按改动选择检查。环境与 Chromium 安装见[开发指南](developing-zh_CN.md#校验)。浏览器模拟、真实模型调用和容器重建验证不同的行为，只有明确标出的命令会调用模型。

## 自动化复现

| 改动 | 命令 |
| --- | --- |
| 服务注册与进程管理 | `pnpm --filter @galacean/artis-service-host test` 和 `pnpm test:scripts` |
| 公共服务、MCP、项目与会话 | `pnpm --filter @galacean/artis-app-server test` |
| daemon 访问控制 | `pnpm --filter @galacean/artis-agent-daemon exec vitest run tests/http/local-request-guard.test.ts tests/server.test.ts` |
| Web 连接与偏好隔离 | `pnpm --filter @galacean/artis-agent-web exec vitest run src/shared/api/service-connection.test.ts src/shared/preferences-store.test.ts` |
| Agent 探测和选择 | `pnpm --filter @galacean/artis-agent-web exec vitest run src/features/settings/runtime-discovery.test.ts src/features/settings/use-runtime-settings.test.tsx` |
| 工作区文件与冲突 | `pnpm --filter @galacean/artis-workspace test` |
| 沙箱执行和恢复 | `pnpm --filter @galacean/artis-sandbox-opensandbox test` |

改动服务地址、代理或 daemon 引用时加跑 `pnpm lint`。改动包依赖时运行 `node --test scripts/tests/release-packages.test.mjs`。改动 CLI、Skill 或随包资源时运行[产物测试](developing-zh_CN.md#源码和发布产物各自怎样验证)。

## 工作区按需取用与唤醒

- 在对话 A 上传 Logo 和视频，只把 Logo 用在网页里。让对话 B 修改该页。检查 `resource_list`、`work_list`、`resource_fetch` 的返回值。B 应能读到网页和 Logo，未引用的视频无需复制。
- 重复取用应复用相同文件，不能覆盖已修改的草稿。存档恢复、取消任务或撤销权限后，旧任务再取文件应被拒绝。
- 测试时设 `workspaceIdleMs: 1000`，确认执行期间端口保留、空闲后释放。两个窗口并发唤醒只启动一次，草稿仍在。模拟[协议不匹配](agent-workspaces-zh_CN.md#怎样判断工作区协议是否匹配)时应拒绝复用。

## 功能浏览器验收

`tests/acceptance/` 里的场景由 `pnpm accept` 按名称调用。`pnpm test:scripts` 只检查这些场景的注册和脚本引用。Pages CI 运行静态站点和 Connect 配对验收，在没有 Codex 和 agy 的环境下检查项目读写，不会发送模型请求。需要真实 Agent 的场景请在已配置的机器上手动运行。

先运行 `pnpm accept --list` 查看场景，运行 `pnpm test:scripts` 检查命令入口和服务生命周期。下表中的上传、运行器、Viewer 和模型检查会访问 Vite 开发模块，必须使用开发服务器。需要使用系统 Chrome 时，先设置 `ARTIS_BROWSER_CHANNEL=chrome`。

```sh
pnpm --filter @galacean/artis-connect... --filter @galacean/artis-agent-web... build
pnpm dev:agent:remote
```

| 范围 | 命令 | 主要检查 |
| --- | --- | --- |
| 上传与附件 | `pnpm accept file-upload --web http://localhost:3001` | 失败重试、附件与卡片、文件权限和重启 |
| 作品结果 | `pnpm accept work-results --app-url http://localhost:3001` | 部分保存、停止、重试归属和历史回放 |
| UI 工作流 | `pnpm accept ui-intent --web http://localhost:3001` | 普通对话、草稿恢复和迟到响应 |
| 幻灯片 | `pnpm accept slides --web http://localhost:3001` | 单卡发布、翻页、PPTX 与 ZIP 下载、重新启用 |
| 运行器发现 | `pnpm accept runtime-discovery --web http://localhost:3001` | 并发检测、缓存和按需加载模型 |
| 网页预览 | `pnpm accept document-http --app-url http://localhost:3001` | 相对路径、快照、CSP 和授权 |
| 代理路径 | `pnpm accept document-http --app-url http://localhost:3001 --proxy` | 代理前缀与资源授权 |
| 3D 阅读器 | `pnpm accept model-preview --app-url http://localhost:3001` | 软件 WebGL 像素、动画、贴图和回退 |
| 自定义插件 | `pnpm accept plugin-packages --web http://127.0.0.1:3001/` | 安装、跨浏览器、重启与卸载 |
| Viewer 插件 | `pnpm accept viewer-packages --app-url http://localhost:3001` | 沙箱隔离、依赖缺失与清理 |

发现脚本需要本机 Codex，检测到 agy 时也会查询其模型列表。Viewer 打包另测 `pnpm --filter @galacean/artis-workspace test tests/pack-viewer.test.ts`。软件 WebGL 结果不能代表所有 GPU。

## Connect 连接

`pnpm check:connect-package` 会在仓库外安装生产依赖并验证启动、配对和项目访问。以下浏览器检查使用仓库 CLI，追加 `--cli artis-connect` 可验证[已链接命令](developing-zh_CN.md#本地-connect-调试)。

```sh
pnpm accept connect --app-url http://localhost:3001
pnpm accept connect --app-url http://localhost:3001 --agent codex --report /tmp/artis-connect-agent/report.json
```

第一条验证授权、资源读取、刷新、复用、断开、重启和版本错误。第二条**调用本机 Codex 并使用模型额度**，要求正式项目保存修改、画布显示新内容且作品数量不变。

## 项目存档

先完成[浏览器验收](#功能浏览器验收)中的构建。脚本自行启动临时服务。

```sh
pnpm accept project-files
pnpm --filter @galacean/artis-agent-daemon exec vitest run tests/workspaces/project-host.test.ts
```

核对文件和布局一起恢复、重复恢复不增加备份、并发请求和旧任务提交受控、失败能回滚。见[恢复判定](project-files-zh_CN.md#恢复判定与并发保护)。

## Pages 发布物

构建和验收使用相同的 `ARTIS_CONNECT_TAG`。默认检查 `pnpm app:connect`。验证已发布的 npm 命令时，先执行 `export ARTIS_CONNECT_TAG=latest` 再构建和验收。自动验收会核对页面展示的命令，并用仓库 CLI 完成配对和断线重连，不会下载 npm 包。

按[站点说明](../site/README-zh_CN.md#构建与预览)生成 `.pages/`。自定义子路径需传入构建时的 `--url`。公网本地网络权限需要[部署后验证](../site/README-zh_CN.md#部署与上线检查)。

```sh
node --test scripts/tests/build-pages.test.mjs
pnpm accept pages --report /tmp/artis-pages-acceptance/report.json
```

Pages 验收会播放首页演示，点击“用我的 Agent 试试”，核对跳转地址和配对命令中的 App 路径是否与页头入口一致。模拟对话和示例画布只在首页展示。

## Canvas 工具与真实 Agent

模拟执行器检查两次截图、富文本修改、浏览器回执和 PNG 导出下载。

```sh
pnpm accept canvas-mcp --fixture --export --web http://127.0.0.1:3001
```

下列命令**使用真实模型额度**。本机与 OpenSandbox 按[启动方式](developing-zh_CN.md#agent-子项目)选一条。远端配置见 [backend README](../apps/backend/README-zh_CN.md)。

```sh
pnpm accept canvas-mcp --real --local --runtime codex
pnpm accept canvas-mcp --real --local --runtime agy
pnpm accept canvas-mcp --real --export --timeout-ms 900000
```

检查任务完成、随机画布文本读取正确、至少两次截图确实交付图片、浏览器执行修改并持久化回执。导出还需核对下载字节。仅验证文件生成、保存与上画布时用 `pnpm accept backend --agent`，这项也调用模型。自定义宿主可指定 `--url`、`--token-file` 和画布脚本的 `--web`。

## OpenSandbox 标注验收

使用独立的测试服务和数据目录，按 [OpenSandbox 后端说明](../apps/backend/README-zh_CN.md)启动本机代理。确认容器可以访问模型和宿主 MCP，且镜像包含当前版本的工作区工具。`--web` 指向代理提供的 Studio 首页，页面和图片都通过同源的 `/artis-api` 访问项目。请勿在命令中传入令牌。

```sh
pnpm accept annotations --agent opensandbox-codex --web http://127.0.0.1:4031/ --report /tmp/artis-os-page/report.json
pnpm accept annotations --agent opensandbox-codex --web http://127.0.0.1:4031/ --vision --report /tmp/artis-os-image/report.json
```

每条命令都会创建测试项目和工作区，并调用一次真实模型。第一条在同一张网页上点选标题、框选按钮，模拟发送回执丢失后刷新，核对只有一次提交、两处改动及历史图片。第二条随机生成两组五位数字，先标右侧再标左侧，检查 Agent 能否按编号读出正确顺序。预期数字只出现在图片里。两项都检查远端工作区身份、临时预览清理和另一段对话的素材列表。

使用不同的报告路径保留两次结果。验收不会关闭外部后端或销毁该服务管理的沙箱。结束后按测试项目 ID 清理专用环境。

## 容器重建后的恢复

在独立的 OpenSandbox 测试环境运行 `pnpm accept sandbox-recreation --real`。它创建并清理测试容器，不调用模型。检查已保存的作品、输入、预览和导出可恢复，旧任务明确结束，未保存草稿不会误报为已恢复。见[沙箱恢复规则](agent-workspaces-zh_CN.md#空闲回收和沙箱重建)。

## 用真实 Agent 验收插件交付

先启动网页和独立的测试服务。下面第一条命令自建临时 Connect，第二条连接已运行的本地 OpenSandbox 后端。任选一条。每条命令都会使用真实模型，创建项目，在服务中安装并切换 Frame Loop 插件。请使用独立的数据目录和可信的本地测试网页。已有同名插件时应换一套测试数据目录。

```sh
pnpm accept plugin-agent --web http://127.0.0.1:3001/ --agent codex --out /tmp/artis-local-plugin
pnpm accept plugin-agent --web http://127.0.0.1:4031/ --url http://127.0.0.1:4181 --token-file .aa/open-backend/access-token --agent opensandbox-codex --out /tmp/artis-remote-plugin
```

脚本在对话结果中确认安装和启用。它把项目默认帧率设为 8，要求第二轮用插件生成动画，然后核对文件帧率、实际播放、暂停、恢复及停用后的下载。加上 `--replay` 可以使用同一输出目录中保存的插件和作品复测安装与播放。回放不会再调用模型，也无法证明新一轮模型读到了配置。
