# Canvas Bridge Integration

Canvas Bridge is the public `@galacean/artis-agent-sdk` connection layer for snapshots, subscriptions, proposal validation, and execution. See [Connect Your Own Agent](../developer-agent-integration/) for a host example, or [proposal review](../agent-proposals/) for product behavior.

## Entry Points and Lifecycle

| Entry point | Purpose |
| --- | --- |
| `@galacean/artis-agent-sdk` | Browser entry for Bridge and protocol |
| `@galacean/artis-agent-sdk/bridge` | Bridge API and policy types |
| `@galacean/artis-agent-sdk/protocol` | JSON-safe DTOs and parsers without loading the Artis runtime |

Run Artis before creating a Bridge. On replacement or unmount, cancel host requests, unsubscribe, call `bridge.dispose()`, then dispose Artis. Do not let late proposals from an old session affect a new canvas.

| Method | Purpose |
| --- | --- |
| `getSnapshot()` | Read current context again before sending a task |
| `subscribe(listener)` | Track document, selection, viewport, and availability; returns an unsubscribe function |
| `validate(proposal)` | Check current state and policy, returning status and confirmation requirements |
| `execute(proposal)` | Revalidate and execute; does not display host confirmation UI |
| `locate(target)` | Locate relevant canvas targets |
| `dispose()` | Release Bridge listeners and lifecycle resources |

## Parse External Input First

Use `parseCanvasCommandProposal()` at model/network boundaries. Report parsing failures rather than executing unchecked payloads. Backend consumers can also use `parseCanvasSnapshot()` and `parseCanvasCommandResult()`.

Validation returns `valid/rejected/stale/unsupported`. Only `valid` enters the execution decision; obtain user confirmation when `requiresConfirmation` is true. Validation does not establish consent. See the [host loop](../developer-agent-integration/) for parsing, rejection receipts, and execution.

## Context and Capability Discovery

A snapshot includes elements, selection, viewport, revision, and capabilities, and may be truncated. `document.changed` deltas are coalesced and debounced; revision advances before the debounce window to protect recent edits. Selection changes do not advance document revision.

`capabilities.commands` intersects registered Artis commands with agent policy. `atomicCommands`, `maxCommands`, read-only state, and resource policy further constrain execution. Do not expose every SDK command unconditionally to the model.

## Policy Belongs to the SDK and Host

`CommandAgentMetadata` defines `agentCallable`, `risk`, `changesDocument`, `requiresConfirmation`, `argsSchema`, and `resolveTargetIds`. The Artis registry registers, executes, and undoes commands; it does not store agent authorization policy.

Provide custom metadata through `agentCommandMetadata`; inspect built-ins with `getBuiltInAgentCommandMetadata()`. Resolve every read/write target, including nested references, so existence, locks, and read-only checks apply. Model-supplied risk cannot weaken host policy. See [Artis extensions](../developer-extensions/).

Use an explicit HTTPS domain allowlist, and exclude tokens, cookies, and secrets from arguments. `allowedResourceDomains` constrains resources; it does not replace server authorization or asset lifecycle management.

## Receipts, Concurrency, and Recovery

A mismatched `baseCanvasRevision` returns `stale`; read fresh context and request a new proposal. `execute()` revalidates, so edits during confirmation may still prevent it. Never force an old proposal by changing its revision.

Receipts include command outcomes, affected elements, and a snapshot. Failure can leave persistent changes or incomplete rollback; inspect `persistent`, `documentDiff`, and `recovery` rather than assuming `failed` means nothing happened.

Receipt caching is bounded and instance-local. Do not reuse a `proposalId` for different content. The host owns durable deduplication, persistence, and result reporting. If reporting fails, retry the receipt before repeating an applied change.

Atomic plans support only 2–4 eligible synchronous commands as one undoable history transaction. External media effects are outside it. Multiuser hosts need shared versions and conditional commits; see [architecture boundaries](../developer-ai-native-architecture/).

Read the [Agent SDK API](../../api/agent-sdk/), [agent tutorial](../developer-agent-integration/), and [Studio implementation](../developer-studio-integration/).
