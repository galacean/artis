# Create and revise an event registration page

Use a weekend workshop signup page to practice revising one work, restoring a snapshot and merging a teammate’s change. For an interactive prototype, see [UI design](../studio-ui-design/).

## 1. Check file access and project storage

Choose a signed-in agent with file access, such as local Codex. API Providers support chat and canvas operations without direct file editing. Switching [services](../studio-workspace/) leaves the project on its original service.

## 2. Create a project and ask for the first page

Describe the deliverable in a general agent conversation.

> Create a simple registration page for the Weekend Creative Workshop.
> The event is on Saturday afternoon. Show the venue as “To be announced”.
> Include an introduction, a schedule and a registration button.
> Keep this a demo without live registration or payments.
> Create the page files and put them on this canvas as one work I can revise later.

Studio checks the generated files and syncs them to the canvas. Check progress before sending the same request again.

## 3. Check whether the page was saved

Select the work on the canvas. Open **Work information** in the floating toolbar and look under **Work sync**.

| Status | What it means | What to do |
| --- | --- | --- |
| Checking changes | Studio is checking the files | Wait for the result |
| Checks passed, waiting to sync | The service still needs to save the changes | Stay connected |
| Synced to project and canvas | The new version is saved and visible | Check the content and layout |
| Changes need repair | The update failed validation | Give the diagnostic to the agent. The last saved version remains available |
| Changes conflict | Someone else edited the work or the project version changed | Keep your draft and compare both versions as described below |
| Authoring status is unavailable | Studio cannot check progress right now | Ask the agent in the original conversation to check. The canvas keeps the saved content |

Also check the save indicator in the project header. A visible preview may still show an earlier version. If the new work has not appeared, ask the agent in the original conversation to check the diagnostics.

## 4. Revise the page and keep its layout

Continue in the same conversation.

> Make the registration button green and change the headline to “Bring your ideas to life”.
> Update the existing page and keep its position and size on the canvas.

The original card updates in place. See [Canvas editing](../canvas-editing/) for arranging cards and interacting with a page.

Select a web page and click **Edit work files** in the floating toolbar. With the built-in HTML viewer, click a heading in the static preview to change its text, color or font size. Use **Source** to edit HTML and CSS together. Save before switching modes. Markdown and plain text open in the generic editor. PDFs and spreadsheets are read-only.

If the source changed or the save failed, keep a copy of your text and compare it with the latest version before merging.

For pages built from a project such as React or Vue, the toolbar hides **Edit work files**. Ask the agent to change the original component, rebuild and update the same card. If the build fails, the last saved page remains available. You can continue working on the saved project in another conversation.

## 5. Save and restore a snapshot

After the page syncs, save “First draft” under **Project snapshots**. A snapshot marked **Current version** matches the project. More than one name can refer to the same content.

Suppose you move the page card and then restore “First draft”. If the new layout has no snapshot, Studio saves one automatically before restoring. Restore that automatic snapshot to get the layout back. If you already saved the layout as “Second layout”, use that snapshot. Studio avoids creating a duplicate.

Deleting a snapshot removes that record only. The current work, canvas and other snapshots remain available.

Restoring updates saved works and the shared canvas in all connected windows. Keep a copy of unsaved edits and coordinate with teammates first. Ask the agent in the original conversation to read the updated project before continuing. Snapshots exclude unsynced drafts. Restoring leaves chat history in place and does not restart old tasks. See [Save, Recover, and Export](../studio-delivery/).

## 6. Merge a teammate's changes

Zhou edits the same registration page while your draft is still unsynced. Keep your own text and instructions, then ask an agent with file access to compare the versions.

> There’s a conflict on the registration page. Compare my draft with the saved project version.
> Keep my green button and include the venue Zhou added. Ask me if the two versions disagree on the wording.
> Check the merged page again and tell me whether it synced to the project.

If the files change again, compare the latest versions. Decide how to handle conflicting requirements or files that cannot merge automatically. Wait for validation and sync to finish.

## 7. Continue after a disconnect, a stop or a sandbox rebuild

- **Connection lost.** Keep the page open and copy unsynced edits. Reconnect to the original service, reopen the project and conversation, and check the status before continuing.
- **Task stopped.** Check what was saved. Stopping leaves saved work in place. Generation that already started may still incur usage charges.
- **Sandbox rebuilt.** The previous task ended. Services that support recovery can reload saved works and input files. Unsaved drafts and interrupted processes may be lost. Check the recovered page and start a new task to continue.
- **Model or tool unavailable.** Check what your service offers, your agent sign-in and your account permissions. Resolve missing access before retrying.
