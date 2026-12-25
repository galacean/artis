# Creative Consultation and Confirmation

You can discuss purpose and direction before providing a complete prompt. Agent Studio separates requirement collection from generation. Its current structured creative workflows cover UI design and images.

## Start with the Goal

Describe the problem, audience, placement, references, and content to preserve. For example:

```text
I need an event poster for a creative workshop.
Suggest two visual directions, then confirm purpose, aspect ratio, and copy before generating.
Keep the event name unchanged; you can suggest the remaining details.
```

The agent may explain its recommendations and present a question card, or proceed when requirements are clear. Explicitly request a plan review if needed. Submitting a question card can continue into generation. If you only want to discuss a direction, review the card before submitting or choose Cancel Task.

## Answer Question Cards

Cards can contain text, single-choice, multiple-choice, or numeric fields. Complete required fields and inspect recommendations. Use a custom answer where supported; a recommendation does not select an answer for you.

Choose Confirm to submit the answers or Cancel Task to end the consultation. Submitted cards remain in history and cannot modify a newer requirements version. If another window already handled the question, refresh its current state instead of repeatedly submitting an old answer.

![Question card with image choices, custom answers, and confirmation controls](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Question card with image choices, custom answers, and confirmation controls

Review all required fields, including purpose, aspect ratio, and copy, before confirming.

With exactly one pending interaction and no attachments or element references, you can also answer in the composer. The workspace routes the text to that consultation. Use the card for multiple pending questions, precise choices, or validation errors.

## Confirm the Plan Before Generation

Before submitting answers or an explicit generation request, review output type, quantity, dimensions or aspect ratio, content, style, and references. Current interactions collect and submit answers through question cards; there is no mandatory separate final-confirmation card. For UI design, also review prototype versus visual, device, design system, and image policy: generated imagery and placeholders lead to different results and generation calls.

To change the plan, describe the new requirement and let the agent update it for confirmation. Do not confirm a changed plan through an old card. Cancellation ends the current task; it does not delete existing work or retract a request already accepted by a provider.

![Submitted requirements followed by image generation](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/5AHURY70OLkAAAAAQWAAAAgADuimAQFr/original)

> Submitted requirements followed by image generation

The UI Design shortcut sends the selected output, device, and system directly with the message, without an additional design confirmation dialog. Canvas expansion submits through its Apply action. Review settings before these explicit actions; they do not require repeating a consultation questionnaire.

## Distinguish Three Operations

| Operation | What it confirms | What to check afterward |
| --- | --- | --- |
| Creative requirements | The output and scope to generate | Generation state and artifacts |
| Canvas proposal | Specific modifications to current elements | Execution state and canvas changes |
| Add or switch an artifact | The result or version to use on the canvas | Mounted state and version |

Confirming requirements does not apply a canvas proposal or insert an artifact. Validated canvas operations without an additional confirmation requirement may execute automatically. See [Review and Apply Suggestions](../agent-proposals/).

## Continue After an Interruption

Reopen the original project and conversation, then inspect pending questions and task state. Submitted answers remain historical; use the latest pending card to continue. Reconnecting does not turn an old confirmation into authorization for a new plan.

After a submission error, check state before retrying. A request may have been accepted while its result is still synchronizing. Do not immediately create another paid generation. Regenerate creates a new image task; Continue for an unfinished UI draft is a separate recovery path. See [Save, Recover, and Export](../studio-delivery/).

## Keep Iterating After Generation

Inspect the result, then add it to the canvas, reuse its assets, or request a focused revision. For a prototype, identify the version and regions to preserve. For an image, distinguish new generation, source replacement, and canvas layout changes. Clear targets and constraints make outcomes easier to review.

Continue with the [tutorial](../studio-quickstart/), [UI design](../studio-ui-design/), or [media creation](../studio-media/).
