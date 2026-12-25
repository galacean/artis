# Artis Agent Studio

[简体中文](./README-zh_CN.md) | English

Use Studio to chat with an agent, preview files and edit a canvas in the same project. Two windows connected to the same project on the same service share canvas content. Each window keeps its own zoom and selection.

## Choose a connection

| Goal | Start here |
| --- | --- |
| Work on your own computer | [Start Studio and the local service from source](../../README.md#try-agent-studio) |
| Use a local agent with a hosted Studio page | [Pair with Connect](../connect/README.md) |
| Run Codex in a container | [Deploy the OpenSandbox service](../backend/README.md) |

Each service has its own projects and agents. If a project seems to be missing, check which service you connected to. Try the [event page tutorial](../../site/content/manual/en/studio-file-works.md) or browse the [manual](../../site/content/manual/en/index.md).

## Development and deployment

Run `pnpm dev:agent:remote` from the repository root to work on the frontend alone. Projects, files and tasks require a running service. Configure a [development proxy](../../docs/developing.md#agent-services) or [provide a service URL and authentication](../../docs/app-services.md#start-and-connect). A [static Pages deployment](../../site/README.md#github-pages) can use Connect for local projects.

## Branding and preferences

Edit [product.config.ts](product.config.ts) for brand assets, colors and the default theme. Page titles, icons and the interface share this configuration.

Language and theme apply across the site. Studio remembers agent, model and conversation choices separately for each service.

## Localization

Studio supports 14 languages, including right-to-left Arabic. Changing the interface language sets the default for new conversations and leaves saved work intact. You can request a different language in a message.

For translation conventions, see the [localization glossary](src/shared/i18n/glossary.md).
