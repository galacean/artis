# Architecture for AI-Native Creative Infrastructure

Artis + Agent connects natural-language creation and direct editing to the same work. An agent reads canvas context, proposes controlled operations or starts generation workflows, and the creator reviews and edits the result. Updated state becomes context for the next iteration. These mechanisms provide infrastructure for AI-native creative products across requirements, generation, editing, and delivery.

The layers are composable. Public Artis and Agent SDK packages can be integrated independently; Studio in `apps` demonstrates a complete product built from them.

## Layers and Responsibilities

![Responsibilities and connections of the host, agent service, Canvas Bridge, and Artis](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/0XHiQbuNSAoAAAAAQEAAAAgADuimAQFr/original)

> Responsibilities and connections of the host, agent service, Canvas Bridge, and Artis

The host connects the creator, agent service, and Canvas Bridge and owns project state. The Bridge exposes bounded canvas capabilities; agent workflows call model and media providers as needed.

| Layer | Capabilities | Boundary |
| --- | --- | --- |
| Galacean Effects | Real-time rendering, scenes, and resource runtime | Does not own business authorization or project management |
| `@galacean/artis` | Elements, interactions, commands, selection, history, and screenshots | Independent of agents; does not store model credentials or agent policy |
| `@galacean/artis-agent-sdk` | JSON-safe Canvas protocol, snapshots, subscriptions, validation, and execution | Excludes Studio REST/SSE, databases, and media APIs |
| Host product and agent service | Model communication, confirmation, presentation, tasks, and persistence | Can use an existing backend; must connect user decisions and receipts |
| Agent Studio | Web, local daemon, consultation, UI/media, projects, and multiple windows | Repository application reference; its internal protocol is not the public SDK |

## Make the Work Context for Further Creation

A generation request usually returns an output. Artis retains elements, hierarchy, text, resources, and selection so later requests can target the work: “Change only the selected headline and preserve the background.”

The Bridge exposes versioned snapshots, callable commands, read-only state, and limits. Subscriptions notify the host of context changes; read a fresh snapshot before sending a task. The model receives bounded host-provided data rather than arbitrary access to the browser or project.

Editing granularity depends on the output. Text and business elements can be modified individually; HTML prototypes have their own revision and editing paths. Adding a bitmap does not turn its contents into structured elements.

## Turn Model Intent into Inspectable Execution

![Canvas snapshot, proposal, validation, host decision, execution, and receipt](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> Canvas snapshot, proposal, validation, host decision, execution, and receipt

The typical loop is:

1. The host reads a current snapshot and sends the goal to its agent.
2. The agent returns a structured `CanvasCommandProposal`.
3. The host parses it; the Bridge validates commands, arguments, targets, resources, and revision.
4. The host obtains required confirmation or applies its policy for automatic execution.
5. Execution returns a `CanvasCommandResult`, which the host records and sends back to the agent.
6. Updated state informs the next turn; failures, stale requests, and incomplete recovery remain explicit.

`valid` means validation passed. It does not mean authorization, execution, or project persistence has completed. The Bridge does not display a confirmation dialog; the host must obtain required decisions before calling `execute()`.

Agent permissions intersect SDK/host metadata with registered Artis commands. Registering a factory alone does not expose it to an agent, and model-supplied `risk` or confirmation fields cannot weaken host policy. See [Canvas Bridge](../canvas-agent/).

## Separate Requirements from Generation

Studio records requirements and their provenance in CreativeBrief, using interaction cards for collection and confirmation. Current structured scenarios cover UI design and images. Generic fields or media types do not imply equivalent consultation adapters for every medium.

After asking a question, the run becomes `suspended` until the user's persisted answer arrives. Answers bind to the current brief/interaction versions; briefs retain hashes and fact provenance. The service derives execution readiness and supplies the corresponding creative context. A model claim of confirmation does not replace user answers or explicit direct actions. UI shortcuts and canvas expansion use explicit direct-action paths. Current interaction requests are collect cards; submitted answers may lead to further collection or execution rather than a fixed collect→confirm card sequence.

Conditional updates and a continuation outbox connect accepted answers to subsequent runs. These mechanisms protect application state; they do not guarantee external provider idempotency, refunds, or cancellation. See [Studio Integration](../developer-studio-integration/).

## What Each Version Protects

| Identifier | Scope | Host action |
| --- | --- | --- |
| `canvasRevision` / `baseCanvasRevision` | Bridge snapshot and proposal | Generate a new proposal from fresh context when stale |
| Studio `canvasVersion` / content hash | Shared project canvas commit | Check shared state and handle conditional-write conflicts |
| Interaction/brief version and hash | Questions, requirements, and authorization | Reject old confirmations for new plans and deduplicate responses |
| Artifact revision | Generated UI history | Distinguish previewed and mounted versions |

Proposal receipt caching is bounded and local to a Bridge instance. The host owns durable execution records and deduplication across pages, processes, and restarts; the SDK does not guarantee permanent exactly-once execution.

## Combine Direct Editing and Collaboration

Studio synchronizes project edits with Yjs while retaining local viewports, selections, and window-specific undo. Agent proposals still require revision and content checks: mergeable editing does not remove the proposal's baseline.

Supported synchronous commands can form a 2–4-step undoable atomic plan. This is not a global transaction across models, media providers, and databases. After failure, inspect the receipt's snapshot, persistent changes, and recovery state rather than assuming no effects occurred.

Studio currently demonstrates multiple windows connected to the same local service. An Internet-facing multiuser product still needs identity, authorization, tenant isolation, asset storage, and deployment design.

## Compose and Extend

| Product goal | Integration | Extension points |
| --- | --- | --- |
| Add an editable canvas | Artis and host tool UI | Element editor, scenes, resources, and export |
| Connect an existing agent | Public protocol, Bridge, transport, and confirmation UI | Command metadata, bounded context, and host workflows |
| Build a creative workspace | Reference Web/daemon, projects, and domain services | Runtime, provider, consultation, artifacts, and persistence |

These mechanisms connect generation, editing, decisions, and state through components that can be adopted independently. Models, interfaces, and workflows can evolve while execution retains explicit targets, policy, and receipts. Start with the [developer overview](../developer-overview/) and [agent integration tutorial](../developer-agent-integration/).
