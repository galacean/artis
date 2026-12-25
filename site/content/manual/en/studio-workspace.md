# Workspace, Services, and Projects

The connected service stores your projects. A local service keeps files on your computer. A remote deployment stores them on its host. Switching services changes the projects and agents you can see. Projects with identical names on different services are independent.

## Connect your local agent

[Artis Connect](../artis-connect/) pairs a hosted Studio with an agent on your computer. Keep the terminal open and reuse the same data directory when reconnecting.

## Reuse project files in a new conversation

In the same project, try asking “Use yesterday’s logo in the signup page header.” Agents with project tools can look up materials by name and find saved works. If there are several versions, specify the original filename or attach the corresponding canvas card.

Two windows on the same conversation share a workspace. Separate conversations keep their own drafts and share saved works. Idle workspaces can stop and restart when you need files again. Remote environments can expire, so check that your work was saved.

## Service and Model Configuration

| Goal | Requirement |
| --- | --- |
| Chat or edit the canvas | A signed-in agent or a configured API provider |
| [Create or edit webpage files](../studio-file-works/) | An agent with file access, such as local Codex. API Providers cannot read or write project files directly |
| Generate images, video or audio | A separate media service and a model ID for that output type |

If the model list is empty, check the API key, base URL and account permissions, or enter a model ID manually. Keep keys in settings. If a local agent is missing, check that you can run it from the terminal while signed in, then repeat detection. See [Troubleshooting](../faq/).

## Upload Project Files

Upload up to 8 files at once, each up to 100 MiB. A canvas upload creates a card. Reference the card in a message to send it with that message. Retry only incomplete uploads. Removing a card leaves the original file in the project.

PDFs, spreadsheets, Markdown, text, models and self-contained HTML use compatible viewers. Other formats remain available for download. Uploads do not unpack ZIP files or collect neighboring files. Deliver multi-file pages as [file works](../studio-file-works/).

### Preview a 3D model

Double-click a GLB or glTF card to interact with the model. Drag to rotate and scroll to zoom. Reduced motion starts animations paused. Include any textures and buffers referenced by glTF. If dependencies are missing or the browser cannot preview the model, the original remains downloadable.

### Choose a viewer for a file type

Setting `.md` to **Plain text** under **Settings → Open with** shows source on every Markdown card that follows the default. Extensions grouped in one row, such as `.htm` and `.html`, share a setting. **Reset all defaults** also affects formats outside the search results.

These preferences sync across same-origin tabs in this browser. They leave the original files, collaborators’ settings and native canvas images unchanged.

### Install a viewer and switch one card

Choose a file or URL in Settings → Plugins → Install plugin. Enable it to use the reader in browsers connected to this service.

For example, choose Markdown Outline on one of two Markdown cards to see its headings while the other still shows the full text. **Follow default** removes the override. Disabling a viewer keeps your choices. Uninstalling it clears them.

## Display Language, Theme, and Notifications

The browser stores these preferences. Language changes sync across same-origin tabs and preserve drafts, running tasks and existing text. New tasks use the display language unless you specify a language for the conversation or output. Arabic changes the interface direction while preserving canvas coordinates.

Desktop notifications require browser permission. **Settings → General** also shows the local project data directory.

## Create and Manage Projects

Sending a request from Home starts a project. If an attachment upload fails, check whether the project already exists before retrying. Conversations in one project share the canvas and materials. Start a new project for a blank canvas. Check the project name before deletion.

## Customize workspace Skills

Ask the Agent to package a reusable rule such as meeting minutes or a brand writing guide. An enabled Skill applies to everyone using the service. For a one-off task, provide the instructions directly in the conversation. [Plugins, slides and custom Skills](../studio-plugins/)

## Edit in Multiple Windows

Windows on the same project share canvas content. Each keeps its own selection, viewport and undo history. See [Canvas collaboration](../studio-collaboration/).

To run from source or deploy Studio, see the [development guide](https://github.com/galacean/artis/blob/HEAD/docs/developing.md).
