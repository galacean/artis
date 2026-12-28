# App Service testing

[简体中文](app-service-integration-zh_CN.md) | English

Run checks from the repository root. See [Validation](developing.md#validation) for prerequisites and Chromium. Choose tests based on the change. Only commands explicitly marked below call a real model.

## Automated checks

| Change | Command |
| --- | --- |
| Service registration and processes | `pnpm --filter @galacean/artis-service-host test` and `pnpm test:scripts` |
| Shared server, MCP, projects and sessions | `pnpm --filter @galacean/artis-app-server test` |
| Daemon access control | `pnpm --filter @galacean/artis-agent-daemon exec vitest run tests/http/local-request-guard.test.ts tests/server.test.ts` |
| Web connections and preferences | `pnpm --filter @galacean/artis-agent-web exec vitest run src/shared/api/service-connection.test.ts src/shared/preferences-store.test.ts` |
| Agent detection and selection | `pnpm --filter @galacean/artis-agent-web exec vitest run src/features/settings/runtime-discovery.test.ts src/features/settings/use-runtime-settings.test.tsx` |
| Workspace files and conflicts | `pnpm --filter @galacean/artis-workspace test` |
| Sandbox execution and recovery | `pnpm --filter @galacean/artis-sandbox-opensandbox test` |

Run `pnpm lint` for service addresses, proxies or daemon imports. Run `node --test scripts/tests/release-packages.test.mjs` for package dependencies. For CLI, skill or bundled resource changes, include [artifact tests](developing.md#source-and-artifact-tests).

## Workspace delivery and wake-up

- Upload a logo and video in conversation A. Use only the logo in a webpage. Ask conversation B to edit the page. Check `resource_list`, `work_list` and `resource_fetch`. B should have the page and logo without a copy of the unused video.
- Repeated fetches should reuse identical files and preserve modified drafts. Verify that a restore, cancellation or revoked grant blocks stale fetches.
- Set `workspaceIdleMs: 1000` in a test host. The port should remain open during a task and close after inactivity. Two windows waking the workspace concurrently should start it once and retain drafts. Check that a [protocol mismatch](agent-workspaces.md#workspace-protocol-compatibility) prevents reuse.

## Browser checks

Run individual scenarios in `tests/acceptance/` with `pnpm accept`. The script tests check their registration and imports. Pages CI verifies the site and Connect pairing with Codex and agy unavailable and sends no model requests. Run real-agent scenarios manually on a configured machine.

Run `pnpm accept --list` for available checks and `pnpm test:scripts` for the command and service lifecycle tests. Uploads, runtime discovery, Viewer and model checks require the Vite development server for module access. Set `ARTIS_BROWSER_CHANNEL=chrome` to use a local Chrome installation.

```sh
pnpm --filter @galacean/artis-connect... --filter @galacean/artis-agent-web... build
pnpm dev:agent:remote
```

| Area | Command | Check |
| --- | --- | --- |
| Uploads | `pnpm accept file-upload --web http://localhost:3001` | Retries, attachments, cards, access and restart |
| Work results | `pnpm accept work-results --app-url http://localhost:3001` | Partial saves, stop, retries and history |
| UI workflows | `pnpm accept ui-intent --web http://localhost:3001` | Ordinary chat, draft recovery and late events |
| Slides | `pnpm accept slides --web http://localhost:3001` | Publish a deck, navigate, download PPTX and ZIP, and re-enable the plugin |
| Runtime discovery | `pnpm accept runtime-discovery --web http://localhost:3001` | Concurrent probes, caching and model lookup |
| HTML previews | `pnpm accept document-http --app-url http://localhost:3001` | Relative paths, snapshots, CSP and grants |
| Proxy paths | `pnpm accept document-http --app-url http://localhost:3001 --proxy` | Proxy prefix and resource grants |
| 3D models | `pnpm accept model-preview --app-url http://localhost:3001` | Software WebGL pixels, animation, textures and fallback |
| User plugins | `pnpm accept plugin-packages --web http://127.0.0.1:3001/` | Install, restart, new browser and removal |
| Viewer plugins | `pnpm accept viewer-packages --app-url http://localhost:3001` | Sandbox isolation, missing assets and cleanup |

Runtime discovery requires local Codex and queries agy models when available. For viewer packaging, also run `pnpm --filter @galacean/artis-workspace test tests/pack-viewer.test.ts`. Software WebGL does not establish compatibility across GPUs.

## Connect pairing

`pnpm check:connect-package` installs production dependencies outside the checkout and verifies startup, pairing and project access. Browser checks use the repository CLI by default. Add `--cli artis-connect` to test a [linked CLI](developing.md#test-connect-locally).

```sh
pnpm accept connect --app-url http://localhost:3001
pnpm accept connect --app-url http://localhost:3001 --agent codex --report /tmp/artis-connect-agent/report.json
```

The first command checks authorization, resource access, reloads, instance reuse, disconnection, restarts and version errors. The second **uses local Codex and model quota**. The change must reach the saved project and appear on the canvas with the same work count.

## Project snapshots

Complete the build under [Browser checks](#browser-checks). The script starts its own temporary service.

```sh
pnpm accept project-files
pnpm --filter @galacean/artis-agent-daemon exec vitest run tests/workspaces/project-host.test.ts
```

Verify that files and layout restore together, repeated restores reuse backups, stale tasks cannot overwrite a restore and failures roll back. See [concurrent restores](project-files.md#concurrent-restores).

## Pages builds

Use the same `ARTIS_CONNECT_TAG` during build and acceptance. The default checks `pnpm app:connect`. To check the published command, run `export ARTIS_CONNECT_TAG=latest` before both steps. Acceptance verifies the command on screen and uses the checkout CLI for pairing and reconnection without downloading a package.

[Build the site](../site/README.md#build-and-preview) into `.pages/`. For a custom path, supply the same `--url` used at build time. Check local network access [after deploying](../site/README.md#deploy-and-check-the-live-site).

```sh
node --test scripts/tests/build-pages.test.mjs
pnpm accept pages --report /tmp/artis-pages-acceptance/report.json
```

The Pages check plays the homepage demo and opens Studio from the demo button. It verifies that the link and the pairing command use the same App path as the header. The demo stays on the homepage.

## Canvas tools and real agents

The fixture checks two screenshots, rich-text editing, browser receipts and a downloadable PNG.

```sh
pnpm accept canvas-mcp --fixture --export --web http://127.0.0.1:3001
```

The following commands **use real model quota**. Select one for your [running service](developing.md#choose-a-launch-mode). For remote setup, see the [backend README](../apps/backend/README.md).

```sh
pnpm accept canvas-mcp --real --local --runtime codex
pnpm accept canvas-mcp --real --local --runtime agy
pnpm accept canvas-mcp --real --export --timeout-ms 900000
```

Verify completion, correct reading of random canvas text, image content in at least two screenshot responses, a browser edit and a persisted receipt. For exports, verify the downloaded bytes. To test file generation, saving and canvas updates alone, use `pnpm accept backend --agent`. This also calls a model. For a custom host, set `--url` and `--token-file` and pass `--web` to the canvas script.

## OpenSandbox annotation checks

Use a dedicated test service and data directory. Start the local Studio proxy as described in the [backend guide](../apps/backend/README.md). The container needs the current workspace tools, model access and access to the host MCP server. Pass the proxied Studio URL to `--web`. Both the page and its images use the same-origin `/artis-api` proxy. Keep credentials out of the command.

```sh
pnpm accept annotations --agent opensandbox-codex --web http://127.0.0.1:4031/ --report /tmp/artis-os-page/report.json
pnpm accept annotations --agent opensandbox-codex --web http://127.0.0.1:4031/ --vision --report /tmp/artis-os-image/report.json
```

Each command creates a project and workspaces and calls a real model. The first marks a heading and a button on one page, drops the acknowledgement and reloads. It checks for a single submission, both edits and an identical historical preview. The second places pin 1 on the right and pin 2 on the left of a random two-code image. The model must return the five-digit codes in pin order. Neither code appears in the prompt. Both checks verify the workspace provider, temporary preview cleanup and isolation from another conversation’s inputs.

Use separate report paths. The checks leave the external service and its managed sandboxes running. Clean up the dedicated environment using the reported test project IDs.

## Sandbox recovery

Run `pnpm accept sandbox-recreation --real` in an isolated OpenSandbox test environment. It creates and cleans up a container without calling a model. Check that saved works, inputs, previews and exports recover, the old task ends and unsaved drafts are never reported as recovered. See [sandbox replacement](agent-workspaces.md#idle-shutdown-and-sandbox-replacement).

## Test plugin delivery with a real agent

Choose one command below after starting the web app. The first starts temporary Connect. The second connects to a running local OpenSandbox backend. Each test uses a real model, creates a project and installs and toggles Frame Loop for that service. Use a trusted local web app and a dedicated data directory without an existing copy of the plugin.

```sh
pnpm accept plugin-agent --web http://127.0.0.1:3001/ --agent codex --out /tmp/artis-local-plugin
pnpm accept plugin-agent --web http://127.0.0.1:4031/ --url http://127.0.0.1:4181 --token-file .aa/open-backend/access-token --agent opensandbox-codex --out /tmp/artis-remote-plugin
```

The test confirms installation from chat, sets the project frame rate to 8 and asks for an animation. It checks the saved rate, playback, pause, resume and the fallback download. Use `--replay` with saved files to exercise installation and playback without calling the model. Replay does not test model behavior.
