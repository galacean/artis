# Artis plugins

[中文使用说明与系统设计](./README-zh_CN.md)

This package contains the official UI Design workflow, standalone Media Generation tools and SVG Slides authoring, presentation and export. Application hosts choose which trusted entries to include. The service controls activation for each installation.

- Import `createOfficialServerPlugins` from `@galacean/artis-plugins/server` and pass its result to the host's `plugins` option. An empty array starts the core service alone.
- Import browser entries from `@galacean/artis-plugins/web` and the card and export factories from `@galacean/artis-plugins/ui-design/web`. Browser dependencies are optional peers so a local connector can load the server without the browser SDK.
- Ask for a deck in a normal conversation. The Slides Skill submits ordered SVG pages or a workspace export directory to `slides_publish`. Double-click the card to navigate. Download a flattened PPTX or a ZIP with the original SVG sources.

In Settings → Plugins, changes apply to everyone using the connected service. Existing runs retain their selected tools subject to live authorization. Published revisions are stored by the host and remain available when a plugin is disabled.

Bundled plugins can register `composerModes` in their trusted Web entry. An installed package can declare one optional `contributes.composerMode` for both the home and project composers. Media Generation contributes a Skill, media tools and examples for ordinary conversations. Disabling it removes direct agent generation and the regenerate action on historical media. It does not disable the host's MediaService. Provider settings, existing assets and calls from UI Design remain available. Other workflows may still incur provider charges.

## Workspace integration

The [composition entry](../../apps/web/src/app/workspace-plugins.ts) supplies a [design session](../../apps/web/src/features/plugins/design-session.tsx) with composer options, post-send cleanup, message rendering and selection export. The [plugin](src/ui-design/web/chat.ts) groups updates by workflow and artifact revision, hiding completed progress cards once the matching artifact arrives. The [Core build](../../apps/web/src/app/core-workspace-plugins.ts) keeps the published-file preview and download path.

Plugin changes update instructions, declarations and readable settings through the workspace API. Only runtimes with a host-owned `hostRootPath` stage skills on the service filesystem. Remote runtimes use MCP to read authorized skills. A sandbox path belongs to the sandbox.

## Create extensions in chat

Ask for an installable checklist plugin that extracts and displays action items. The `create-artis-plugin` Skill uses `extension_package` to publish a single `.artis-plugin.json` attachment. Choose Install plugin from the chat result or canvas card. Review the instructions and file access. Choose Install only or Install and enable. Use Settings → Plugins for external packages. The service stores the package for all connected browsers.

The [combined example](../../skills/create-artis-plugin/references/combined.json) defines both `contributes.skills` and `contributes.renderers`. Each can be used independently. One switch controls both. Disable before uninstalling. Saved files are preserved.

See [canvas components and plugin contributions](../../docs/document-viewers.md#canvas-components-and-plugin-contributions) for readers, editors and selection actions.

### A mode for an installed workflow

Install and enable the [meeting actions example](../../skills/create-artis-plugin/references/skill-only.json). Select Meeting actions, choose List, set Max items to 3 and clear Include owners. The runtime receives `pluginPreferences["user-meeting-actions"]` with the three values and instructions to read `user-meeting-actions--extract`. The next request uses the current defaults again.

- Bind `skill` to a skill ID in this package. The host assigns the mode ID from the package ID.
- Reference an agent-readable project or service setting with `configKey`. Home uses service defaults, falling back to package defaults. A project can override individual fields and reset each to follow the service again. Personal settings stay in the browser.
- Declare temporary choices with `key`, `title`, `type` and `default`. A mode supports up to eight select, boolean or number controls. For an icon menu supply `icons` in option order. The [schema](../app-protocol/src/plugin-composer.ts) validates the package and the [service](../app-server/src/extension-packages.ts) checks all submitted fields before a run starts.
- [UI Design](src/ui-design/web/composer.tsx) uses trusted React code for its design system preview and draft recovery. Installed packages cannot contribute React code or server tools.

## Plugin-free Web build

Run `pnpm --dir apps/web run build:core` for a Web client without the official business modules. Serve `apps/web/dist-core` and use `plugins: []` to run a service without business plugins. Saved publications remain available for static preview and download. The build still uses the monorepo’s type declarations. See the Chinese guide for the two-client browser check.
