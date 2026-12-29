# Artis 文档站

[English](./README.md) | 简体中文

这里是 Artis 的多语言手册、API 参考和搜索页面。直接阅读[中文手册](content/manual/zh-CN/index.md)，或按下面的步骤预览网站。

## 本地预览

准备 Node.js 24+、pnpm 10+ 和 Make。在仓库根目录运行以下命令，然后打开[本地文档站](http://localhost:8000/)。

```sh
pnpm install --frozen-lockfile
make site-data
pnpm dev:site
```

## 更新内容

| 要修改的内容 | 源文件 | 更新预览数据 |
| --- | --- | --- |
| 使用手册 | `site/content/manual/<语言>/` | `make manual-sync` |
| 包介绍 | 对应包的 README | `make package-readmes` |
| API 参考 | 包导出的类型和注释 | `make api-docs` |

更新内容后运行 `make search-index` 重建搜索索引。`make site-data` 会依次执行以上步骤。请修改源文件，`site/data/` 下生成的文件在重新构建时会被覆盖。

[文档配置](docs.config.json)指定要生成的 API 版本。构建历史版本时可能需要与配置版本同名的 Git 标签，例如 `1.0.0`。这些标签由维护者在 npm 发布后[手动创建](../docs/developing-zh_CN.md#包版本管理)。若无法访问，可将完整的 API 快照恢复到 `site/data/api/`。详见[文档数据](../docs/developing-zh_CN.md#文档数据)。

## 部署

完整多语言站点请使用 [GitHub Pages 联合构建](#github-pages)，同时发布网站、文档数据和 Studio。

网站默认从站点路径下的 `data/` 目录读取文档数据。例如，网站部署在 `/artis/` 时，数据路径为 `/artis/data/`。使用 `SITE_BASE_PATH` 设置站点路径，`VITE_SITE_ORIGIN` 设置规范网址的来源。

如果单独部署数据，将 `site/dist/` 发布到网站，将 `site/data/` 发布到 CDN，并在 `docs.config.json` 中将 `dataBaseUrls.production` 设为 `data/` 之前的地址前缀。留空或仅含空格时，网站回退到站点路径下的 `data/`。

## GitHub Pages

完整多语言站点的静态路由数量已超过 `make build-site` 的 10,000 条上限，请用 `make build-pages`（或 `pnpm build:pages`）联合构建网站和 Studio。配对后，浏览器直接向用户电脑上的 App Service 请求项目数据。项目、Agent 进程和模型凭据都留在用户电脑上。

### 构建与预览

在仓库根目录执行以下命令。部署到自己的仓库或域名时，把示例地址换成包含部署子路径的完整网址。构建、预览和[浏览器验收](../docs/app-service-integration-zh_CN.md#pages-发布物)使用同一个 `--url`。

```sh
PAGES_URL=https://galacean.github.io/artis/ make build-pages
pnpm preview:pages --url https://galacean.github.io/artis/
```

打开预览服务在终端打印的本地地址。以上述部署地址为例，可以逐项检查这些路径。

| 内容 | 路径 |
| --- | --- |
| 首页与手册 | `/artis/zh-CN/`、`/artis/en/` 及各自的 `manual/` 子目录 |
| 文档数据 | 由 `dataBaseUrls.production` 指定的 CDN（未配置时为 `/artis/data/`） |
| Studio 与已保存项目 | `/artis/app/`、`/artis/app/?project=<id>` |
| 任务追踪 | `/artis/app/session-trace.html` |

Studio 在 App 内切换语言。项目链接把 ID 放在查询参数中，刷新时浏览器仍然加载同一个 `app/index.html`。

[构建脚本](../scripts/build-pages.mjs)把网站和 Studio 放入 `.pages/`。脚本通过临时配置从当前源码生成手册、API 参考、包 README 和搜索索引以产出静态路由，无需历史 Git 标签。若 `docs.config.json` 中已配置 `dataBaseUrls.production`，浏览器直接从该 CDN 拉取文档数据，`.pages/` 不会重复打包 `data/`；未配置时自动将 `data/` 一并复制到 `.pages/data/`。[静态路由脚本](../scripts/pages-routes.mjs)使用 docs-tools 的内部接口，负责检查路由数量和产物大小，升级工具时需要核对这些接口。

部署地址决定网站的 `SITE_BASE_PATH` 和 Studio 的 `ARTIS_APP_BASE_PATH`。构建会设置 `VITE_ARTIS_APP_URL` 与 `VITE_ARTIS_CONNECT_REQUIRED=true`，让 Studio 在配对成功后才访问项目接口。

### 使用独立的文档 CDN

将 `make site-data` 生成的 `site/data/` 发布到 CDN，并在 `site/docs.config.json` 的 `dataBaseUrls.production` 中填入 `data/` 之前的地址前缀（例如 `https://cdn.example.com/artis/`，对应 API 清单地址 `https://cdn.example.com/artis/data/api/manifest.json`）。该前缀同时用于手册、API、包 README 和搜索索引。CDN 需允许浏览器跨域读取，包含与本次发布的包、版本和路由匹配的完整数据。API 译文不随 Git 托管，发布前应先应用译文并重建搜索索引。清空 `dataBaseUrls.production` 并重新构建即可恢复站内数据。

### 部署与上线检查

默认构建供源码验收使用。配对页显示 `pnpm app:connect`，在已安装依赖的仓库根目录运行，无需全局链接。确认 Connect 已发布后，在 GitHub 仓库的 Actions 变量中设置 `ARTIS_CONNECT_TAG`，取值为 `latest`、`beta` 或 `alpha`，再重新构建。清空变量并重新构建即可恢复源码命令。

在本机预览正式版时，可先执行 `export ARTIS_CONNECT_TAG=latest`，再运行构建和验收命令。页面会显示 `npx @galacean/artis-connect@latest` 并带上当前访问地址。切换域名、端口或本机预览不会切换命令类型。发布 npm 包本身不会更新已生成的网站。

在目标 GitHub 仓库选择 **Settings → Pages → Source → GitHub Actions**，允许部署环境访问 `main`。若在其他仓库开发，先把目标版本同步到 GitHub。推送到 `main` 会自动发布，也可在 Actions 中选择 **Deploy Artis website and App**，在 `main` 上手动运行。

[部署工作流](../.github/workflows/deploy-site.yml) 获取正式站点地址后，调用一次 [CI](../.github/workflows/ci.yml)。CI 用 Node.js 24 构建和测试项目，复用已构建的包生成网站与 App，再用浏览器检查导航和 CLI 配对。验收通过后，部署任务直接发布这次检查过的 `.pages` 产物。只有部署任务拥有 Pages 写入权限。CLI 需要单独发包。

1. 用 HTTPS 打开 Studio，核对配对命令中的 App 地址包含 `/app/`。自定义站点需通过 [Connect](../apps/connect/README-zh_CN.md) 的 `--app-url` 传入完整 App 地址。
2. 检查浏览器拒绝本机网络权限后能否重试并授权。断线或邀请过期后，页面应重新提供配对入口。具体步骤见[本地调试](../docs/developing-zh_CN.md#本地-connect-调试)和[配对与授权](../docs/app-services-zh_CN.md#connect-配对与授权)。
3. 刷新已保存项目，打开任务追踪页，检查协作和任务事件流，再分别加载图片、HTML 和 PDF。

同一 `galacean.github.io` 下的仓库共享来源和浏览器存储。需要单独隔离时，请使用专用域名。
