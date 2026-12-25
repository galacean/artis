# @galacean/artis-app-server

[简体中文](./README-zh_CN.md) | English

Provide project, conversation, task, collaboration and file services in a Node.js application. See the [local service](../../apps/daemon/README.md) and [OpenSandbox backend](../../apps/backend/README.md) for complete implementations.

## Start and check a service

Use Node.js 24+ and run `pnpm --filter @galacean/artis-app-server... build` from the Artis repository root. Run this example in a Node.js module that depends on the package. It creates a dedicated data directory, checks the local service and closes the listener. Data remains on disk.

```ts
import { randomBytes } from 'node:crypto'
import { createTokenAccessPolicy, startAppServer } from '@galacean/artis-app-server'

const token = randomBytes(32).toString('hex')
const server = await startAppServer({
  host: '127.0.0.1',
  port: 0,
  dataDirectory: './artis-example-data',
  accessPolicy: createTokenAccessPolicy(token, []),
})

try {
  const response = await fetch(server.url + '/health', {
    headers: { Authorization: 'Bearer ' + token },
  })
  if (!response.ok) throw new Error(String(response.status))
  console.log(await response.json())
} finally {
  await server.close()
}
```

The example checks HTTP access only. To run tasks, register agents and [workspace providers](../workspace/README.md) through `configure` and expose tools through `configureHostTools`. Choose persistent storage and allow a single writer per data directory.

The temporary token is for local testing. In a multi-user deployment, enforce authentication and project permissions through `accessPolicy`. See [App Service integration](../../docs/app-services.md).

## Extension points

- Use `@galacean/artis-app-server/runtime` for agent adapters, sessions and context preparation.
- Use `@galacean/artis-app-server/tools` for host tools and run permissions.
- Import host contracts from `@galacean/artis-app-server/plugin` and supply trusted implementations in `plugins`.
- Use `@galacean/artis-app-server/workspace` for workspace contracts and local paths.
- Use `@galacean/artis-app-server/testing` for in-memory sessions and loading built-in skills in tests.

`GET /v1/projects/:projectId/items/:itemId/document` returns the saved document descriptor after checking project ownership of each resource. HTML previews use a separate time-limited URL.

Official entries are available from `@galacean/artis-plugins/server`. User-installed Skills contain instructions only and start disabled. In a shared deployment, restrict installation, activation and removal to authorized users through the host access policy. See [Plugins](../plugins/README.md).
