# Extend Artis and Canvas Interactions

Prefer composing Artis public namespaces. Do not modify Store, Player, `GizmoManager.activeGizmos`, or internal wiring. Prefix extension IDs with the business namespace, such as `vendor.review.set`, to avoid collisions with built-in Commands, States, Gizmos, and Configs.

## Choose an Extension Point

| Requirement | Extension point | History |
| --- | --- | --- |
| Store business metadata on an item | `item.updateExtension` Command | Undoable |
| Add an undoable business action | `artis.command.registerCommand` | Defined by the Command |
| Import local images, video, or Effects | `ArtisOptions.assetImportProvider` + `asset.import` | Undoable |
| Add an HTML Card type | `artis.htmlCard.registry.register` | Defined by Card-edit commands |
| Add a tool State or canvas interaction | `artis.states` + `artis.gizmos` | State can isolate History |
| Add a keyboard shortcut | `artis.keybinding.register` | Depends on the bound Command |
| Manage an unloadable extension bundle | Host lifecycle or `PluginSystem<Artis>` | Defined by the extension |
| Change built-in tool appearance | `ArtisOptions.gizmoConfigs` | No |

Extend `ArtisItemMap` and call `item.registerItemAdapter()` before `run()` to add item types using the existing command and history flow.

### Editor Inheritance Contract

Extend `BaseArtis` and implement `createStore()` and `createInstance()`. A custom `BaseStore` implements `items` and `unbind()`. Use public extension points when working with `Artis` and `SceneArtis` directly.

Reuse the base `run()` flow. Construction hooks run inside `super()`, before subclass fields initialize. Create fresh State objects for each instance and call `super` when overriding `prepareGizmo()` or `onReady()`.

For `recreate()`, return the same variant from `createInstance()` and reinstall instance extensions. Capture edits with `captureRecreationInitializer()` before disposal. Release custom resources in `disposeVariantResources()` and return the cleanup promise.

## Metadata and Commands

`ItemSchema.extension` stores JSON-safe business data that is not a render property. Use the built-in Command when the change must enter History, trigger data synchronization, and be written back to SceneArtis JSON:

```ts
const command = artis.command.execute('item.updateExtension', {
  itemId: 'title',
  extension: { 'vendor.review': { status: 'approved' } },
  mode: 'merge',
})
await command.completion
```

`merge` merges first-level fields; `replace` replaces the whole extension object. Do not store DOM nodes, functions, circular references, Player Items, or large binary objects. `operations.setItemExtension()` and `deleteItemExtensions()` write directly and do not create History entries.

A custom Command should capture its pre-execution snapshot and implement `execute()`, `undo()`, and `redo()`. Wrap execution in a typed business function: a custom factory's parameter annotation does not constrain arbitrary string Command IDs at other call sites. Avoid overriding built-in IDs. Custom Commands are recorded in diagnostic traces by default; set `recordable: false` for internal technical commands. `cancelBatch()` only cancels History aggregation; it does not roll back executed child commands.

## Import Local Assets

Local `File` imports require an `assetImportProvider` during construction:

```ts
const provider: ArtisAssetImportProvider = {
  async uploadAsset ({ kind, file, signal }) {
    const form = new FormData()
    form.append('kind', kind)
    form.append('file', file)
    const response = await fetch('/api/assets', { method: 'POST', body: form, signal })
    if (!response.ok) throw new Error(`upload failed: ${response.status}`)
    return await response.json() as { url: string }
  },
  async prepareEffect ({ file }) {
    return { file, warnings: [] }
  },
}
```

Pass `signal` to network requests so cancellation or instance disposal can abort I/O. Return a non-empty persistent URL; do not persist a temporary URL that is valid only in the current page. Effect preparation can return a replacement file, dimensions, and warnings.

## HTML Cards

Card Types map a persisted `cardType` to runtime HTML and must be registered before creating the corresponding Card Item. Content modes are `inline`, `dom`, and multi-file `document`. Apply updates with `artis.htmlCard.patch()`; call `refresh()` when no patch handler is available. Validate the agreed `source` on iframe messages. Sandbox untrusted HTML and sanitize it before inserting it into the DOM.

Before unregistering a Card Type, make sure no instance of that type remains on the canvas, then call `artis.htmlCard.registry.unregister(type)`.

## States and Gizmos

