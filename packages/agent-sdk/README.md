# @galacean/artis-agent-sdk

[简体中文](./README-zh_CN.md) | English

Let an agent read an Artis canvas and propose edits for review. For example, when a user asks for a larger title, show which item and properties will change before applying the edit. Your application calls the model and saves the result.

## Install and Import

```sh
pnpm add @galacean/artis-agent-sdk@beta @galacean/artis@alpha @galacean/effects-math@1.2.1
```

Import the bridge and parsers from `@galacean/artis-agent-sdk` in browser code. On a server that only exchanges or validates messages, use `@galacean/artis-agent-sdk/protocol`. The bridge also has a dedicated entry at `@galacean/artis-agent-sdk/bridge`.

## Review a canvas edit

[Initialize the canvas](../artis/README.md#minimal-artis-example) and wait for `run()` to finish. Pass the canvas, your agent callback and your confirmation UI to `connectAgent`. This example asks for confirmation on every edit. Replace the example domain with your trusted asset domain.

```ts
import type { Artis } from '@galacean/artis'
import { createArtisCanvasBridge, parseCanvasCommandProposal } from '@galacean/artis-agent-sdk'
import type { CanvasSnapshot } from '@galacean/artis-agent-sdk'

export function connectAgent(
  canvas: Artis,
  propose: (snapshot: CanvasSnapshot) => Promise<unknown>,
  confirmChanges: (changes: string[]) => Promise<boolean>,
) {
  const bridge = createArtisCanvasBridge(canvas, {
    allowedResourceDomains: ['assets.example.com'],
  })

  return {
    async requestEdit() {
      const snapshot = await bridge.getSnapshot()
      const proposal = parseCanvasCommandProposal(await propose(snapshot))
      const validation = await bridge.validate(proposal)
      if (validation.status !== 'valid') return validation.status

      const changes = validation.commands.map(command => command.diff)
      if (!await confirmChanges(changes)) return 'cancelled'

      return (await bridge.execute(proposal)).status
    },
    dispose: () => bridge.dispose(),
  }
}
```

Call the returned `requestEdit()` for each user request. The `propose` callback returns a [proposal object](src/protocol/canvas.ts) with a proposal ID, run ID, base canvas revision and commands. Catch parsing errors and offer to retry.

| Result | Application response |
| --- | --- |
| `applied` | Save the updated canvas using your application's persistence layer |
| `stale` | Read the latest snapshot and request a new proposal based on the user's edits |
| `cancelled` | The user declined the edit in this example |
| `rejected`, `unsupported` or `failed` | Check the command, targets and permissions. Keep the full validation or execution result for details |

## Bridge Lifecycle

Reuse a single bridge for each canvas. Listen for changes with `subscribe`. The bridge combines rapid `document.changed` events. A `selection.changed` event leaves the document revision unchanged. Deduplicate retries by `proposalId`. Call the returned `dispose()` before replacing or destroying the canvas.

## Command Boundaries

An agent can use commands registered on the canvas and authorized through `CommandAgentMetadata`. Inspect the built-in policy with `getBuiltInAgentCommandMetadata`. Supply custom rules through the `agentCommandMetadata` option.

- Set `agentCallable`, `risk` and `requiresConfirmation` to control access and review. Validate arguments against `argsSchema`.
- Use `changesDocument` to declare document changes. Include all read and write targets in `resolveTargetIds`, including nested and parent or child references, so the bridge can check locks and read-only state.
- To undo several edits together, use an atomic plan with 2–4 supported synchronous commands. Other proposals follow the snapshot's `capabilities.maxCommands` limit.

## Security Checks

Limit text, item counts and attribute sizes before sending snapshots to a model. Remove credentials. Allow only trusted HTTPS resources and check redirects. Show users the changes and request confirmation before deleting items or replacing card content.
