# Artis 本机服务

[English](./README.md) | 简体中文

在本机运行 Agent Studio 时，daemon 负责保存项目、调用 Agent 和处理文件。要让已经部署的网页使用本机 Agent，请使用 [Artis Connect](../connect/README-zh_CN.md)。Connect 的安装包已包含本机服务，无需另行安装 daemon。

## 开发

使用 Node.js 24+ 和 pnpm 10+。在仓库根目录运行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm app:up -- --only local
```

打开[本机工作台](http://localhost:3001/)，在“设置 → 模型与提供商”中检查可用的 Agent。

- **Codex 或 agy** 可以读写作品文件。先安装相应 CLI 并登录。Codex 需要 0.174.0 或更高版本，agy 需要支持 `acp --sandbox`。找不到命令时，设置 `ARTIS_AGENT_CODEX_PATH` 或 `ARTIS_AGENT_AGY_PATH` 为可执行文件的绝对路径，重启服务并重新检测。
- **兼容 OpenAI 的 API** 可用于对话和画布操作。在设置中填写服务地址、模型和 API 密钥。需要生成文件时请选择支持文件创作的 Agent。

## 数据与访问

项目默认保存在仓库的 `.aa/` 目录，可通过 `ARTIS_AGENT_DATA_DIR` 更改。备份时先停止服务，保留整个数据目录。目录可能包含模型凭据，请勿公开或提交到版本库。模型请求会按所选服务的配置发送相关上下文。

开发服务默认监听 `0.0.0.0:4000`，常规项目请求受本机地址和网页来源限制。仅需回环监听时可设 `ARTIS_DAEMON_HOST=127.0.0.1`，部分沙箱中的 Agent 可能因此无法回调画布工具。公网部署需要独立的用户身份与项目授权。

[端口设置与停机](../../docs/developing-zh_CN.md#agent-子项目) · [数据恢复](../../docs/agent-workspaces-zh_CN.md#数据持久化边界) · [服务接入](../../docs/app-services-zh_CN.md)
