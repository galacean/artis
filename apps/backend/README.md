# Run an Artis App Service with OpenSandbox

[简体中文](./README-zh_CN.md) | English

Store Artis projects on a server you manage and run Codex in OpenSandbox containers. Users need only a browser. For a single computer, you can also [run Studio locally](../../README.md#try-agent-studio).

**Use this example in a trusted development environment.** The development proxy uses a shared credential and cannot distinguish project permissions by user. Before opening access to others, add user authentication, project authorization, quotas and a sandbox cleanup policy.

## Prepare the host and image

Use Node.js 24+, pnpm 10+, Docker and an [OpenSandbox server](https://github.com/opensandbox-group/OpenSandbox) configured with an API key. From the repository root, build an image containing Codex and the workspace CLI. This example uses a macOS or Linux shell.

```sh
pnpm install --frozen-lockfile
pnpm --filter @galacean/artis-workspace... build
image_dir=$(mktemp -d)
pnpm --dir packages/workspace pack --pack-destination "$image_dir"
mv "$image_dir"/galacean-artis-workspace-*.tgz "$image_dir/workspace.tgz"
cp apps/backend/container/Dockerfile "$image_dir/Dockerfile"
docker build -t artis-agent:dev "$image_dir"
```

Make sure the OpenSandbox server can pull or find `artis-agent:dev`. Rebuild the image and create new containers after updating the workspace CLI. Supply credentials at runtime and keep keys and your `.codex` directory out of the image.

## Start the service

Use [the environment template](.env.example) to prepare `apps/backend/.env`. Set `OPEN_SANDBOX_DOMAIN`, `OPEN_SANDBOX_API_KEY`, `ARTIS_SANDBOX_IMAGE` and `ARTIS_CODEX_AUTH_FILE`. Set `ARTIS_CODEX_CONFIG_FILE` if needed. Configure `ARTIS_BACKEND_PUBLIC_URL` with a callback address the container can reach. For a model proxy, set `ARTIS_SANDBOX_PROXY` and keep TLS verification enabled.

Run `pnpm app:up -- --only opensandbox` from the repository root to start the backend and browser proxy together. Defaults are port 4181 for the service, `.aa/open-backend` for data and [port 4031](http://127.0.0.1:4031/) for Web.

For backend development you can instead export the variables in your shell, set `ARTIS_BACKEND_DATA_DIR` to an absolute path and run `pnpm dev:agent:backend`. Without a configured token the service creates `access-token` under that directory. For a data directory at the repository's `.aa/open-backend`, run the following command in another terminal at the repository root.

```sh
node scripts/start-service-app.mjs \
  --backend http://127.0.0.1:4181 \
  --token-file .aa/open-backend/access-token \
  --port 4031
```

If you already run your own service, integrate the [OpenSandbox adapter](../../packages/sandbox-opensandbox/README.md) directly.

## Storage and recovery

Use persistent storage for the server data directory and run one service instance per directory. On restart the service tries to reconnect to the original sandbox. If it has expired, the next task restores saved work and input files in a new container. Unsaved drafts and running processes may be lost. See [workspace recovery](../../docs/agent-workspaces.md).

## Verify the deployment

Create a project in Studio, choose the remote agent and ask it to build a webpage. Check that a card appears on the canvas and that you can open it after reloading. This uses the configured Codex account. See [file and canvas checks](../../docs/app-service-integration.md#canvas-tools-and-real-agents) and [sandbox recovery](../../docs/app-service-integration.md#sandbox-recovery).
