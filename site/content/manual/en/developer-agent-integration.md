# Connect Your Own Agent

Products with an existing chat and model service can adopt just Artis and the public Agent SDK. This tutorial does not require the Studio daemon, SQLite, or `packages/app-protocol`. First [mount the canvas](../developer-artis/), then review the [Bridge contract](../canvas-agent/).

## Assign Client and Server Responsibilities

The browser owns Artis, snapshots, validation, confirmation, and execution. Your service owns model credentials, prompts, tool calls, and conversation records. Exchange context, proposals, and receipts as JSON.

![Canvas snapshot, proposal, validation, host decision, execution, and receipt](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> Canvas snapshot, proposal, validation, host decision, execution, and receipt

Your backend needs operations to obtain a proposal from a message and snapshot, and to accept an execution receipt and continue the model task. These are host-defined operations, not SDK HTTP endpoints.

## Create a Bridge and Track Context

Create a Bridge after Artis has successfully completed `run()`:

```ts
import { createArtisCanvasBridge } from '@galacean/artis-agent-sdk'

const bridge = createArtisCanvasBridge(artis, {
  allowedResourceDomains: ['assets.example.com'],
})

const snapshot = await bridge.getSnapshot()
const unsubscribe = bridge.subscribe(delta => {
  // Notify the host context store; send a fresh snapshot before each task.
})

// On unmount: unsubscribe(), bridge.dispose(), then artis.dispose().
```

Replace `assets.example.com` with your HTTPS asset domains and handle access, redirects, and lifecycle. Keep model keys out of the frontend, snapshots, and tool arguments.

Snapshots include elements, selection, viewport, revision, and command capabilities. Limit context while preserving IDs and protocol fields. A truncated snapshot is not a complete document. Selection changes do not increment the document revision, and subscriptions do not replace a fresh read before sending.

## Parse, Review, and Execute

`HostAgentTransport` below is implemented by your application. The example handles one proposal; `confirm()` supplies your review UI. A model may return an ordinary answer first, so distinguish answers from proposals in the surrounding application.

```ts
import type { createArtisCanvasBridge, CanvasCommandValidation } from '@galacean/artis-agent-sdk'
import { parseCanvasCommandProposal } from '@galacean/artis-agent-sdk/protocol'
import type { CanvasCommandProposal, CanvasCommandResult, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol'

type HostAgentTransport = {
  requestProposal(input: { message: string; snapshot: CanvasSnapshot }): Promise<unknown>
  confirm(proposal: CanvasCommandProposal, validation: CanvasCommandValidation): Promise<boolean>
  recordResult(result: CanvasCommandResult): Promise<void>
}

export async function runCanvasTask (
  bridge: ReturnType<typeof createArtisCanvasBridge>,
  host: HostAgentTransport,
  message: string,
): Promise<CanvasCommandResult> {
  const snapshot = await bridge.getSnapshot()
  const raw = await host.requestProposal({ message, snapshot })
  const proposal = parseCanvasCommandProposal(raw)
  const validation = await bridge.validate(proposal)

  async function reportWithoutExecution (
    status: 'rejected' | 'stale' | 'unsupported',
    errorCode: string,
  ): Promise<CanvasCommandResult> {
    const current = await bridge.getSnapshot()
    const result: CanvasCommandResult = {
      proposalId: proposal.proposalId,
      status,
      previousCanvasRevision: current.canvasRevision,
      canvasRevision: current.canvasRevision,
      commands: proposal.commands.map(command => ({
        commandInstanceId: command.commandInstanceId, status, errorCode,
      })),
      affectedElementIds: [],
      snapshot: current,
      errorCode,
    }
    await host.recordResult(result)
    return result
  }

  if (validation.status !== 'valid') {
    return reportWithoutExecution(validation.status, 'HOST_VALIDATION_FAILED')
  }
  if (validation.requiresConfirmation && !await host.confirm(proposal, validation)) {
    return reportWithoutExecution('rejected', 'USER_REJECTED')
  }

  // execute() checks the current canvas again; confirmation is owned by the host.
  const result = await bridge.execute(proposal)
  await host.recordResult(result)
  return result
}
```

The example automatically executes operations that require no confirmation. You may require confirmation for all operations, but must never skip `validation.requiresConfirmation`. Show targets, scope, and validated changes rather than only the model's summary.

A production host must also bind incoming responses to the current user, project, run, and pending proposal. Parsing does not establish business identity. Re-review if policy or targets change during confirmation: execution-time validation does not obtain additional user authorization.

## Proposal Shape and Model Tools

Use the public `CanvasCommandProposal` type and parser as the tool contract. This single-command example targets a headline in the current snapshot:

```ts
const proposal: CanvasCommandProposal = {
  proposalId: crypto.randomUUID(),
  runId: 'host-run-1',
  baseCanvasRevision: snapshot.canvasRevision,
  intent: 'Move the existing headline',
  risk: 'low',
  requiresConfirmation: false,
  commands: [{
    commandInstanceId: crypto.randomUUID(),
    commandId: 'transform.move',
    args: { itemIds: ['title'], deltaPosition: [24, 0] },
  }],
}
```

`title` must exist. Discover allowed commands from snapshot capabilities; do not let the model invent them. SDK/host policy validates risk, targets, arguments, and confirmation. Keep answers, tool calls, and receipts separate: a claim that the canvas changed is not an execution receipt.

## Handle Failure, Concurrency, and Retries

| Outcome | Host action |
| --- | --- |
| `stale` | Read a new snapshot and request an updated proposal; never force an old proposal by changing its revision |
| `unsupported` / `rejected` | Explain the result and adjust commands or targets; report user rejection so the model does not remain waiting |
| `failed` | Inspect snapshot, `persistent`, and `recovery` for changes or incomplete rollback |
| `applied` with failed reporting | Retain the receipt and retry reporting, rather than regenerating the operation |

Deduplicate by `proposalId`; never reuse an ID for different payloads. Bridge caching is bounded and local to the instance. Persist proposal/receipt records, serialize local writes, and use a task record or outbox where necessary. Cancellation, disconnection, project switching, and unmounting also require canceling requests or discarding late responses.

Multiple commands form an atomic plan only where capabilities allow; arbitrary asynchronous effects are not transactional. Multiuser hosts also need shared revisions and conditional commits beyond a browser-local `canvasRevision`.

## Extend Further

Custom commands need both Artis registration and SDK/host metadata; see [Extend Artis](../developer-extensions/). For consultation cards, UI revisions, media, and project services, read [Studio Integration](../developer-studio-integration/). These modules are optional for a basic agent connection.
