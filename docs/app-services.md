# Integrating an Artis App Service

[简体中文](./app-services-zh_CN.md) | English

The same Artis App can work with a local daemon, an OpenSandbox deployment or a host you build. The browser talks to an App Service to load projects and conversations, run tasks, share a canvas and read files. A **host** is the process that serves those requests and chooses where the agent runs.

## First-run welcome projects

App Server ships a small [catalog](../packages/app-server/src/examples/catalog.json). When a new installation first lists its projects, the service downloads the ZIPs marked `initial: true` in the background. Users can create a project immediately and work offline with any imported copy. No agent or model call is needed.

Choose a project to start exploring.

| Project | Canvas layout | Try it |
| --- | --- | --- |
| Weekend Ride | Four groups for printed materials, sign-up, briefing and media | Double-click the sign-up page for a local demo. No data is sent. Browse three slides, play the film or ring the pelican’s bell. |
| Sea Cinema | One group holds a poster frame and a four-step guide | Double-click the sun and drag it. Double-click the title to edit. Select the poster frame to export it separately. |
| Vinyl Sessions | Packaging, listening room and event tools. The last group contains two example pairs | Play the track or rotate the turntable. Each pair includes a TXT file and a plugin package. Review, install and enable a package in Settings → Plugins. Try Line counter on the tracklist for three non-empty lines or ask an agent to extract actions with Meeting actions. |

### Local development and manual import

