# FAQ

Find an answer by workflow. The steps on this page describe Agent Studio; integrated hosts expose the tools and settings defined by their integration.

## Canvas and Editing

### Why are some tools unavailable?

In Agent Studio, tools become available after the canvas loads and according to the current selection. Clear the selection or choose an item that supports the action, and check whether an agent is applying a canvas operation. Integrated hosts show only their configured tools.

### I lost content after zooming. What should I do?

In Agent Studio, use **Fit canvas** to view the overall composition or select an item and use **Focus selection**. Choose a zoom level from the canvas-top menu. Integrated hosts place controls according to their own UI.

### Why didn't undo restore the state I expected?

Undo reverses operations recorded in editing history. In Agent Studio, generation tasks and external resource loading are not recorded as single canvas-edit commands; integrated hosts define their own history scope. Check the current canvas before undoing repeatedly to avoid reverting unrelated changes.

### An imported image or video did not appear. What should I do?

Confirm that the format is supported, the file is accessible, and the canvas is unlocked. Wait for the asset to load; if it still fails, select the file again and check product limits.

## Agent Collaboration

### The agent replied, but the canvas did not change. Is that expected?

Yes. Ordinary conversation does not modify the canvas. Proposals must pass validation; valid operations without a confirmation requirement run automatically, while others wait for Apply or Reject. A generated artifact is not automatically mounted.

### Why does a suggestion say the canvas has changed?

When the canvas revision changes after a proposal is created, the proposal becomes stale and cannot be applied. Check the current canvas and ask the agent to create a proposal from its latest state.

### Why does an operation require confirmation?

The proposal lists the targets of deletions, replacements, and bulk changes. Check each target and the impact, then follow the product confirmation. Reject the proposal if you are unsure.

### Why is the canvas locked while the agent works?

Agent Studio locks editing controls in the current window while applying canvas operations. Wait for completion and inspect the result. Other collaborating windows can still edit, and proposal commits have a separate version check. After a failure, inspect any partial changes before continuing. Integrated hosts define their own locking behavior.

## Workspace and Generation

### How do I switch language or theme?

Open **Settings → General**, choose a display language and theme, or follow the system. Language follows the browser by default. Switching preserves drafts and running tasks without translating existing messages or artwork. See [Workspace settings](../studio-workspace/#display-language-theme-and-notifications).

### Why can't I send a message?

Check that your App Service is online. Then check your agent sign-in or choose a configured model under API Providers.

### Which agent can edit project files?

Choose an agent with file access, such as local Codex or a remote agent that provides a workspace. Verify that it is signed in and allowed to run. API Providers can help in chat and on the canvas without reading or writing your project files directly.

### Why did my projects disappear after switching services?

Each service stores its own projects. Check the workspace address and reconnect to the original service. If you used a custom `--data-dir`, use it again. Creating a project with the same name will leave the original data on the previous service. Use the deployment operator’s method if you need to migrate.

### Why does the canvas still show the old page?

Select the card and open **Work information**. The canvas can show the last saved version while a change is pending or invalid. Look for **Synced to project and canvas**. If the work is missing or its status is unavailable, ask the agent in the original conversation to check. Keep your draft if there is a conflict. The [event page tutorial](../studio-file-works/) shows how to merge the two versions.

### Can I connect to the hosted App with one command?

Copy the full command from the pairing page. Run an `npx` command from any directory. For `pnpm app:connect`, install dependencies and run it from the Artis repository root. Neither requires a global CLI installation. See [Artis Connect](../artis-connect/).

### Why is no model available after configuring a provider?

Check the API key, Base URL, and whether the account can list models. If a preset provider cannot discover models, enter a custom model ID when the settings allow it. Wait for the saved status before sending a task.

### Why is image, video, or audio generation unavailable?

Media services are configured separately from the agent service. Check the media provider, model, and support for the requested output type, then wait for the settings to save before retrying.

### Why didn't a generated UI artifact appear on the canvas?

Generation and attachment are separate steps. Preview the artifact, then choose to add it or switch to the intended revision. Wait for the attached status before assuming the canvas changed.

### What should I do if a conversation or UI design task is interrupted?

Check the connection to your App Service first. Recover a conversation from its history or reconnect control. An unfinished UI design draft can be resumed or abandoned.

## Saving and Exporting

### How do I confirm that edits from multiple windows are saved?

Canvas edits in the same project merge through synchronization. Check the header's online count and save state. If collaboration is reconnecting or saving fails, keep the window open, check the local service, and wait for recovery. Avoid closing or refreshing before synchronization finishes. See [Canvas Collaboration Across Windows](../studio-collaboration/).

### Why did an agent proposal fail to commit after another window edited the canvas?

Manual edits can merge, but agent proposals still check the version and content at commit time. If the shared canvas changes after a proposal is created, synchronize and inspect the current result, then ask the agent to generate a new proposal.

### Why is my selection missing from the export options?

The export dialog lists supported formats by item type. Unfinished UI artifacts and design systems are not canvas-selection exports. Check the dialog's item groups and confirm the selection.

### What should I do if export fails?

Check that the selected content and format are supported, that required dimensions are complete, and that you have read the dialog error. Effects and prototypes must finish generating before export.

If the issue persists, record the product version, reproduction steps, and interface error, then contact the host product's support team.

## Requirements, Versions, and Usage

### Why do some changes have no Apply button?

Studio automatically executes valid operations that need no confirmation. Explicitly request discussion without edits when needed. Operations requiring confirmation, such as deletion or replacement, wait for a decision. See [proposals](../agent-proposals/).

### Why add an artifact after confirming requirements?

Requirements authorize generation, canvas confirmation reviews specific edits, and adding/switching an artifact selects the output used on the canvas. These are separate decisions; see [consultation](../studio-creative/).

### Where do I generate a design system?

Ask the general agent and complete consultation and confirmation, then select the result from project systems in a later UI task. Shortcut outputs are prototype/visual only. See [design systems](../studio-ui-design/).

### Why is usage partial or unknown?

Some model or media services do not report complete statistics. Unknown is not zero or an accurate billing amount. Stopping or undoing canvas edits does not retract an accepted paid generation.

### Must my product adopt the whole Studio?

No. Use Artis alone, or add the public Agent SDK and your model service. Full Studio is another reference path. See the [developer overview](../developer-overview/).
