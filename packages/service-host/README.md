# Manage local development services

[简体中文](./README-zh_CN.md) | English

Use `@galacean/artis-service-host` to start a web app, backend and proxy in dependency order, reuse running instances and check which processes belong to a project. A service deployed elsewhere can [connect directly](../../docs/app-services.md#start-and-connect). This tool ships with the source repository.

## Register a service

Use Node.js 24+. Run `pnpm --filter @galacean/artis-service-host build` in the Artis repository. The example assumes a module at `scripts/services.mjs` and a `server.mjs` in the project root that reads `EXAMPLE_PORT` and serves `GET /health`. Make the package available to the project that imports it.

```js
import { ensure, runsFile, startProcess } from '@galacean/artis-service-host';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
/** @type {import('@galacean/artis-service-host').ServiceDefinition[]} */
export const services = [{
  id: 'example',
  resolve({ env }) {
    const port = Number(env.EXAMPLE_PORT ?? 4500);
    return { units: [{
      id: 'example-server', root,
      specs: [{ label: 'Example', port, probe: async port => {
        const response = await fetch(`http://127.0.0.1:${port}/health`, {
          redirect: 'error', signal: AbortSignal.timeout(3000),
        });
        if (!response.ok) throw new Error('Example is unavailable.');
      } }],
      identify: (entry, cwd) => runsFile(entry, cwd, path.join(root, 'server.mjs')) ? 'Example' : undefined,
      start: async () => { await ensure('Example', port, () => startProcess('example', process.execPath, ['server.mjs'], root, { EXAMPLE_PORT: String(port) })); },
    }] };
  },
}];
```

Follow [Register external hosts](../../docs/developing.md#register-external-hosts) to load the module. Use the same module path and ID to start, inspect and stop a service. Only load trusted modules because they run on your computer. A standalone host can also call `await serviceCLI({ definitions: services })`.

## Reuse and shutdown

- Declare dependencies with `after`. Shared units start once. Check files and prerequisites in `prepare`. Use `build` to batch targets in the same group.
- The manager checks process identity and health before reuse. Concurrent launchers for a project wait for the first startup to finish, then check for running instances again.
- Ctrl+C and launch failures stop only processes started by that invocation. Explicit shutdown verifies ownership again. See the [type definitions](src/index.d.ts) for module options.
