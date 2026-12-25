# Artis Manual

Artis brings real-time canvas editing into creative workflows and can be combined with agents and AI-native apps. This manual helps people using these capabilities find the right product entry point and reading path for their task.

Agent Studio stores projects and files on the connected service. The homepage plays a scripted conversation. To make a real edit with your own agent, start with [Artis Connect](./artis-connect/).

## What You Can Do with Artis

- **Edit a composition**: Arrange text, images, video, and other items on a canvas; adjust layout, order, and viewport.
- **Collaborate with an agent**: Let an agent use the current canvas as context, propose changes, and execute under host policy, with your review when required.
- **Create in an AI-native workspace**: Manage projects, chat with an agent, generate UI prototypes or visuals, and create or reuse media assets in Agent Studio.
- **Integrate and extend**: Developers can use the separate [Developer Documentation](./developer-overview/) for runtime architecture, Artis/SceneArtis setup, and Canvas Bridge.

## Choose a Starting Point

| Your goal | Start here | What you'll learn |
| --- | --- | --- |
| Understand Artis and where it applies | [Getting Started](./getting-started/) · [Environments and Reading Paths](./product-environments/) | How Artis, Agent Studio, and host products differ |
| Learn the canvas and edit items | [Artis Canvas Capabilities](./canvas/) · [Canvas editing](./canvas-editing/) · [Viewport, history and shortcuts](./canvas-viewport/) | Canvas modes plus editing, viewport, and scene topics |
| Ask an agent to change specific items | [Artis and Agent Collaboration](./agent-collaboration/) · [Review changes](./agent-proposals/) | Context, proposal review, applying changes, and confirmation boundaries |
| Create with the workspace | [Artis AI-Native Apps](./ai-native-apps/) · [Plugins, slides and custom Skills](./studio-plugins/) | Projects, chat, design, media and optional plugins |
| Create a signup page you can revise | [Event page tutorial](./studio-file-works/) · [Snapshots and exports](./studio-delivery/) | File access, sync, snapshots, conflicts, recovery and export |
| Design a poster and an interactive prototype | [From idea to delivery](./studio-quickstart/) · [Creative consultation](./studio-creative/) · [UI design](./studio-ui-design/) | Consultation, design systems, generation and delivery |
| Configure Studio and share a canvas | [Services and projects](./studio-workspace/) · [Multiple windows](./studio-collaboration/) | Local or remote services, shared project state and personal settings |
| Solve an issue or look up a term | [FAQ](./faq/) · [Glossary](./glossary/) | Troubleshooting in one article or looking up product concepts |
| Integrate Artis into a product | [Developer guide](./developer-overview/) · [API reference](../api/) | Canvas only, your own agent or a complete workspace |

## Multiple Windows and Personal Preferences

In Agent Studio, use [canvas collaboration](./studio-collaboration/) to synchronize the same project across windows, and [workspace settings](./studio-workspace/) to choose display language, theme, and task notifications.

## Suggested Reading Paths

1. **First-time users**: [Getting Started](./getting-started/) → [Artis Canvas](./canvas/) → [Viewport, History, and Shortcuts](./canvas-viewport/). Learn which capabilities your product exposes before exploring canvas operations.
2. **Agent-assisted creation**: [Artis and Agent Collaboration](./agent-collaboration/) → [Artis AI-Native Apps](./ai-native-apps/) → [FAQ](./faq/). Each overview links to independently readable topics.
3. **Troubleshooting**: Start with the [FAQ](./faq/). Find the relevant canvas, agent, service setup, generation, save, or export workflow, then return to its guide as needed.
4. **Integrating or extending Artis**: Start with the separate [Developer Documentation](./developer-overview/), then read about Artis, SceneArtis, or Canvas Bridge and the [API reference](../api/).

## Before You Begin

- Artis is a browser-based canvas editing runtime. Galacean Effects provides the underlying real-time rendering and scene runtime. Creators work through the host product UI; runtime processing handles scene data. See developer documentation for integration and scene data.
- Artis, the Agent SDK, and Agent Studio are different layers. The SDK provides a controlled canvas collaboration interface; Agent Studio combines conversations, canvas editing, design, and media workflows into an application.
- The public site's canvas is a feature demo, not the full Agent Studio editor and not a representation of every integrated product.
- Integrated hosts configure their own canvas tools and item types. Saving, recovery, and export behavior follow each host implementation. Follow its interface and messages.

## Product Environments

Artis can be embedded in other creative products. Agent Studio is the AI-native creative workspace in the repository's `apps` directory, with a browser interface that connects to a local or remote App Service. Projects and files stay on the connected service; switching services does not migrate projects. See [Workspace, services and projects](./studio-workspace/) for connection details.

Agent and media-generation services are configured separately. Available models and generation tasks depend on the configured provider, model and supported capabilities. Other integrated products use their own services and data storage; see [Environments and Reading Paths](./product-environments/).

## Start with a Complete Task

To create webpage files you can keep revising, start with the [event page tutorial](./studio-file-works/). For a poster and interactive prototype, follow the [idea-to-delivery tutorial](./studio-quickstart/), then explore [consultation](./studio-creative/) and [UI design systems](./studio-ui-design/). Developers can choose canvas only, their own agent, or a complete workspace in the [integration paths](./developer-overview/).
