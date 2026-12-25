# Document cards, HTML previews and viewer plugins

[简体中文](document-viewers-zh_CN.md) | English

Uploaded and agent-generated PDFs use the same reader. The [document descriptor](../packages/app-protocol/src/document.ts) identifies the entry, revision and files. [App Client](../packages/app-client/README.md#preview-documents-in-a-browser) fetches resources, selects a reader and mounts the view. Switching readers preserves the original file and shared layout.

## Canvas components and plugin contributions

A slide deck has one position and one size on the canvas. Its folder contains a page list and several SVGs.

```tsx
export default <Document id="deck" type="slides.deck" src="output/deck/deck.json" root="output/deck" />;
```

The host provides `Document`, `Image`, `Video`, `Audio` and `Text`. Ordinary HTML can omit `type`. For a deck, JSON describes the format and `slides.deck` tells the reader to page through the SVGs. Enabling Slides adds this type to workspace declarations. The workspace checks the declared pages. Disabling the plugin preserves the card, type, layout and downloads. Re-enabling it restores the reader in place.

A [trusted web plugin](../packages/plugins/src/web.ts) can contribute these capabilities independently.

| User intent | Contribution | Example |
| --- | --- | --- |
| View a file | Renderer | Double-click a deck and page through its SVGs. |
| Change the file | Editor | The HTML renderer declares `capabilities.edit` and implements `editor(context)`. Select **Edit work files** to edit source or select a static element. Markdown and plain text use the generic editor. |
| Act on a selection | Canvas Actions | Export a selected deck as PPTX or ZIP from the toolbar or context menu. UI Design offers presentation for published pages and Markdown or ZIP for design systems. |

[Canvas actions](../packages/plugins/src/canvas-actions.ts) match the selected item. A plugin can supply only `canvasActions(item)`, returning actions for a native image and an empty array otherwise. The host handles placement, duplicate IDs, cancellation and downloads. Viewer packages installed from Settings run in a read-only sandbox and cannot add host controls.

## Saving changes

If a user edits an HTML title and a stylesheet together, the server checks the revision, package digest, project restore epoch and individual hashes. It validates all changes in a temporary workspace, then publishes one revision. If an agent changes the CSS first, the server rejects the entire edit and the user can copy the draft before reloading. Save before switching modes.

Element editing targets uniquely identifiable static nodes in the HTML entry. It supports simple text, color and font size. Edit the source for dynamic content. Only HTML, CSS, Markdown and plain text under `output/` are editable, up to 2 MiB per changed file and 16 MiB of editable sources in total. References and declarations stay read-only.

When a web work declares `sourceRoot`, the toolbar hides direct file editing and the server rejects edits to generated files. Ask the agent to edit the source and rebuild. Plain HTML, Markdown and text keep their usual editors. See [saving a web project](agent-workspaces.md#saving-a-web-project-with-its-source).

## Viewer selection

Use `describeDocument(item)` with an existing canvas item. Use `client.getDocument(projectId, itemId)` to check the saved revision. Match by MIME type first. Use the extension only when the type is missing or `application/octet-stream`.

1. Check the card override first, including attachment-only. Then match the declared view type. Format defaults apply to ordinary files. Choosing plain text for JSON preserves paging on a `slides.deck` card.
2. Automatic selection uses built-in and [official readers](../packages/document-renderers/README.md) in priority order. Users choose custom readers for ordinary files. A declared plugin view type selects the corresponding reader automatically.
3. If startup fails, try another compatible reader and fall back to downloading the original. Disabling keeps preferences. Uninstalling clears affected choices. Switching or closing releases the iframe, event channels and rendering resources.

## HTTP previews

Lin edits only the signup page’s CSS. An open tab should keep its old styles while a newly opened card loads the new ones. The service pins the **whole page** using the entry, dependency paths, hashes, sizes and MIME types. A CSS change alone creates a new snapshot.

```tsx
export default <Document id="page" src="output/site/index.html" root="output/site"/>;
```

`root` sets the collection boundary. Build TSX, npm dependencies and preprocessed styles into the output directory first. Preserve relative paths. CSS `url()` resolves against the stylesheet, JS imports against the module and a page script’s `fetch('./data.json')` against the page by default.

The [card](../apps/web/src/features/code-workspace/document-card.ts) obtains an entry through `previewURL`. The [client](../packages/app-client/README.md) sends the entry, manifest and `baseURL` to `POST /v1/projects/:projectId/items/:itemId/document-preview`. The host verifies identity, project ownership and saved revision. On `DOCUMENT_STALE`, sync the canvas before reopening.

The [preview service](../packages/app-server/src/workspaces/document-preview.ts) issues a read-only grant and returns a URL such as `/v1/document-previews/<grant>/<snapshot>/files/output/site/index.html`. The [file route](../packages/app-server/src/http/document-preview-routes.ts) reads manifest entries from `objects/`. The workspace and sandbox can go offline while App Service continues serving the preview.

### Grants and iframe isolation

- Grants default to eight hours. Reopen after a service restart to get a new grant. File routes support `GET`, `HEAD`, preflight `OPTIONS`, Range and ETag. Cache revalidation also checks the grant, snapshot, path and project.
- `baseURL` preserves Connect or proxy prefixes for URL generation and security policy only. The iframe needs no project token or cookies. Its sandbox omits `allow-same-origin` and CSP restricts script, media and data requests to the snapshot directory.
- For missing assets, check the manifest, bare npm imports and external requests. Unsaved static previews disable document scripts. Standalone hosts can use an in-memory package.

## Build an installable plugin

Ask the agent to create an installable plugin that extracts tasks and shows a checklist. The `create-artis-plugin` Skill publishes one `.artis-plugin.json` document with a host-rendered package card. Opening a card never executes package scripts. The [combined example](../skills/create-artis-plugin/references/combined.json) writes a JSON array of strings and displays it with a dedicated reader.

```tsx
export default <Document id="tasks" type="user-checklist.list" src="output/tasks.json" />;
```

The type combines the installed plugin ID and reader ID. Other JSON files keep their normal reader. See the [Skill-only](../skills/create-artis-plugin/references/skill-only.json) and [reader-only](../skills/create-artis-plugin/references/renderer-only.json) examples for independent contributions.

### Add a composer mode to a workflow

Install the [meeting actions example](../skills/create-artis-plugin/references/skill-only.json). Select Meeting actions, choose List, set Max items to 2 and paste four tasks. The Agent should return the first two. After a successful send the next request uses the current defaults.

A package may declare one `contributes.composerMode`. Supply a `label` and a local `skill` ID from this package. Optional fields are `icon`, `placeholder` and up to eight `controls` with distinct keys. The host assigns the mode ID `user-<package ID>` and prefixes the skill ID with it.

- Reference a project or service field with `{"configKey":"format"}`. It must be agent-readable. Personal fields and free text cannot be bound.
- Temporary controls declare `key`, `title`, `type` and `default`. Use `number` with optional bounds and step, `boolean` or `select` with distinct option values. An icon menu requires one icon per option in order.
- Translate labels with `labelKey`, `placeholderKey`, `titleKey` and package `locales`. Keep keys and option values stable. Switching languages or modes preserves unsent choices. Changing projects or conversations or disabling the plugin clears the corresponding draft.
- Sending waits for linked settings. The service checks the exact field set and values, then passes the selected skill and `pluginPreferences["user-<package ID>"]` to the Agent. Installed packages cannot register host React code or server tools.

With the local Web app running, use `pnpm accept plugin-agent --composer --agent codex --web http://127.0.0.1:4381/`. The check calls a real model in a separate Connect environment. It creates, downloads and installs a new plugin and checks whether its control limits the output.

### Plugin configuration

Use Settings → Plugins and the gear on an enabled plugin. On Home, set shared defaults. In a project, change individual fields or use the reset arrow to inherit the current service value again. The top-level `config` describes boolean, number, string and select fields. See the [combined example](../skills/create-artis-plugin/references/combined.json) and [field schema](../packages/app-protocol/src/plugin-config.ts). The host supplies resolved values to renderers, editors and canvas actions. Sandboxed readers receive `window.renderViewer(root, file, config, { locale, messages })`.

- `user` belongs to one browser and service. Playback speed can differ between viewers.
- `project` fields resolve the current request, project override, service default and package default in that order. Only explicit project overrides are saved. A service-wide design system must be built in. Project-specific systems stay local to their project. Frame Loop uses the default frame rate for new works and keeps the actual rate in each saved work. Project restore includes these settings. Deleting a project removes its overrides.
- `service` applies to everyone using the service. Service and personal settings survive project restore.

The `app_plugin_settings` table stores overrides. Project and service writes check revisions in one transaction. Reopen after a concurrent edit. Reset clears overrides for the displayed scopes. Disabling or uninstalling preserves preferences. Exact package content determines custom plugin identity, so replacing a package with a different one isolates the previous settings.

Only project or service fields marked `agent: true` appear in the read-only task snapshot at `.artis/context/plugins/<plugin-id>.json`. Changes apply on the next task. Keep secrets out of settings. UI Design uses this store for output, device and design system defaults. Its business tables still hold workflows and drafts.

### Temporary choices and concurrent edits

A temporary UI Design choice applies to the pending request. A successful send, switching conversations or reloading returns the controls to the project defaults. Failed sends keep the selection. Updated project defaults reach untouched controls without discarding unsent text. Resumed workflows retain their own parameters.

Each browser preference has a separate key per service, plugin identity and field. The form writes only changed personal fields. If two windows explicitly change the same personal field, the last save wins. Project and service changes still use revision checks.

### Localizing plugins

Official plugins keep their messages in their own `locales.ts`. A downloadable package can provide optional top-level `locales` dictionaries keyed by language tag. Use `nameKey` for plugin and reader names, `titleKey` for field titles, `descriptionKey` for descriptions and `labelKey` for select options. Lookup checks the exact locale, then its base language, then the original text. Configuration errors specific to a plugin can use `errors.<code>`. The host localizes shared validation and conflict messages.

The optional fourth argument to a sandbox reader includes the current locale and plugin-local plain text messages. Supply a fallback for missing messages. Keep stored values and Skill instructions independent of language. See the [translated checklist](../skills/create-artis-plugin/references/combined.json).

### Testing before delivery

Each renderer includes a synthetic `sample` with `name`, `mediaType` and either `text` or `base64` (up to 256 KiB decoded). This example ships in the package. Use fictional data.

After static checks, `extension_package` sends a temporary request ID to the open project. The browser mounts each sample in an isolated iframe, checks initialization and visible output, then disposes the frame. Publication requires a successful reply within 30 seconds. Keep the project open. The installer repeats the check. Exercise interactions and other inputs separately.

### Reviewing an exact package

The [host card](../apps/web/src/features/code-workspace/plugin-package-card.tsx) keeps the normal Document declaration. Select it to review via the toolbar or double-click to interact directly. The chat result refers to the immutable resource hash from that run. Reviewing an earlier message still shows its original package after later edits. Installation checks the package and runs reader samples in isolation. Activation checks the approved fingerprint. If activation fails, retry without reinstalling. A different package with the same ID requires removal of the installed version first.

### Installation

1. Choose Install plugin on a canvas card or chat result. For an external file, HTTPS URL or loopback HTTP URL use Settings → Plugins → Install plugin. Cross-origin downloads require CORS and omit credentials and redirects.
2. Review the instructions and file types. Choose Install only to leave it disabled or Install and enable to activate immediately. Activation affects everyone connected to the service, starting with the next agent run. Instructions can influence existing tools.
3. App Service stores the complete package. Browsers receive renderer descriptors and fetch the script by digest only for a matching card. Default reader preferences stay in the browser.
4. Disabling revokes new script requests. Clients release views on catalog refresh and retain a download. Re-enable to restore the preview. Uninstall after active tasks finish. Project files remain available.

The sandbox calls `window.renderViewer(root, file)` with only the entry file’s `name`, `mediaType` and `bytes`. Install trusted packages only. Custom packages cannot register server code, tools, host editors or canvas actions.

## Bundle third-party libraries

Install dependencies in the reader project and import them in `viewer.js`. Copy the [renderer example](../skills/create-artis-plugin/references/renderer-only.json) to `manifest.json`. Remove only the target renderer’s `script` field and keep the sample. The following command bundles one browser script and checks the manifest and the 8 MiB package limit.

```sh
artis-workspace pack-viewer --entry viewer.js --manifest manifest.json --out reader.artis-plugin.json
```

From a checkout, run `pnpm --filter @galacean/artis-workspace... build` first. Then run `node packages/workspace/bin/artis-workspace pack-viewer --root <reader-directory>` with the same three file options. Paths resolve against `--root`. No running service is required.

With built packages and the web app running, use `pnpm accept plugin-packages --web http://127.0.0.1:3001/` to exercise installation, restart, another browser, disabling, restoration and removal with a temporary Connect instance.

For an end-to-end model run, use `pnpm accept plugin-agent --web http://127.0.0.1:3001/ --agent codex`. This consumes two agent runs using the configured local runtime.