Append custom `BaseState` instances with `options.states` and select the initial State ID with `defaultState`. State IDs must be unique. `Artis` provides the built-in `imageCut`, `imageExpand`, `imageMask`, and `imageTextEdit` tools.

State manages tool lifecycle; Gizmo handles drawing, hit testing, and input. A simple extension can atomically register a State and Gizmo factory:

```ts
const registration = artis.states.registerBundle({
  gizmos: [['vendor.review-guide', ({ owner }) => new ReviewGuideGizmo(owner)]],
  states: [new BaseState('vendor.review', 'Review', {
    gizmos: ['vendor.review-guide'],
  })],
})

artis.states.activate('vendor.review')
// Leave the bundle's State before disposing the registration.
artis.states.activate('move')
registration.dispose()
```

`registerBundle()` rolls back if any registration step fails. Use `replace()` explicitly for an existing ID; do not reuse lifecycle-bound Gizmo instances. Complex tools can extend `BaseState` and implement `onEnter/onExit/onSuspend/onResume`; use `push()/pop()` for temporary overrides. See the [Artis API](../../api/artis/) for State/Gizmo ordering, tool lifecycle, and SceneArtis differences.

## Plugin Lifecycle

Compose product plugins on the host side. Plugins can declare dependencies and implement `activate/deactivate`; deactivate them before disposing Artis. Extend `BaseArtis` only when implementing a new data-source variant and maintaining the complete Renderer, Item, State, Gizmo, event, recovery, and disposal contracts.

See [Keyboard Shortcuts](../developer-keybindings/), [GizmoConfig](../developer-gizmo-config/), and [Events](../developer-events/) for related integration details.

## Implementation Notes

### Custom Commands

For built-in Command IDs, `registerCommand()` checks the factory's arguments and concrete return type against `CommandRegistry`. For custom IDs, annotate the factory with `(args: Args) => ...` or `CommandFactory<Args, Result>`.

A custom Command should capture its pre-execution snapshot and implement `execute()`, `undo()`, and `redo()`. After registration, wrap execution in a typed business function:

```ts
type SetReviewArgs = { itemId: string; reviewed: boolean }

function setReviewed (artis: Artis, args: SetReviewArgs): Command {
  return artis.command.execute('vendor.review.set', args)
}
```

A custom factory's parameter annotation does not constrain arbitrary string Command IDs at other call sites. Do not override built-in IDs. Custom Commands are recorded in diagnostic traces by default; set `recordable: false` for internal technical commands. `cancelBatch()` only cancels History aggregation and does not roll back executed child commands.

### Asset Import

When uploading a local File, pass `signal` to network requests so cancellation or instance disposal can abort I/O. Return a non-empty persistent URL; do not persist a page-scoped temporary URL as a business asset. Effect preparation can return a replacement file, dimensions, and warnings. Start imports through `asset.import` and await completion:

```ts
const command = artis.command.execute('asset.import', {
  kind: 'image',
  source: { type: 'file', file },
  select: true,
})
await command.completion
```

### State and Gizmo Lifecycle

State transitions build the complete target Gizmo graph before committing old-State exit and new-State enter hooks. On failure, the old State and Gizmos remain usable. Set `isolated = true` to give confirmation/cancel tools their own History session.

Use `GizmoTool` when Gizmos must share instances, construction dependencies, or a dynamic tool graph. Prefer registration graphs for ordinary extensions because they are easier to compose, inspect, and unload atomically. If a Gizmo has captured a pointer, runtime destruction of the old set is delayed until the input sequence completes.

## Expose Extension Commands to an Agent

Artis registration and agent authorization are separate. Register an executable, undoable command, then provide policy through `createArtisCanvasBridge`'s `agentCommandMetadata`. A factory alone grants no agent permission, and production SDK code does not read Skill files.

| Metadata field | Host definition |
| --- | --- |
| `agentCallable` | Whether the agent may call it |
| `risk` / `requiresConfirmation` | Risk and confirmation policy that the model cannot weaken |
| `changesDocument` | Whether execution modifies the document |
| `argsSchema` | Validation of external arguments |
| `resolveTargetIds` | Every read/write target, including nested and parent/child references |

Discovery and execution intersect metadata with registered commands and apply target, lock, read-only, and resource checks. Use business prefixes for names, but do not infer permissions or writes from those prefixes. See [Canvas Bridge](../canvas-agent/) and the [host example](../developer-agent-integration/).
