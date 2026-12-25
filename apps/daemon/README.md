# Artis local service

[简体中文](./README-zh_CN.md) | English

The local daemon saves Studio projects, runs agents and manages files on your computer. To use a local agent with a hosted Studio page, use [Artis Connect](../connect/README.md). Connect includes the local service. No separate daemon installation is required.

## Development

Use Node.js 24+ and pnpm 10+. Run these commands in the repository root.

```sh
pnpm install --frozen-lockfile
pnpm app:up -- --only local
```

Open [Studio](http://localhost:3001/) and check **Settings → Models and providers**.

- **Codex or agy** can read and write project files. Install the CLI and sign in. Use Codex 0.174.0 or later, or an agy version that supports `acp --sandbox`. If detection fails, set `ARTIS_AGENT_CODEX_PATH` or `ARTIS_AGENT_AGY_PATH` to the absolute path of the executable, restart the service and check again.
- **OpenAI-compatible APIs** support chat and canvas actions. Enter the service URL, model and API key in settings. Choose a file-capable agent to generate files.

## Data and access

Projects are stored in `.aa/` under the repository by default. Set `ARTIS_AGENT_DATA_DIR` to change the location. Stop the service before backing up the entire directory. Keep it private and out of version control because it can contain model credentials. Model requests can include relevant project context.

The development service listens on `0.0.0.0:4000` by default. Local address and browser origin checks restrict ordinary project requests. For loopback only, set `ARTIS_DAEMON_HOST=127.0.0.1`. This may prevent sandboxed agents from calling canvas tools. Public deployments require user authentication and per-project authorization.

[Ports and shutdown](../../docs/developing.md#agent-services) · [Recovery](../../docs/agent-workspaces.md#storage-and-recovery) · [Service integration](../../docs/app-services.md)
