# Agent Conversations and Context

In a project workspace, describe your creative goal in a conversation. The agent can use the project and canvas context provided by the product to answer or propose canvas operations.

## Send a Task

Describe what you want in the composer and send it. Review messages and task status while it runs; use the stop action to end the current run. Ordinary questions do not automatically change the canvas.

In Agent Studio, press Enter to send and Shift+Enter to insert a line break. While a task is active, the composer is disabled and the send control becomes **Stop**. Afterwards, review the response, task activity, canvas and saved status. A message saying “done” does not confirm that the result was saved.

If a reply contains clickable suggested actions, choosing one sends it as a follow-up task. If it contains a question card, complete its required fields before submitting. Wait for the current task to finish before switching agents or model services.

## Attachments and Canvas Item References

Use the available controls to attach files or reference relevant canvas items as context. Item references help the agent focus on an object. Before sending, confirm that the attachments and references match the task.

The attachment picker accepts general files, up to 8 attachments and 100 MiB per file. Files can also be dropped into the composer, and images can be pasted. Review filenames and previews before sending. Chat attachments do not automatically create canvas cards. Select a file card and use **Add to chat** to include its file with your message; references clear when switching conversations.

Choose an agent with file access to read PDFs, spreadsheets and other files. Agents without file access accept supported images and up to 64 KiB of text in total. If a file cannot be read, switch agents or paste the relevant text; the original stays saved in the project. A file preview does not guarantee that the selected agent can read it.

## Conversation Language

New tasks use the display language from **Settings → General** for explanations, summaries, and interactive questions by default. You can request another conversation language and specify a separate language for the artwork. Switching the interface does not translate existing messages or saved output; submitting an interactive form after switching continues with the current display language.

## Conversation History and Interruptions

A project can contain multiple conversations. Use the history control to switch to or continue an existing conversation. If the connection is interrupted, follow the reconnect prompt and check recent messages and run status before resending a task.

Agent Studio blocks project and conversation switching while the agent is waiting for a command result or a proposal is being validated or applied. After reconnecting, inspect the latest message and canvas before resubmitting to avoid duplicate work.

If the agent returns a canvas proposal, continue with [Review and Apply Suggestions](../agent-proposals/). For structured questions or interaction cards, provide the requested information in the interface.

## Move from Discussion to Execution

The general agent handles consultation, canvas modifications, and media requests. UI Design supplies output, device, and design-system preferences; greetings and discussion remain conversational. A design workflow starts when you ask to create or modify a UI, and a Canvas preview appears after draft content exists. Recovery is offered for meaningful unfinished work. To discuss first, you can explicitly request suggestions without generation or modification. Follow [creative consultation](../studio-creative/) for question cards and [proposal review](../agent-proposals/) for canvas changes.

[Plugins](../studio-plugins/) can add modes to Home and project chat. Switch away and back to keep an unsent selection. Sending successfully resets the selected mode to its defaults.

Valid proposals that need no confirmation run automatically. A UI artifact may still need to be added to the canvas.

An agent with file access can create a webpage and sync it to the canvas once the checks pass. To keep the layout, ask it to “update the existing work and keep its position and size”. See the [event page tutorial](../studio-file-works/).

![Question card with image choices, custom answers, and confirmation controls](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Question card with image choices, custom answers, and confirmation controls

![Canvas reference chip and remove control highlighted in red](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TefzQpmeLEwAAAAAQFAAAAgADuimAQFr/original)

> Canvas reference chip and remove control highlighted in red

Before sending images, check their thumbnails and confirm that the selected agent supports image input.

## Inspect Usage

Assistant footers show usage when reported, with model input/output and media details where available. Partial or Unknown means some providers did not report complete data, not zero consumption or a billing amount. Regeneration starts a new task, and stopping does not guarantee a provider has not accepted it.
