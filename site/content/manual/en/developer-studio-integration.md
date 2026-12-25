# Build a Creative Product with Studio

Agent Studio in `apps` combines canvas, chat, projects, UI design, and media services. Run it for the complete experience, or adopt and replace modules in an existing product. For a canvas or agent-only integration, start with the [integration paths](../developer-overview/).

## Run the Reference Application

Install repository dependencies as described in the [development guide](https://github.com/galacean/artis/blob/HEAD/docs/developing.md), then run from the root:

```sh
pnpm dev:agent
```

The default Web URL is `http://localhost:3001/`; the daemon uses `http://127.0.0.1:4000`. Configure a runtime and model, then any required media provider. A separately started frontend can point to the service through `VITE_ARTIS_SERVER_URL`.

The default local data directory is `.aa/`. Independent development instances can use a new `ARTIS_AGENT_DATA_DIR` and nonconflicting daemon/Web ports. Do not erase existing data to resolve schema or example problems. Keep keys, generated assets, and conversations out of Git.

## Module Map

Paths below are relative to the repository root. They are implementation guides, not stable public package entry points.

| Module | Implementation | Responsibility to preserve |
| --- | --- | --- |
| Product and projects | `apps/web/src/app/`, `features/projects/` | Project/conversation ownership, routing, loading, and errors |
| Chat and interactions | `apps/web/src/features/chat/` | Streaming messages, question cards, proposals, tasks, and receipts |
| Canvas integration | `features/canvas/use-artis-canvas-bridge.ts`, `use-canvas-proposals.ts` | Lifecycle, context, policy, confirmation, and execution outcomes |
| Application contracts | `packages/app-protocol/src/` | Client/server agreement for REST, SSE, interactions, media, and persistence |
| Runs and models | `packages/app-server/src/runs/`, `runtimes/`, `providers/` | Scheduling, runtimes, cancellation, ordered events, and model calls |
| Creative consultation | `packages/app-server/src/creative/` | Requirements, provenance, collection, confirmation, authorization, and continuation |
| UI and design systems | `packages/plugins/src/ui-design/`, `apps/design-systems/` | Workflow, artifact revisions, assets, and system references |
| Media generation | `packages/app-server/src/media/` | Provider capabilities, tasks, results, cancellation, and errors |
| Collaboration and storage | `apps/web/src/features/collaboration/`, `packages/app-server/src/storage/` | Yjs binding, shared versions, conditional commits, and project data |

`@galacean/artis-agent-sdk` provides the agent canvas protocol and Bridge. App and server share `@galacean/artis-app-protocol`; `@galacean/artis-app-client` provides the browser client, and `@galacean/artis-app-server` provides a service core with injectable executors, workspaces, and access policies. Public packages do not require an internal sandbox SDK. The local daemon and a separate backend use the same interface. See the [App Service guide](https://github.com/galacean/artis/blob/HEAD/docs/app-services.md) for package boundaries and startup instructions.

## Follow a Creative Request

1. Web waits for canvas synchronization, captures a snapshot and shared version, and submits the task.
2. The daemon creates a Run. Runtime output becomes ordered events, displayed through SSE.
3. When requirements are missing, the creative service persists the brief and question, suspending the run.
4. The answer is conditionally accepted against the current version. The service updates the brief and execution readiness, while a continuation outbox connects the subsequent Run.
5. Web validates and executes canvas proposals through the Bridge, reports receipts, and conditionally commits shared canvas state.
6. UI/media workflows return outputs for preview, reuse, or insertion. Generation, mounting, saving, and export remain distinct.

At every asynchronous boundary, distinguish execution from failed result synchronization. Retry event replay or receipt reporting rather than assuming generation or a canvas modification must run again.

## Replace the Model Runtime

The public `AgentRuntimeAdapter` interface is imported from `@galacean/artis-app-server/runtime` and defined in `packages/app-server/src/runtimes/types.ts`:

| Interface | Purpose |
| --- | --- |
| `descriptor` / `detect()` | Identity, capabilities, availability, and model choices |
| `start(input, sink, context)` | Launch using the message, context, and bounded run information |
| `sink.emit/fail/end` | Persist events, errors, and terminal states; use suspended while waiting for interaction |
| Handle context/result methods | Receive canvas context and command, render, or export receipts |
| `cancel(handle, reason)` | Stop requests or processes, distinguishing cancellation, failure, and suspension |

Use the OpenAI-compatible and Codex CLI implementations as references. A new adapter needs capabilities, budgets, timeouts, cancellation, tools, and result feedback, beyond a text completion request. Model input modalities also determine whether attachments are actually delivered as visual input.

## Extend Creative Scenarios and Skills

The shared creative service handles the image scenario. `CreativeScenarioId` is an extensible string; current built-in scenarios include `image` and `ui-design`. Registered plugins validate their own facts, map answers and decide when to continue. The host checks permissions and versions and manages suspension and resumption. See `packages/plugins/src/ui-design/protocol.ts` for the design contract.

Core Skills live under `skills/`. Official business Skills ship with `packages/plugins`. Each run receives the active tools and instructions. User-installed Skills contain text only. The browser displays the contributed modes and readers. See [Plugins](../studio-plugins/).

For custom canvas capabilities, use [Artis extensions](../developer-extensions/) and [Canvas Bridge](../canvas-agent/) without adding a creative scenario or adopting the entire application protocol.

## Integrate Media and UI Artifacts

Media providers declare output types and model capabilities and handle requests, stored results, and accessible URLs. Image support alone does not imply reference, mask, or expansion support. Reject unsupported requests at the boundary. Provider acceptance and billing cannot always be rolled back by cancellation; avoid ambiguous automatic resubmission.

UI workflows manage prototypes, visuals, design systems, and artifact history. Preserve previews, explicit insertion, version selection, mounting state, and export. Bind selected systems to a revision/hash: looking up the latest system by name can change a confirmed task.

Replace the asset service with your storage as needed, adapting upload, access control, CORS, allowed domains, and export resources. A daemon filesystem path is not a frontend download URL.

## Persistence, Collaboration, and Recovery

Canvas Yjs state currently lives in SQLite with version metadata and conditional-commit receipts handled in corresponding transactions. Messages, run events, and generated assets have their own storage. Migrating element JSON alone does not preserve projects, interactions, or task semantics.

With another database or collaboration service, define shared revisions, duplicate handling, operation origin, recovery queries, and durable receipts. Keep selections and viewports independent, and prevent stale proposals from replacing newer edits.

SSE resumes from event sequence numbers; pending questions reload from persisted state. Continuing a UI draft, regenerating media, and resubmitting an execution receipt are separate recovery actions and need distinct presentation.

## Deployment and Integration Checks

The daemon targets a local loopback workspace, with Host/Origin, project-path, and short-lived tool-token checks. Internet deployment additionally requires identity, project authorization, tenant isolation, shared assets, secret management, task services, and network policy. Changing the listening address does not make it a production multi-tenant service.

Verify that ordinary chat does not modify the canvas; required confirmation precedes execution; reporting failures do not repeat applied actions; stale proposals preserve newer edits; refresh reloads persisted state; and generation, mounting, and export have distinct success states.

See the [product tutorial](../studio-quickstart/), [architecture](../developer-ai-native-architecture/), and [developer troubleshooting](../developer-troubleshooting/).
