# @galacean/artis-sandbox-opensandbox

[简体中文](./README-zh_CN.md) | English

Use `OpenSandboxHost` to run Codex in a container while your Artis service stores the project files. For a complete deployment, follow the [backend guide](../../apps/backend/README.md) to prepare the image, credentials and callback URL. This adapter builds with the OpenSandbox backend.

## Integrate with your service

Use Node.js 24+ and run `pnpm --filter @galacean/artis-sandbox-opensandbox... build` in the repository root. See the [complete integration](../../apps/backend/src/main.ts).

1. Supply `OpenSandboxHost` with connection settings, an image containing Codex and the workspace CLI, and a separate authentication file. Make the service callback URL reachable from the container.
2. Implement `load` and `save` to persist the sandbox ID for each project and workspace. This allows the service to reconnect after a restart.
3. In the `configure` callback to `startAppServer`, return `runtimes: [host.runtime()]` and `workspaceProviders: { opensandbox: host.provider }`. Set `defaultWorkspaceProvider` to `opensandbox`.

If a sandbox expires, the next task can rebuild the workspace from saved work and inputs. Save important changes before recycling a sandbox. Running processes and unsaved drafts can be lost.
