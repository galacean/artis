# Developing Artis

[简体中文](./developing-zh_CN.md) | English

Run these commands from the repository root. If you want to create a project, start with the [Studio manual](../site/content/manual/en/studio-workspace.md) or the [Connect CLI](../apps/connect/README.md).

| Task | Guide |
| --- | --- |
| Run Studio, debug a backend or pair a local agent | [Choose a launch mode](#agent-services) |
| Prepare a pull request or investigate a CI failure | [Validation](#validation) |
| Integrate or deploy an App Service | [Architecture, extension points and connections](app-services.md) |
| Change agent sessions or workspaces | [Agent workspace contract](agent-workspaces.md) |
| Work on uploads, attachments, work results or snapshots | [Project files and recovery](project-files.md) |
| Serve HTML packages | [HTTP document preview](document-viewers.md#http-previews) |
| Build a reader or viewer plugin | [Viewer extensions](document-viewers.md) |
| Develop business plugins, Skills or slides | [Plugin development](../packages/plugins/README.md) |
| Update package versions | [Package versions](#package-versions) |
| Publish the website and App | [GitHub Pages](../site/README.md#github-pages) |
| Select and run regression checks | [App Service tests](app-service-integration.md) |

## Prerequisites and installation

Use Node.js 24 or later and pnpm 10 or later.

```bash
pnpm install --frozen-lockfile
```

## Local development

| Task | How to start |
| --- | --- |
| Work on the canvas SDK | Run `pnpm dev` to open [Artis](http://localhost:3000/) or [SceneArtis](http://localhost:3000/?mode=scene) |
| Work on the Design System | Run `pnpm dev:design-system` on port 3002 |
| Change Studio, agents or a backend | [Choose a launch mode](#agent-services) |
| Preview the documentation site | Run `make site-data` on first use and after content changes, then `pnpm dev:site` on port 8000. See [documentation data](#documentation-data) |

Vite exits when a fixed port is occupied. On macOS or Linux, preview this checkout’s App, site and demo processes with `pnpm app:down --include-demos --dry-run`. Use `make stop-dev` to stop them.

## Agent services

### Choose a launch mode

| Task | Run from the repository root | What starts |
| --- | --- | --- |
| Try a local agent from source | `pnpm app:up -- --only local` | [Studio](http://localhost:3001/) and the local daemon |
| Develop with file watching | `pnpm dev:agent` (alias for `dev:agent:local`) | Web and the daemon, with a watcher for the shared server |
| Connect Web to an existing service | `pnpm dev:agent:remote` | Web alone. See the proxy example below |
| Test CLI pairing | `pnpm app:up -- --only connect` | Web and Connect from this checkout. Opens the pairing page by default |
| Try a container agent | `pnpm app:up -- --only opensandbox` | OpenSandbox backend and [authenticated development proxy](http://127.0.0.1:4031/). Follow the [host setup](../apps/backend/README.md#start-the-service) first |
| Debug the backend alone | `pnpm dev:agent:backend` | Backend in watch mode. Export the [backend variables](../apps/backend/README.md#start-the-service) in your shell and set `ARTIS_BACKEND_DATA_DIR` to an absolute path |

By default `pnpm app:up` starts the local service, Connect and OpenSandbox when configured. To compare direct and paired access, run `pnpm app:up -- --only local,connect --no-open`. With `--no-open`, open the pairing link printed in the terminal. Both modes share Web. The local daemon stores projects under `.aa/` and Connect uses `.aa/connect-demo/` by default. If a service selected with `--only` cannot start or be reused, the command fails.

Set `VITE_ARTIS_SERVER_URL` for a service the browser can access directly. For a same-origin proxy, the following settings forward requests under `/artis-api` to the selected backend.

```sh
ARTIS_SERVER_PROXY_TARGET=http://127.0.0.1:4181 \
VITE_ARTIS_SERVER_URL=/artis-api \
pnpm dev:agent:remote
```

This example covers forwarding only. If the service requires a token, use the host's [authenticated connection](app-services.md#start-and-connect) or its development proxy. Keep service credentials out of `VITE_*` variables.

### Inspect and stop services

Run `pnpm app:status` in a second terminal to check this checkout’s services, ports and connections. The launcher discovers processes through `.aa/services/` and reuses verified instances. When testing a new backend build with `app:up`, stop the old instance first.

Concurrent `app:up` commands serialize preflight, builds and startup for each checkout. The next command waits, checks again and reuses compatible services. A terminated launcher releases this lock without deleting a lock file.

- **Busy port**. Run `pnpm app:status` to see the PID and working directory when available. Run `pnpm app:up` from your current terminal to resolve the conflict.
- **Keep the original port**. Check the directories and services listed by `app:up` before confirming the stop. The launcher reuses healthy local services and offers to restart mismatched or unhealthy instances. Stopping an instance also stops services and children managed by the same launcher and disconnects their pages. Unknown programs have no stop option. Press Enter to cancel.
- **Keep the existing instance**. Choose temporary ports, or run `pnpm app:up -- --only local --auto-ports` in a script. Web and backend connections update together. `app:status` shows the original and temporary ports. Subsequent launches reuse the running instance. The original settings apply again after shutdown. This leaves `.env.local` unchanged. If moving would break a live connection, stop the affected services first. See [service configuration](#service-configuration) for persistent overrides.
- If the **data directory is in use**, stop the instance holding it. Leave the database lock file intact.
- Press **Ctrl+C** to stop only the children of this launcher. Preview the scope with `pnpm app:down -- --dry-run`. Run `pnpm app:down` to stop this checkout’s App services, including reused processes. It preserves projects and independently managed containers and VMs.

If an Artis instance in another checkout occupies a configured port, `pnpm app:down` asks separately whether to stop it after handling the current checkout. Press Enter to leave it running. Non-interactive commands, `--dry-run`, `--force` and `--include-demos` leave other checkouts running. Status and interactive conflict handling work on macOS and Linux. On other platforms stop services in the terminal that started them.

### Service configuration

To run two checkouts, keep the defaults in the first and put overrides in the second checkout's root `.env.local`. For a single launch, pass them in the shell.

```sh
ARTIS_WEB_PORT=3101 ARTIS_PORT=4100 pnpm app:up -- --only local,connect
```

Studio opens on port 3101 and connects to the daemon on 4100. Connect uses the same Web page and requests a free port for its own service. Each checkout has its own `.aa/` by default. If you override `ARTIS_AGENT_DATA_DIR`, choose a separate directory for each checkout. Changing ports leaves the database lock in place.

| Variable | Default | Used by |
| --- | --- | --- |
| `ARTIS_WEB_PORT` | 3001 | Web, allowed daemon origins, local landing page and Connect |
| `ARTIS_PORT` | 4000 | Daemon listener and Web development connection |
| `ARTIS_SITE_PORT` | 8000 | Local documentation site |
| `ARTIS_BACKEND_PORT` | 4181 | OpenSandbox backend and local proxy |
| `ARTIS_BACKEND_WEB_PORT` | 4031 | OpenSandbox proxy and default allowed origins |
| `ARTIS_CONNECT_PORT` | 0 | CLI port requested by the launcher. Zero selects a free port |

Process variables take precedence over the root `.env.local`. OpenSandbox can also read settings from `apps/backend/.env`. If you set `ARTIS_BACKEND_ORIGINS`, keep it aligned with the browser origins. See `scripts/service-config.mjs` for port resolution. Keeping persistent settings in `.env.local` lets the site, status command and acceptance scripts share them.

### Register external hosts

A trusted module exports a `services` array. Use the same module and service ID for startup, status and shutdown.

```sh
pnpm app:up -- --services /path/to/host/services.mjs --only example
pnpm app:status -- --services /path/to/host/services.mjs --only example
pnpm app:down -- --services /path/to/host/services.mjs --only example --dry-run
pnpm app:down -- --services /path/to/host/services.mjs --only example
```

Register only processes managed locally. The App can connect directly to services deployed elsewhere. See the [host package](../packages/service-host/README.md) for the module contract and example.

### Test Connect locally

Run `pnpm app:up -- --only connect` to start Web and Connect together. If a development server or Pages preview is already running, use the pairing page's `pnpm app:connect --app-url …` command from the repository root with Node.js 24+ and the repository dependencies installed. It builds the CLI and its runtime dependencies if missing and reuses existing builds for reconnection. After editing the source, rebuild with `pnpm --filter @galacean/artis-connect... build`.

To test a global link specifically, start Web with `pnpm dev:agent:remote` in another terminal, then run the commands below from the repository root. Check that the pnpm global bin directory is on your terminal’s `PATH`.

```sh
pnpm --filter @galacean/artis-connect... build
pnpm --dir apps/connect link --global
artis-connect --app-url http://localhost:3001 --data-dir .aa/connect-demo
```

If you changed the Web port, update `--app-url`. To use a specific CLI executable with `app:up`, set `ARTIS_CONNECT_BIN`. See [pairing and authorization](app-services.md#connect-pairing-and-authorization) and [automated checks](app-service-integration.md#connect-pairing).

## Validation

| Change | Suggested checks |
| --- | --- |
| One package | `pnpm --filter <package> test`. For changes across packages run `pnpm check:ts` and `pnpm test` without building first |
| Demo applications | `pnpm test:demos` covers `web-packages/` |
| Service addresses, API routes or dependencies between hosts and shared packages | `pnpm lint`. See [service boundaries](app-services.md#service-boundaries) to resolve findings |
| Local launcher, viewer packaging or Pages build scripts | `pnpm test:scripts` runs separately from `pnpm test` |
| CLI, backend entry points, skills or bundled resources | [Test the distribution](#source-and-artifact-tests) to check that the built entry points run and bundled files are present |
| Combined site and App deployment | Follow the [Pages guide](../site/README.md#build-and-preview) to check navigation and pairing under the target path |

Install Chromium and FFmpeg before the first run. The workspace tests use `ffmpeg` and `ffprobe` on your `PATH` to create a short video, read its metadata and extract a poster. Install FFmpeg with `sudo apt-get update && sudo apt-get install -y ffmpeg` on Ubuntu or `brew install ffmpeg` on macOS.

Run `pnpm ci:verify` before opening a pull request. It includes `pnpm lint` and `pnpm test:scripts`. [CI](../.github/workflows/ci.yml) also runs `pnpm check:connect-package --all-packages`.

Opening, reopening, or pushing changes to a pull request starts CI, cancels any previous run for that PR, and checks Pages under `/preview/fork/`. Branch pushes do not start a separate CI run. Tag pushes run checks independently. On pushes to `main`, the [deployment workflow](../.github/workflows/deploy-site.yml) calls the same CI checks with the production site path and publishes the verified artifact.

### Artis browser tests

```sh
pnpm --filter @galacean/artis exec playwright install chromium
```

Add `index.html`, `main.ts` and `styles.css` under `packages/artis/tests/e2e/cases/<case-name>/`. Run `pnpm --filter @galacean/artis test:e2e:serve` to browse cases on port 4101. The `test:e2e` script builds them from source and verifies interaction, rendering and resource lifetimes in a browser.

After building the SDK, use `pnpm --filter @galacean/artis verify` to check package boundaries, ESM, CJS, types and browser cases. The release check `verify:release` runs package tests and rebuilds before verification.

## Builds

`pnpm build` builds public packages, the daemon, Connect and the OpenSandbox backend in dependency order. For Studio alone, run `pnpm --filter @galacean/artis-agent-web build`. To deploy the site and App together, use `pnpm build:pages` to generate `.pages/`.

### Source and artifact tests

Source tests (`*.test.ts` and `*.test.tsx`) use aliases from `tsconfig.base.json`. Package builds disable these aliases. Use `*.artifact.ts` to verify built entry points and bundled resources such as CLI skills.

Artifact tests open the media exporter’s ESM and CJS entries in Chromium and check plugin registration, rich text rendering and batch PNG archives. Before the first run, use `pnpm --filter @galacean/artis exec playwright install chromium`.

```sh
pnpm build
pnpm test:artifacts
```

## Package versions

Run `make version` to update the affected [public packages](../scripts/release-packages.mjs) and include the manifest changes in your PR. Packaging replaces `workspace:*` with exact versions. Bump Connect when it needs a new App Server version or includes changes to the bundled daemon. Selecting an npm tag does not change a package version.

After merging, maintainers use [Publish npm packages](../.github/workflows/npm-publish.yml) in GitHub Actions. Choose `Dry Run` to inspect packages or `Publish` on `main` to preview and approve the same archives.

Locally, use `pnpm run publish:list` to list packages and `pnpm run publish:dry-run --tag beta` to preview them. Reports and archives go under `.artifacts/`. All three commands select all public packages by default. Narrow the scope with `--group cli` or repeated `--filter` options. Append `...` to a package name to include workspace runtime dependencies.

The release builds pending packages and their build dependencies. It packs and verifies only selected versions missing from npm. For example, releasing Connect builds the bundled daemon without publishing it separately. The CLI installation and pairing checks run only when Connect is pending.

Publish new packages locally first. For later versions, use the same command or configure trusted publishing for Actions. Sign in to npm with package permissions and run `pnpm run publish --tag beta --filter @galacean/artis` from a clean checkout matching `origin/main`. Review the plan and confirm in the terminal. Choose the npm dist-tag explicitly with `--tag alpha`, `--tag beta` or `--tag latest`.

The CLI and Actions publish the verified archives to npm and leave Git tags untouched. After verifying the published versions, maintainers can manually tag the release commit. Use the SHA in the release summary or the `sha` field in `release.json`, even if `main` has advanced since publication.

## Documentation data

Edit manuals in `site/content/manual/` and package introductions in each package README. `make site-data` writes manuals, API data, READMEs and search indexes to the ignored `site/data/` directory. Use `make manual-sync` for manuals alone.

`site/docs.config.json` selects the API versions and data addresses. The generator uses local sources for matching package versions and the corresponding Git tag for other versions. If a tag or network access is unavailable, restore the complete API snapshot. Restore any historical versions and translation archives you need and check the manifest before publishing. To rebuild an existing API snapshot, run the following command.

```bash
pnpm exec galacean-docs api generate --config site/docs.config.json --force
```

When a public API changes, update types, TSDoc, examples and manuals. Use `api extract` and `api apply` for translations, then run `make search-index`. See the [site guide](../site/README.md) for standalone hosting and `make build-site` route limits. Use the [Pages build](../site/README.md#github-pages) for the full multilingual site.

## Cleanup and maintenance

To troubleshoot incremental builds, use `pnpm clean:declaration` to clear TypeScript build records. It preserves handwritten declarations. `pnpm clean:all` also deletes all workspace and root `node_modules/` directories, so reinstall dependencies afterwards.

## Finding scripts

Run `pnpm accept --list` and pick a single scenario such as `pnpm accept slides --web http://localhost:3001`. Checks that use real models or provision a sandbox require additional flags. See [acceptance checks](app-service-integration.md). To use system Chrome, set `ARTIS_BROWSER_CHANNEL=chrome`.

Use `pnpm app:up`, `pnpm app:status` and `pnpm app:down` for services. Process discovery and launch code live in `scripts/dev/`, checks in `tests/acceptance/`, and script tests in `scripts/tests/`. Register new checks in `scripts/accept.mjs` and run `pnpm test:scripts`.
