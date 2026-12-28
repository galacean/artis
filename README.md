<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./apps/web/public/brand/artis-logo-dark.svg">
    <img alt="Artis" src="./apps/web/public/brand/artis-logo.svg" width="244">
  </picture>
</h1>

[简体中文](./README-zh_CN.md) | English

Artis is an open-source web canvas SDK for editing posters, whiteboards and animated scenes. Embed it in your product or work with an AI agent in Agent Studio.

- [Try Agent Studio](#try-agent-studio) to create work with your own agent.
- [Embed Artis](#embed-artis-in-your-product) to add canvas editing to a web application.
- To try the canvas without an agent, run the [canvas demo](./web-packages/artis/README.md).

## Name origin

**Artis** comes from *artisan*, and also echoes `Art is`. Its concise name conveys both quality and craft.

## Why choose Artis

- **Let AI operate a real canvas.** Text, images, video and motion are represented as structured items or Galacean Effects scenes, so an agent can read the canvas, propose edits and continue working with the user instead of producing an uneditable result.
- **Keep execution under user control.** The Agent SDK provides canvas snapshots, schema validation, version checks and controlled execution. Products can present proposals, require confirmation and preserve the canvas undo history.
- **Adapt to your agent architecture.** The browser canvas, agent bridge, model runtime, session management and confirmation UI can be integrated independently, without coupling to a specific model provider.
- **Cover the full creation and delivery workflow.** Combine video and image export, DESIGN.md theme tools, PPT editing, document readers and project collaboration or file delivery for a complete creative workspace.

## Use cases

- AI posters, social media assets, advertising and brand-visual editors
- Whiteboards, cards and layout tools that continue editing through natural language
- Animation, motion and responsive scene editors built with Galacean Effects
- Agent Studios that save projects, share canvases and deliver webpages, documents or media
- Creative workspaces that show agent proposals and execute edits only after user confirmation

## Try Agent Studio

![Artis Agent Studio showing the Weekend Ride canvas, layers panel and agent chat](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/9CWETImNWZAAAAAAd5AAAAgADuimAQFr/original)

Use Node.js 24+, pnpm 10+ and a local agent you have signed in to. This example uses Codex. Run these commands in the repository root and keep the terminal open.

```sh
pnpm install --frozen-lockfile
pnpm app:up -- --only local
```

Try this file task with Codex in [local Studio](http://localhost:3001/).

> Create a book club signup page with the date, location and a signup button. Put the page on the canvas.

Once saved, ask the agent to move the event to Saturday at 3 PM. The same card should update. Webpage creation requires an agent with file access. API providers support chat and canvas operations.

Local projects are saved in `.aa/` under the repository by default. Press Ctrl+C to stop the services you started. Start them again to reopen your projects. Your agent may send prompts and relevant content to your model provider and use your account quota.

[Studio manual](./site/content/manual/en/index.md) · [Build an event page](./site/content/manual/en/studio-file-works.md) · [Pair a website with Connect](./apps/connect/README.md) · [Run in OpenSandbox](./apps/backend/README.md)

## Embed Artis in your product

Install the SDK in a web application that uses a bundler. The browser needs DOM, Canvas and WebGL support.

```sh
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

Run this module after the page loads. You should see a text item that you can select, move and edit.

```ts
import { Artis, ArtisItemType } from '@galacean/artis'

const container = document.createElement('div')
container.style.cssText = 'position:relative;width:100%;height:400px;overflow:hidden'
document.body.append(container)

const canvas = new Artis(container, { enableHistory: true })
await canvas.run({
  items: [{
    id: 'title',
    name: 'Title',
    type: ArtisItemType.TEXT,
    property: {
      position: [80, 64], width: 320, text: 'Hello Artis',
      fontFamily: 'sans-serif', fontSize: 40, lineHeight: 48,
      color: [0, 0, 0, 1],
    },
  }],
})
```

Call `canvas.dispose()` when the component unmounts. Use [SceneArtis](./packages/artis/README.md#minimal-sceneartis-example) for Galacean Effects scenes. To let an agent read the canvas and propose changes, follow the [Agent SDK guide](./packages/agent-sdk/README.md) for validation and user confirmation.

## Explore the repository

Start with `@galacean/artis` for an embedded canvas. Add the Agent SDK to let your agent edit it. Use App Service when you need saved projects, collaboration or file delivery.

| Group | Package or CLI | Use it to |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](./packages/artis/README.md) | Embed an editable canvas or animation scene in a browser |
|  | [`@galacean/artis-agent-sdk`](./packages/agent-sdk/README.md) | Read the canvas, validate agent proposals and apply edits |
|  | [`@galacean/export-media`](./packages/export-media/README.md) | Export scenes as video, animation or images |
| `design-sdk` | [`@galacean/design-system`](./packages/design-system/README.md) | Parse `DESIGN.md` and generate themes |
|  | [`@galacean/design-system-ui`](./packages/design-system-ui/README.md) | Preview and edit themes in React |
|  | [`@galacean/ppt-editor`](./packages/ppt-editor/README.md) | Edit slides and SVG elements in React |
| `document-sdk` | [`@galacean/artis-document-renderers`](./packages/document-renderers/README.md) | Preview PDFs, webpages, spreadsheets and 3D models in document cards |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](./packages/app-protocol/README.md) | Share request, event and document formats across clients and servers |
|  | [`@galacean/artis-app-client`](./packages/app-client/README.md) | Connect to projects, stream events and mount documents with `/renderer` |
|  | [`@galacean/artis-app-server`](./packages/app-server/README.md) | Host projects, collaboration and tasks with your own agents |
|  | [`@galacean/artis-workspace`](./packages/workspace/README.md) | Declare and check file-based works using the workspace API or `artis-workspace` command |
|  | [`@galacean/artis-plugins`](./packages/plugins/README.md) | Add optional UI Design, Media Generation and SVG Slides tools, composer modes and readers |
| `cli` | [`@galacean/artis-connect`](./apps/connect/README.md) | Start the local service and pair a website with your agent |

For example, to display a PDF in a signup page, use [`/renderer`](./packages/app-client/README.md#preview-documents-in-a-browser) from App Client to mount the PDF reader from Document Renderers. To create work with a local agent, Connect includes the [daemon](./apps/daemon/README.md) so you can skip a separate server installation.

[Service architecture and extensions](./docs/app-services.md) · [Package versions](./docs/developing.md#package-versions) · [Theme editor demo](./web-packages/design-system/README.md)

## Develop and contribute

See the [development guide](./docs/developing.md) for local setup and [checks before a pull request](./docs/developing.md#validation). For agent or connection changes, select scenarios from [App Service tests](./docs/app-service-integration.md). The [Pages guide](./site/README.md#github-pages) covers publishing the site and App together.

[Contributing](./CONTRIBUTING.md) · [Report a security issue](./SECURITY.md) · [License](./LICENSE)
