# 发布 Artis npm 包

[English](publish-guide.md) | 简体中文

在仓库根目录使用 Node.js 24+ 和 pnpm 10。要查看本次 beta 会发哪些包，先构建，再执行预演。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm check:connect-package --all-packages
pnpm run publish:dry-run --tag beta
```

预演会查询 npm、运行待发布包的发布前检查并在本地打包。它不会上传包或移动 npm 标签。成功后查看根目录的 `pnpm-publish-summary.json`，其中 `publishedPackages` 是本次预演的包名和版本。每次预演会覆盖这份本地报告。没有新版本的包会被跳过。

包检查会逐个打开本地压缩包，核对中英文 README、许可证、入口文件和依赖，再在仓库外单独安装 Connect，在空数据目录完成配对，并按包内示例清单中的地址联网下载首次导入的项目。即使某个版本已在 npm 发布，这一步也会检查本地构建。

发布 Connect 后，在仓库外用 `npx @galacean/artis-connect@latest --version` 核对可用版本。若仅发布了 beta，请用 `@beta` 核对。随后将 [Pages 构建](../site/README-zh_CN.md#部署与上线检查)的 `ARTIS_CONNECT_TAG` 设为对应的 `latest`、`beta` 或 `alpha`，重新构建并用配对页的完整命令验收。未设置时页面会提示使用仓库内的 `pnpm app:connect`。

## 选择范围和版本

先在仓库根目录运行 `pnpm run publish:list`。这条命令只列出允许独立发布的包，不访问 npm，也不上传文件。[发布清单](../scripts/release-packages.mjs)按用途分成五组。

| 分组 | npm 包，省略 `@galacean/` |
| --- | --- |
| `canvas-sdk` | artis、artis-agent-sdk、export-media |
| `design-sdk` | design-system、design-system-ui、ppt-editor |
| `document-sdk` | artis-document-renderers |
| `app-service-sdk` | artis-app-protocol、artis-app-client、artis-app-server、artis-workspace、artis-plugins |
| `cli` | artis-connect |

用 `--group cli` 只选中 Connect，或用 `--filter '@galacean/artis-connect...'` 同时选中它的仓库内运行依赖。`--filter` 接受完整包名，可重复传入。`--group` 和 `--filter` 两者选一。分组不会自动包含其他组的依赖。

daemon 在构建时编入 Connect，OpenSandbox 适配器随后端部署，服务管理工具留在仓库。它们和根目录、站点、两个演示、Studio Web、后端应用都标记为 `private: true`。新增包时，若要独立发布就加入清单，否则标记为私有。`pnpm publish:list` 会检查清单和运行依赖。网站发布见 [GitHub Pages](../site/README-zh_CN.md#github-pages)。

1. 用 `pnpm exec update-version --dry-run` 查看可升版的包。这个列表也包含当前版本已发布的包。
2. 用 `npm view @galacean/artis dist-tags --registry=https://registry.npmjs.org` 查看目标包的线上标签。将示例包名替换为本次目标，必要时再查 `versions --json`。
3. 运行 `make version`，勾选本轮使用同一版本的包并输入完整版本号，例如 `1.0.0-beta.3`。不同产品线可以分批运行。工具只改选中包的版本号，发布范围由发布命令决定。
4. 检查版本差异和依赖关系。内部依赖写成 `workspace:*`，pnpm 打包时会填入对应包的精确版本。修改 daemon，或需要 Connect 使用新版 App Server 时，请更新 Connect 的版本。已发布的包不会自动指向新依赖。

**版本号与 npm 标签分别设置。** `--tag beta` 不会给版本号加上 `-beta.3`。全仓预演中如果出现意料之外的包或版本，请先缩小范围或调整版本。预演不检查发布账号权限。

## 预演和验收

发布前按[开发指南](developing-zh_CN.md#校验)运行 CI 检查。普通包在发布前重建，`@galacean/artis` 的 `verify:release` 还会检查包边界、消费端和浏览器用例。只验收 CLI 时用 `pnpm check:connect-package`。

```sh
# 仅 CLI，适合所有运行依赖都已在 npm 上发布的情况
pnpm run publish:dry-run --tag beta --filter @galacean/artis-connect

# CLI 和仓库内的公开运行依赖
pnpm run publish:dry-run --tag beta --filter '@galacean/artis-connect...'
```

首次发布 Connect 时，核对每个运行依赖的精确版本已在 npm 上或列入本次报告，依赖应先于使用它的包发布。

## 发布与核对

核对版本提交和 `npm whoami --registry=https://registry.npmjs.org` 的账号权限。预演、alpha 和 beta 跳过 Git 检查，正式版保留检查。以下命令会上传到公开 npm，请沿用预演范围。

| 目标 | 命令 |
| --- | --- |
| 全仓待发布版本，alpha 标签 | `pnpm run publish:alpha` |
| 全仓待发布版本，beta 标签 | `pnpm run publish:beta` |
| 全仓待发布版本，latest 标签 | `pnpm run publish` |
| 仅 Connect，beta 标签 | `pnpm run publish:beta --filter @galacean/artis-connect` |

发布后用 `npm view @galacean/artis-connect@beta version --registry=https://registry.npmjs.org` 核对版本。在仓库外运行 `npx @galacean/artis-connect@beta --version`，再按 [Connect 验收步骤](app-service-integration-zh_CN.md#connect-连接)检查配对。若中途失败，先查已成功的包和标签，再用原范围重新预演。npm 上已存在的同名同版本无法覆盖。
