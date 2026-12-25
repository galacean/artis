# @galacean/artis-sandbox-opensandbox

[English](./README.md) | 简体中文

用 `OpenSandboxHost` 在容器里运行 Codex，让项目文件保存在你管理的 Artis 服务上。需要直接运行整套服务时，请按[部署指南](../../apps/backend/README-zh_CN.md)准备镜像、凭据和回调地址。该适配器随 OpenSandbox 后端一起构建。

## 接入自己的服务

使用 Node.js 24+，在仓库根目录运行 `pnpm --filter @galacean/artis-sandbox-opensandbox... build`。可参考[完整接入示例](../../apps/backend/src/main.ts)。

1. 向 `OpenSandboxHost` 提供连接参数、包含 Codex 和工作区 CLI 的镜像，以及独立的认证文件。让容器能访问服务的回调地址。
2. 实现 `load` 和 `save`，按项目 ID 和工作区 ID 记录对应的沙箱 ID，服务重启后才能重新连接。
3. 在 `startAppServer` 的 `configure` 中返回 `runtimes: [host.runtime()]` 和 `workspaceProviders: { opensandbox: host.provider }`，并将 `defaultWorkspaceProvider` 设为 `opensandbox`。

沙箱失效后，新任务可以从已保存的作品和输入重建工作区。保存重要修改后再回收沙箱。运行中的进程和未保存的草稿可能丢失。
