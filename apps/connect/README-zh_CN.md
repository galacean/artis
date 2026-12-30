# Artis Connect

[English](./README.md) | 简体中文

Artis Connect 让浏览器里的 Agent Studio 使用你电脑上已登录的 Agent。你可以用它连接自己部署的 Studio，或在本机同时启动网页和连接服务。只与信任的网站配对，该网站会获得访问本机项目和发起任务的权限。

## 开始使用

准备 Node.js 24+、pnpm 10+ 和一个已登录的 Agent。创建或修改网页文件时可选用 Codex。在 Artis 仓库根目录运行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm app:up -- --only connect
```

保持启动终端运行。浏览器请求本地网络权限时先核对网站地址。配对成功后，模型访问权限仍由 Agent 账号决定。

## 连接已部署的 Studio

打开 Studio 并复制完整的配对命令。官方站点的 npm 正式版使用 `npx @galacean/artis-connect`。如果有 `@beta`、`@alpha` 或 `--app-url`，请保留版本标签、完整地址和引号。远程站点需要 HTTPS。

- `pnpm app:connect` 开头的命令在已安装依赖的 Artis 仓库根目录运行。缺少构建产物时会自动构建，无需全局链接。
- `npx` 开头的命令可在任意目录运行。需要 Node.js 24+ 和已登录的 Agent。若当前项目依赖旧版 Connect，可改在空目录运行。安装、数据目录及迁移见[连接指南](https://github.com/galacean/artis/blob/HEAD/site/content/manual/zh-CN/artis-connect.md)。

如果已安装 Node.js 24+ 且能运行 `npm -v`，但找不到 `npx`，只需将命令开头的 `npx` 换成 `npm exec --`。保留版本标签和 `--app-url` 等参数。第一条命令连接官方站点，第二条连接自部署站点，请将示例地址换成自己的 App 地址。

```sh
npm exec -- @galacean/artis-connect
npm exec -- @galacean/artis-connect --app-url https://example.com/app/
```

公开站点首次连接需要确认授权。若网页没有自动打开，使用终端中的配对链接。链接仅可使用一次，5 分钟后过期，请勿转发。重新运行命令可获取新链接。

## 保存项目和断开连接

- 直接运行 CLI 时，项目默认保存在系统的用户数据目录。上面的 `app:up` 命令使用仓库下的 `.aa/connect-demo/`。请以终端显示的 `Project data directory` 为准。要找回项目，使用相同的 `--data-dir`。
- 项目保存在本机。执行任务时，Agent 可能向模型服务发送提示词和相关文件内容。
- 同一站点和目录会复用已启动的服务。在最初启动它的终端按 Ctrl+C 可停止服务，已保存的项目会保留。配对授权默认有效 8 小时，服务停止后失效。

### 提示数据版本不兼容时怎么办

当 Connect 识别出受支持的开发版数据时，终端会显示目录和项目数。输入 `y` 确认后，旧数据会移到同级备份目录，终端会显示路径。新工作空间不会导入旧项目。按 Enter 或 Ctrl+C 可取消并保留原数据。

使用 `--json` 或非交互式终端时不会自动备份。想保留原目录并单独体验，可以在命令后加上 `--data-dir "./artis-new"`，指定一个新的空目录。遇到无法识别的数据版本，请先检查是否有新版 Connect，或使用创建数据的版本。请妥善保管备份，里面可能包含凭据。

## 命令选项

| 选项 | 用途 |
| --- | --- |
| `--app-url <url>` | 指定已部署的 Studio 页面，默认是 `https://galacean.github.io/artis/app/` |
| `--data-dir <dir>` | 指定本机项目数据目录 |
| `--port <number>` | 指定本机服务端口，默认自动选择 |
| `--no-open` | 在终端显示配对链接，手动打开浏览器 |
| `--json` | 以 JSON 格式输出启动事件 |
| `--help`、`--version` | 查看命令帮助或版本 |
