# 可自部署的 Artis OpenSandbox App Service

[English](./README.md) | 简体中文

在你管理的服务器上保存 Artis 项目，让 Codex 在 OpenSandbox 容器里处理文件。使用者只需浏览器。只想在自己的电脑上创作时，可以直接[启动本机工作台](../../README-zh_CN.md#体验-agent-studio)。

**本示例适合受信任的开发环境。** 开发代理使用共享凭据，不能区分用户的项目权限。对外提供服务前，需要接入用户登录、项目授权、资源配额和沙箱回收策略。

## 准备

准备 Node.js 24+、pnpm 10+、Docker 和一个配置了 API 密钥的 [OpenSandbox 服务](https://github.com/opensandbox-group/OpenSandbox)。在仓库根目录构建包含 Codex 和工作区工具的镜像。以下示例适用于 macOS 和 Linux。

```sh
pnpm install --frozen-lockfile
pnpm --filter @galacean/artis-workspace... build
image_dir=$(mktemp -d)
pnpm --dir packages/workspace pack --pack-destination "$image_dir"
mv "$image_dir"/galacean-artis-workspace-*.tgz "$image_dir/workspace.tgz"
cp apps/backend/container/Dockerfile "$image_dir/Dockerfile"
docker build -t artis-agent:dev "$image_dir"
```

确保 OpenSandbox 能拉取或在本机找到 `artis-agent:dev`。升级工作区工具后，重新构建镜像并创建新容器。认证文件在启动时单独提供，请勿将密钥或 `.codex` 目录复制到镜像中。

## 启动

参照[环境变量模板](.env.example)准备 `apps/backend/.env`。设置 `OPEN_SANDBOX_DOMAIN`、`OPEN_SANDBOX_API_KEY`、`ARTIS_SANDBOX_IMAGE` 和 `ARTIS_CODEX_AUTH_FILE`，按需提供 `ARTIS_CODEX_CONFIG_FILE`。用 `ARTIS_BACKEND_PUBLIC_URL` 指定容器能访问的回调地址。模型需要代理时设置 `ARTIS_SANDBOX_PROXY`，保留 TLS 证书验证。

在仓库根目录运行 `pnpm app:up -- --only opensandbox` 同时启动后端和开发代理。默认后端端口为 4181，数据目录为 `.aa/open-backend`，网页入口为[本机 4031 端口](http://127.0.0.1:4031/)。

单独调试后端时，在终端导出环境变量，将 `ARTIS_BACKEND_DATA_DIR` 指向绝对路径，再运行 `pnpm dev:agent:backend`。未配置访问令牌时，首次启动会在数据目录生成 `access-token`。若数据目录为仓库根目录下的 `.aa/open-backend`，可在另一个终端从仓库根目录运行以下命令。

```sh
node scripts/start-service-app.mjs \
  --backend http://127.0.0.1:4181 \
  --token-file .aa/open-backend/access-token \
  --port 4031
```

已有自己的服务时，可直接接入 [OpenSandbox 适配器](../../packages/sandbox-opensandbox/README-zh_CN.md)。

## 存储与恢复

为服务端数据目录挂载持久存储，每个数据目录只运行一个服务实例。重启后，服务会尝试重新连接原沙箱。原沙箱失效时，新任务会在新容器中恢复已保存的作品和输入文件。未保存的草稿和运行中的进程可能无法恢复。详见[工作区恢复](../../docs/agent-workspaces-zh_CN.md)。

## 验证

在浏览器中新建项目并选择远程 Agent。发送一条创建网页的请求，检查画布是否出现作品卡片，刷新后是否仍可打开。此操作会使用配置的 Codex 账号。自动化检查见[文件创作和画布工具](../../docs/app-service-integration-zh_CN.md#canvas-工具与真实-agent)及[容器重建](../../docs/app-service-integration-zh_CN.md#容器重建后的恢复)。
