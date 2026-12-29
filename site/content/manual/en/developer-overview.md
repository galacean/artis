# Developer Documentation Overview

Artis provides an editable canvas for AI-native creative products. The Agent SDK connects canvas context and controlled execution to an agent. Adopt the canvas alone, connect an existing agent, or use `apps` as a complete workspace reference. For product operations, see the [tutorial](../studio-quickstart/).

## Choose an Integration Path

| Path | Components | Host responsibilities | Start here |
| --- | --- | --- | --- |
| Canvas only | `@galacean/artis`, optional UI/export modules | Container, elements, tools, assets, saving, lifecycle | [Artis integration](../developer-artis/) |
| Canvas + existing agent | Artis + `@galacean/artis-agent-sdk` | Model transport, confirmation UI, receipts, sessions, deduplication | [Your own agent](../developer-agent-integration/) |
| Full creative application | Reference `apps/web`, `apps/daemon`, `packages/app-protocol` | Product, runtimes, workflows, storage, deployment | [Studio integration](../developer-studio-integration/) |

A canvas needs no model, daemon, or Studio project protocol. An agent connection does not require UI/media workflows. Complete application modules are source references, not services automatically supplied by the public SDK.

## Choose packages by task

Start with `@galacean/artis` for an embedded canvas. Add the Agent SDK to let your agent edit it. Use App Service when you need saved projects, collaboration or file delivery.

| Group | Package or CLI | Use it to |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](../../api/artis/) | Embed an editable canvas or animation scene in a browser |
|  | [`@galacean/artis-agent-sdk`](../../api/agent-sdk/) | Read the canvas, validate agent proposals and apply edits |
|  | [`@galacean/export-media`](../../api/export-media/) | Export scenes as video, animation or images |
| `design-sdk` | [`@galacean/design-system`](../../api/design-system/) | Parse `DESIGN.md` and generate themes |
|  | [`@galacean/design-system-ui`](../../api/design-system-ui/) | Preview and edit themes in React |
|  | [`@galacean/ppt-editor`](../../api/ppt-editor/) | Edit slides and SVG elements in React |
| `document-sdk` | [`@galacean/artis-document-renderers`](https://github.com/galacean/artis/tree/main/packages/document-renderers) | Preview PDFs, webpages, spreadsheets and 3D models in document cards |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](../../api/app-protocol/) | Share request, event and document formats across clients and servers |
|  | [`@galacean/artis-app-client`](https://github.com/galacean/artis/tree/main/packages/app-client) | Connect to projects, stream events and mount documents with `/renderer` |
|  | [`@galacean/artis-app-server`](https://github.com/galacean/artis/tree/main/packages/app-server) | Host projects, collaboration and tasks with your own agents |
|  | [`@galacean/artis-workspace`](https://github.com/galacean/artis/tree/main/packages/workspace) | Declare and check file-based works using the workspace API or `artis-workspace` command |
|  | [`@galacean/artis-plugins`](https://github.com/galacean/artis/tree/main/packages/plugins) | Add optional UI Design, Media Generation and SVG Slides tools, composer modes and readers |
| `cli` | [`@galacean/artis-connect`](../artis-connect/) | Start the local service and pair a website with your agent |

## System Relationships

Galacean Effects provides rendering and scene execution. Artis owns elements, interactions, commands, and history. Canvas Bridge reads snapshots and validates and executes permitted commands. The host owns models, user decisions, projects, and persistence. See [AI-Native Creative Infrastructure](../developer-ai-native-architecture/).

## Recommended Order

1. Choose a data mode: Artis for business elements; SceneArtis for existing Effects JSONScene data or scene animation.
2. Initialize in a nonzero container and connect editing, saving, and disposal.
3. Add Bridge context, validation, confirmation, execution, and receipt feedback when needed.
4. Add generation, consultation, artifacts, collaboration, and recovery for your business. Shared versions and host authorization need explicit design.

## Canvas and Extension References

- [Artis canvas](../developer-artis/) and [SceneArtis scenes](../developer-scene/)
- [Events and host integration](../developer-events/) and [data contracts](../developer-data/)
- [Extensions](../developer-extensions/), [keyboard shortcuts](../developer-keybindings/), and [Gizmo configuration](../developer-gizmo-config/)
- [Element editor UI](../developer-element-editor/) and [troubleshooting](../developer-troubleshooting/)
- [Canvas Bridge](../canvas-agent/), [your own agent](../developer-agent-integration/), and [Studio](../developer-studio-integration/)

See the [Artis API](../../api/artis/) and [Agent SDK API](../../api/agent-sdk/) for exports. Commands live in the [development guide](https://github.com/galacean/artis/blob/HEAD/docs/developing.md). Check versions and peer dependencies against the packages you actually consume.
