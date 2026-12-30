# 用 Artis Connect 连接本机 Agent

配对后，Studio 可以访问本机项目并启动任务。只与信任的网站配对。项目和文件保存在本机，Agent 可能将提示词和相关文件发送给模型服务，并使用你的账户额度。

## 第一次连接

1. 在终端运行 `node -v`，确认版本为 24 或更高。如果你用 nvm 管理 Node.js，可以先运行 `nvm use 24`。确认能在同一个终端使用已登录的 Agent。
2. 打开 Artis App，点“复制命令”。官方站点的 npm 正式版命令是 `npx @galacean/artis-connect`。如果命令带有 `@beta`、`@alpha` 或 `--app-url`，请保留渠道、完整地址和引号，以便连接当前站点。
3. 根据命令开头选择运行位置。运行后保持终端打开，在自动打开的新标签页中核对站点地址，再按浏览器提示允许访问本机网络。

| 命令开头 | 在哪里运行 |
| --- | --- |
| `pnpm app:connect` | 在 Artis 源码仓库根目录运行。需要 pnpm 10+。首次使用先执行 `pnpm install --frozen-lockfile`，缺少构建产物时命令会自动构建，无需全局链接。 |
| `npx` | 在任意目录运行，无需克隆仓库或全局安装 Artis。首次运行时，npm 可能询问是否下载，请核对包名后确认。 |

如果当前项目已安装旧版 Connect，可在空目录运行，或用 `npx @galacean/artis-connect@latest` 明确选择正式版。连接自部署站点时，请保留原命令的 `--app-url` 参数。

### 找不到 npx 时怎么连接 · `npx: command not found`

如果 `node -v` 显示 24 或更高版本，且 `npm -v` 能显示版本号，可将复制的命令开头的 `npx` 换成 `npm exec --`。官方正式版可直接运行下面的命令。

```sh
npm exec -- @galacean/artis-connect
```

保留双横线 `--`，让 npm 把后续参数传给 Connect。使用测试版或自部署站点时，保留原命令中的版本标签、`--app-url` 和带引号的完整地址。

如果 Node.js 版本过低或找不到 npm，请[安装 Node.js 24 或更高版本](https://nodejs.org/en/download)，重新打开终端并运行 `node -v` 和 `npx --version`。

## 用一次真实修改检查连接

首页的模拟对话和示例画布留在首页。点击“用我的 Agent 试试”会打开 Studio，由你输入第一条请求。

在新项目中附上一张图片，发送“把附件放到画布上作为主图，再加一个绿色标题‘春天’”。完成后刷新页面，检查主图和标题是否还在，并试着分别移动它们。

要验证[换图确认](../agent-proposals/)，附上一张图片并要求“用附件替换主图，保留位置和角度”。接受后应能看到新图，图层数不变。拒绝后应保留原图。

## 保存、备份和迁移项目

Connect 首次启动时会自动创建数据目录。终端的 `Project data directory` 显示实际路径。`--data-dir` 优先于 `ARTIS_CONNECT_DATA_DIR` 环境变量。两者均未设置时，直接运行 CLI 会使用以下目录。

- macOS · `~/Library/Application Support/Artis`
- Windows · `%LOCALAPPDATA%\Artis`
- Linux · `$XDG_DATA_HOME/artis`

Linux 未设置 `XDG_DATA_HOME` 时使用 `~/.local/share/artis`。清理 npm 缓存不会删除默认目录里的项目。

备份或迁移前，先在启动服务的终端按 Ctrl+C，等服务退出。将整个数据目录复制到安全的位置。要恢复，请复制备份到一个新目录，在原命令末尾加上 `--data-dir "/path/to/restored-copy"`，将示例路径换成新目录的实际路径。确认项目和素材完整后再处理旧目录。

### 提示数据版本不兼容时怎么办

当 Connect 识别出受支持的开发版数据时，终端会显示目录和项目数。输入 `y` 确认后，旧数据会移到同级备份目录，终端会显示路径。新工作空间不会导入旧项目。按 Enter 或 Ctrl+C 可取消并保留原数据。

使用 `--json` 或非交互式终端时不会自动备份。想保留原目录并单独体验，可以在命令后加上 `--data-dir "./artis-new"`，指定一个新的空目录。遇到无法识别的数据版本，请先检查是否有新版 Connect，或使用创建数据的版本。请妥善保管备份，里面可能包含凭据。

## 断开和重连

- **找不到项目**时，核对终端中的 `Project data directory`，重启时沿用相同的 `--data-dir`。在原终端按 Ctrl+C 停止服务会保留已保存的项目。
- **没有自动打开网页**时，使用终端中的配对链接。链接仅可用一次，5 分钟后过期，请勿分享。浏览器授权默认持续 8 小时，服务停止后失效。重新运行命令可获取新链接。
- **找不到 Agent** 时，检查本机安装和登录状态，再到“设置 → 模型与提供商”重新检测。