Run `pnpm app:up -- --only local` and open [Studio](http://localhost:3001/). The local daemon, Connect and the remote backend share the App Server catalog. Examples require no separate build or Pages deployment.

Existing installations skip automatic import. List examples and import an independent copy on the local daemon, then refresh Home. The listing includes localized metadata and cover URLs without downloading ZIPs.

```sh
curl -fsS -H 'Accept-Language: en' http://127.0.0.1:4000/v1/examples
curl -fsS -X POST -H 'Accept-Language: en' http://127.0.0.1:4000/v1/examples/weekend-ride/import
```

### Update an example

The [catalog](../packages/app-server/src/examples/catalog.json) ships with App Server. Keep each `id` stable, order entries for display and omit `initial` or set it to `false` for manual import only. The `tags` and `plugins` arrays describe the project. Import does not install or enable plugins.

1. Run `pnpm examples restore weekend-ride` to unpack the ZIP into `tmp/app-examples/edit/weekend-ride/`. Existing directories are preserved. For a new example, register its `id`, `initial`, `tags` and `plugins` in the catalog and create its edit directory.
2. Edit the project, then run `pnpm examples pack weekend-ride` to validate layers, assets and copy placeholders. Upload the ZIP and WebP cover to separate, publicly readable HTTPS URLs. Retain old files for existing clients.
3. Substitute the real URLs below. The command downloads both files, verifies sizes and SHA-256 hashes and extracts localized titles and descriptions from the ZIP before updating the catalog.

```sh
pnpm examples pin weekend-ride https://example.org/weekend-ride.zip https://example.org/weekend-ride.webp
```

Commit the catalog and release App Server to update the built-in list. The ZIP and cover remain on the resource host. The catalog stores only metadata, URLs and archive integrity information.

### Custom catalogs and caching

Hosts can manage examples independently by setting the `examplesCatalogUrl` option on `startAppServer` or the `ARTIS_EXAMPLES_CATALOG_URL` environment variable to a complete catalog URL. The option takes precedence. Use the built-in schema with absolute HTTPS download URLs. Local tests may use a loopback HTTP catalog and same-origin resources. Set `welcomeProjects: false` to disable both automatic import and example endpoints.

When a remote catalog is unavailable, the service tries the last verified copy for that URL. Initial import remembers project IDs and language and retries missing downloads on later visits. Deleted examples stay deleted. ZIPs are verified by size and SHA-256 and cached under `example-cache/` in the service data directory.

Each ZIP contains the following files at its root.

- `cover.webp` is the catalog thumbnail.

- `project.json` stores layout. A container lists children in layer order in `property.children`. Each child points back through `parentId`. Lock fixed backgrounds and keep separate IDs for editable layers.
- `copy.json` supplies Simplified Chinese, Traditional Chinese and English, with English as the fallback. Localize screenshots with text using placeholders such as `{{chat-image}}` in the field guide.
- The `assets/` directory contains shared media. The importer registers content by hash and uses the regular snapshot and preview services.

For editable plugin works, add a `view` with a work `id`, view `type` and ordered `files`. The host passes localized files to the enabled plugin’s `importView`. UI Design stores the initial prototype as an import without inventing a conversation or run. Slides uses the regular work compiler to save the declaration, deck and three SVG pages as a single card. If the plugin is unavailable on first import, `asset` provides the standalone sign-up HTML or slide cover. Media files and plugin packages are ordinary resources. Import never generates media or installs extensions.

Verify first launch in a separate empty data directory. Opening each canvas without editing should leave the initial snapshot current. Move a sticker, save another snapshot and restore the initial one. Check that groups, cards and resources return together.

## Code map

| Location | Responsibility |
| --- | --- |
| `apps/web/` | Canvas and chat UI |
| `apps/daemon/` | Local agents, workspaces and request checks |
| `apps/connect/` | Launch or reuse a local service and pair it with a website |
| `apps/backend/` | OpenSandbox service entry point |
| `packages/app-protocol/` | Request, response, event and document contracts |
| `packages/app-client/` | HTTP, authenticated connections, uploads and SSE |
| `packages/app-server/` | Projects, works, versions, resources, runs and collaboration |
| `packages/service-host/` | Host registration and local process management |
| `packages/workspace/` | JSX declarations, checks, CLI and workspace protocol |
| `packages/plugins/` | Official business plugins, tools, Skills and Web entries |
| `packages/sandbox-opensandbox/` | Container workspace and agent adapters |
| `packages/agent-sdk/` | Canvas protocol and Bridge for agent operations |
| `packages/app-client/src/renderer/` | Document resources, reader selection and mounting |
| `packages/document-renderers/` | Format readers shipped with the App |

## Service boundaries

A component calls `client.getProjects()` to list projects. During local development the request can go to the daemon. After pairing, Connect supplies the service prefix and authorization. Calling `/v1/projects` directly from a component on a static site would send the request to the website itself.

Run `pnpm lint` from the repository root after changing connections, routes or host dependencies. ESLint reports the line to check. Use the table to decide where the code belongs.

| Finding | Where to make the change |
| --- | --- |
| Hardcoded local address or URL built from a host and port | Keep port defaults in the application and use [service-address.ts](../packages/app-protocol/src/service-address.ts) for URL formatting |
| Web component reads a connection variable, extends `client.baseUrl` or embeds a `/v1/` route | Select the connection in [service-connection.ts](../apps/web/src/shared/api/service-connection.ts) and implement requests in [AppClient](../packages/app-client/src/client.ts) |
| Shared package imports the daemon by source path or package name | Extract reusable logic into a shared package and inject local capabilities when registering the daemon |

The [ESLint rules](../eslint.config.mjs) check service addresses in `site/src`, `apps/*/src` and `packages/*/src`. Tests can use local addresses and API paths. The restriction on importing the daemon also applies to tests in shared package source directories.

Run `node --test scripts/tests/release-packages.test.mjs` after changing the package list or dependencies. After changing pairing or proxy paths, use [browser checks](app-service-integration.md#browser-checks) to verify where requests go.

### Package distribution

The Connect CLI bundles the local daemon. Users can pair immediately after installation, while contributors can still run the daemon from source. The OpenSandbox adapter ships with its backend. Local process management stays in the repository. For a custom backend, use the [App Server extension points](../packages/app-server/README.md#extension-points). See the [public package list](../scripts/release-packages.mjs).

## What a host supplies

```mermaid
flowchart TB
  App[Artis App] --> Client[App Client]
  Client --> Local[Local daemon]
  Client --> Open[OpenSandbox]
  Client --> Other[Custom host]
  Local --> Core[Shared project service]
  Open --> Core
  Other --> Core
  Local --> CLI[Local agent and files]
  Open --> Container[Container agent and files]
  Other --> Adapter[Custom runtime and workspace]
```

Use `configure` to supply a runtime and a workspace provider. The runtime starts, streams, cancels and resumes agent tasks. The provider manages directories, files, the workspace CLI and connections. Both must operate on the same workspace. Supply identity and authorization rules through `accessPolicy`.

The local daemon registers Codex App Server, agy and OpenAI-compatible providers. The OpenSandbox host runs Codex in the container. The App lists the capabilities reported by the service. Account access and execution permissions are checked when a task starts.

`createHostToolRegistry` registers host tools. Local Codex uses dynamic tools. agy and container Codex use HTTP MCP. The host, runtime and access policy share a `ToolTokenStore`. A run token grants access to `POST /v1/mcp` only. Each tool checks the run, project and scope. Verify each runtime with the tools your product requires.

The browser Bridge checks canvas mutations, requests confirmation when required and returns a receipt after persistence. Cancellation prevents late submissions. Screenshots use the runtime's vision input. Use export tools for downloads. File tasks complete when the project accepts the final work. See the [workspace contract](agent-workspaces.md).

### Run tool authorization

Each run gets a fresh tool token scoped to its project, conversation and permitted tools. The token stays valid while the run is active, even if the agent spends hours generating files locally between tool calls. No keepalive is needed.

App Server revokes the token before cleanup on completion, failure, suspension or cancellation. A runtime that supports recovery receives a new token when App Server restores the run. Starting another run in the same conversation also issues a new token with that run’s permissions.

Tool access has no independent timeout. Hosts that need a runtime limit should cancel the run. Workspace idle cleanup is separate.

Custom hosts that issue credentials directly should call `toolTokens.mint(runId, projectId, conversationId, scopes)`. Remove the former third argument, including any `undefined` placeholder. Call `revokeRun(runId)` when the run ends.

## Host registration and process management

A deployed service only needs a connection. For local process management, register a host in `scripts/dev/host-services.mjs` or supply an external module with `--services <module>`. The module provides configuration, process identification, health checks and startup.

The [process manager](../packages/service-host/README.md) batches builds, starts dependencies in order and reuses verified instances. On failure it cleans up only processes it started. Shutdown checks the directory, entry point, start time and data lock.

## Service addresses and ports

See the [development guide](developing.md#service-configuration) for ports, environment variables and multiple checkouts. The address roles below apply to every host.

**One service can have several addresses.** A browser might use the same-origin prefix `/artis-api`, which a development proxy forwards to the backend. Inside the container, localhost refers to the container itself. Set `ARTIS_BACKEND_PUBLIC_URL` to a reachable address. With `https://gateway.example/team/artis`, the MCP callback is `https://gateway.example/team/artis/v1/mcp`. The development proxy binds to loopback. `--browser-host` selects the host name used in the browser.

`app-protocol` provides URL helpers. `AppTransport` resolves prefixes and checks request scope. `AppClient` exposes operations for resources, document edits and collaboration. UI components pass project and file identifiers. Local development preferences use an identifier derived from the data directory, while Connect returns a persistent ID during pairing. Browser storage is scoped to the origin, so a different Web port or domain has separate browser data.

## Start and connect

The [development guide](developing.md#agent-services) covers startup, shutdown, proxy configuration and troubleshooting. External hosts can register with the manager when needed.

A host can also inject the connection before the App loads.

```ts
window.artisService = {
  baseURL: '/artis-api',
  credentials: 'include',
  getAccessToken: async () => session.getAccessToken(),
};
```

The standard entry checks the injected connection, a paired Connect session, `VITE_ARTIS_SERVER_URL` and the development default in that order. An unconfigured production build uses the current site. Supply credentials through a host session or token callback and keep secrets out of `VITE_*` variables. Native image, video and iframe requests need a session or dedicated read-only resource URL.

The browser shares language and theme across services. It stores agent and model selections, active conversations and UI design drafts under each service’s `namespace`. Collaborators must open the same project on the same service. Switching services leaves existing projects where they were saved.

Clearing local preferences resets shared display settings and the current service’s agent, model and conversation choices. Choices for other services are preserved.

## Connect pairing and authorization

Connect launches and pairs a local App Service. The static site serves the UI. The local service runs the agent, manages the workspace and stores projects.

1. The CLI starts or reuses a compatible instance for the website and data directory. New instances listen on a random loopback port by default.
2. The CLI opens the App with a single-use invitation in the URL fragment. The page removes the invitation from the address and checks the protocol and origin. Local pages connect automatically. Pairing on a public site requires explicit approval.
3. The App loads after pairing. Project requests, uploads, events, collaboration and resource reads use the paired connection.

Invitations expire after five minutes. Browser access defaults to eight hours and ends when the service stops. The browser stores the connection grant and stable service identity. Agent sign-in credentials stay with the local service. Pair again after a restart and reuse the data directory to recover your projects. Exiting a second CLI invocation leaves the original service running.

JSON requests use the connection token. Images, videos and iframes use a scoped read-only URL prefix. The workspace proxy keeps control operations separate from resource reads. Saved HTML gets a [grant for a fixed document package](document-viewers.md#http-previews). After a disconnect, the App keeps the current view and offers reconnection. The runtime determines file permissions. Connect leaves global agent configuration untouched.

`apps/connect` manages arguments and instances. The daemon's `connect` module issues and checks grants. `app-protocol/connect.ts` defines the contract. Web's `features/connect` handles pairing and reconnection. The shared App Server saves projects and runs tasks. See the [CLI guide](../apps/connect/README.md), [local setup](developing.md#test-connect-locally) and [pairing checks](app-service-integration.md#connect-pairing).

## Matching the workspace runtime to the host

The launcher checks `workspaceProtocolVersion` in `/health` before reusing a service. The host checks `protocolVersion` in the remote workspace’s `/__artis/state`. Missing or mismatched values block reuse. See [workspace compatibility](agent-workspaces.md#workspace-protocol-compatibility).

The service transfers up to four works concurrently and rechecks them in submission order. A conflict in one work leaves other saved works intact.

## Agent discovery

A slow model catalog should never block another agent. The daemon registers adapters at startup. The first health or runtime request starts parallel probes. `/health` returns immediately and Web polls `/v1/runtimes?background=1` for progress.

- Concurrent probes share a request and cache results for 30 seconds. Refresh skips cached results and discards late answers.
- With `modelsOnDemand`, Web requests `GET /v1/runtimes/agy/models` only when it needs the list. The CLI default remains available on failure.
- Sending probes only the selected agent, sharing any in-flight check. Launch failure invalidates the cache. Probes run no inference. Actual model access still depends on the account.

### Adding a local agent

Use [agy](../apps/daemon/src/runtimes/agy/) as an example. Add a directory for the new CLI and register its factory in the [daemon](../apps/daemon/src/runtimes/index.ts). Connect uses the same package. Remote services register their own adapters.

- `manifest.ts` declares identity, command, priority, capabilities and workspace requirements. Web respects saved choices, otherwise preferring lower priority numbers before considering API profiles.
- `probe.ts` checks readiness. Keep optional model lookups in `listModels`. A failed probe affects only that agent.
- `index.ts` handles launch and cancellation. Keep protocol and session details in the same module. The [OpenAI-compatible adapter](../packages/app-server/src/runtimes/openai/) lives in the shared server package and receives the provider profile store separately.
- Set `descriptor.icon` to an HTTPS image URL or embedded image data. Web uses it in menus, settings and chat, with a generic fallback for missing or failed images. Per-service history keeps display metadata only.

See [browser checks](app-service-integration.md#browser-checks).

## From a file to the canvas

```text
Agent edits output/ and works/
  → Workspace checks the files and fixes a candidate version
  → Project service saves objects, versions and the shared canvas
  → Collaboration broadcasts the change
  → App retrieves resources from the connected service
```

Workspace Vite runs alongside the files. Yjs runs in the project service and browser. The App receives a proxy address. Remote platform and workspace control credentials stay on the server. Adapters can enable polling or JSON request wrapping for gateways while keeping the same authorization and acceptance rules.

## Deployment boundaries

The shared service uses SQLite, an object store and in-process collaboration rooms. Use persistent storage with one owning instance and back up the database and files together. Public deployments also need user and project authorization, quotas and instance routing.

Use the local credential proxy for controlled development. Production hosts should provide their own identity and project access checks, keeping private SDKs and credential issuance in their own repositories.

## Service plugins

Select trusted plugins at composition time with `plugins`. Each service stores its own installed and enabled entries. Clients match available Web entries against `GET /v1/plugins`. Disabling a plugin affects subsequent runs. See [plugin operations](../packages/plugins/README.md) for recovery, saved publications and core-only builds. Only the deployer provides server code. User Skill packages contain instructions only.
