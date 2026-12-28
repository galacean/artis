# Canvas Context and Conversation

The agent uses project, conversation, and canvas context supplied by the host to produce responses or proposals. State your goal clearly and attach relevant files or canvas-item references to focus the task.

## Describe Your Goal

Explain what you want to change, the result you expect, and what must remain unchanged. Break larger goals into smaller steps that you can review.

Make a request easy to review by stating four points:

1. **Goal**: what you want to accomplish.
2. **Target**: the canvas item or area to change.
3. **Constraints**: what copy, imagery, position, or style must stay as it is.
4. **Expected result**: the layout, style, or asset change you want to see.

```text
Goal:
Target:
Constraints:
Expected result:
```

For example: “Move the headline above the hero image and increase its size. Keep the image and background unchanged.” This is easier to assess than “make it look better.”

## Provide Context

Agent Studio supports image attachments and references to current canvas items. Integrated hosts expose the context inputs configured for their integration. Include only relevant materials; an item reference identifies an object but grants no additional operation permissions.

In Agent Studio, select a canvas item and use the add-to-chat action to place a reference near the composer. You can also use the attachment control, drag-and-drop, or paste to add supported image files. Remove unrelated references or attachments before sending.

An item reference identifies what you are discussing; it does not grant permission to modify it. Attachments provide material outside the current canvas. Include only relevant files and review the reference chips before sending.

If objects move or swap places inside a marked region, review the region before sending. The preview stays with the message and does not appear in project files.

## Point out changes on the canvas

Choose **Annotate** on the left. Click to place a pin or drag a rectangle. Describe the change and press Enter to add it to the chat. For example, mark the headline with “Change to Lakeside Ride” and the button with “Make the background orange”. Add “Keep the date and location” in the composer and send both notes together.

Select a pin or a draft note to edit or reposition it. Remove notes in the composer. After switching tools, select **Resume note** above the composer to continue editing. Escape cancels editing and a second press exits the tool. Draft notes stay with their conversation in the current tab and survive a failed send. If you reload before receiving confirmation, retrying checks for the original run first. An accepted run resumes without starting a duplicate. Reselect any ordinary file attachments after reloading. A message supports up to 12 notes. The numbered preview uses one attachment slot. Canvas exports omit the marks.

Artis captures the visible page when you place a pin or finish drawing a box. If you scroll between notes, each view appears in its own panel in one numbered image. Include the control name or original text. If the view changes after a reload, return to the original view or reposition the note. Artis tells you when only an outline is available. Sent notes and their preview remain in chat history.

Select a heading or button in a published UI Design page to preview text color, font size, bold and alignment. Hold **Show original** to compare. Adding the note restores the page and keeps the proposed values for the agent. In a slide deck, choose **Annotate** beside the page controls to include the current page number and file path.

## Conversation Is Not a Canvas Change

An agent can answer questions, discuss an approach, or propose operations. An ordinary response does not change the canvas. Validated proposals execute automatically or wait for confirmation according to host policy. Agent Studio automatically executes valid proposals that require no confirmation.

![Selected registration prototype and its Add to Chat control](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/HDVKQ7sNHYAAAAAAQTAAAAgADuimAQFr/original)

> Selected registration prototype and its Add to Chat control

![Canvas reference chip and remove control highlighted in red](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TefzQpmeLEwAAAAAQFAAAAgADuimAQFr/original)

> Canvas reference chip and remove control highlighted in red

In this English example the selected object is the registration prototype. The same action can reference a text element or image when one is selected.

Watch the run status after sending. You can stop an active run. If a message cannot be sent, check the local-service connection and whether the selected execution mode is available. Completed responses remain in conversation history. Switching conversations clears the current canvas references so they are not accidentally carried into another task.

Press Enter to send and Shift+Enter to insert a line break. While a run is active, the composer is disabled and the send control becomes **Stop**. After stopping, inspect the last response and canvas before resubmitting to avoid duplicate work.

The host integration defines which context and tools the agent can use. Agent Studio inputs are described here; integrated hosts follow the inputs shown in their own UI. Next, see [Review and Apply Suggestions](../agent-proposals/) for the proposal workflow.
