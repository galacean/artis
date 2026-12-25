# Tutorial: From an Idea to a Deliverable

Create an editable poster and a registration prototype for Luma Creative Workshop. For webpage source files you can revise later, follow the [file tutorial](../studio-file-works/).

## 1. Prepare the Workspace

[Studio](../studio-workspace/) uses separate chat and image services. If you have no image service, use a local image for this exercise. Enter API keys only in settings.

## 2. Create a Project and Discuss a Direction

Ask the agent to confirm the design direction first.

```text
Design a portrait event poster for Luma Creative Workshop.
The theme is “Turn ideas into creations”, for people trying AI creativity for the first time.
Discuss the visual direction and confirm missing requirements with question cards before generating assets.
Keep the headline and supporting copy separately editable on the canvas.
```

Keep the main image, headline and description on separate layers. Text baked into a bitmap cannot be edited as a text layer.

## 3. Complete and Confirm Requirements

For example, request one bright portrait image with room for a headline and no text in the image. Check the quantity and required copy before generation. The agent can act immediately on a complete brief, so ask for a [review](../studio-creative/) if you want one first.

![Question card with image choices, custom answers, and confirmation controls](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Question card with image choices, custom answers, and confirmation controls

## 4. Build an Editable Composition

Inspect the asset card and canvas. If the image is already on the canvas, do not add it again; otherwise, drag it onto the canvas. Generation, canvas insertion and saving are separate states.

Place the headline and description above the image. If the image hides the copy, check the [layer order](../canvas-editing/).

![Generated image result card and follow-up actions](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/sXeGS528tVMAAAAAQZAAAAgADuimAQFr/original)

> Generated image result card and follow-up actions

![Generated poster artwork on the English canvas](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/cWnDTaEKoTAAAAAAQWAAAAgADuimAQFr/original)

> Generated poster artwork on the English canvas

A separate selection box and text toolbar indicate an independently editable text item; the main visual remains a bitmap. Check stacking and legibility before exporting.

Reference the headline in chat to limit the edit.

```text
Move the referenced headline slightly upward and increase its font size.
Keep the main image, background, and supporting text unchanged.
```

Some changes take effect automatically. When asked to [review a proposal](../agent-proposals/), check that it targets only the headline.

Crop an image from its selection toolbar. Expansion requires a compatible image service; review the configured capability and expansion area first. Undoing a canvas edit does not undo a submitted generation request. See [Media Generation and Reuse](../studio-media/).

## 5. Check Synchronization and Export the Poster

Windows share canvas content. Selection, zoom and undo history are independent.

Check the title bar's save state before closing or refreshing. If reconnecting or saving fails, keep the page open and resolve the issue; refreshing cannot preserve unsynchronized edits.

Select the deliverable content and open Export Selection. Choose an image format and dimensions; export images separately or together as appropriate. Open the download to check clarity and composition. Saving preserves editable project state; exporting creates a delivery file. See [Save, Recover, and Export](../studio-delivery/).

## 6. Create an Event Registration Prototype

Start a new conversation in the same project and discuss requirements with the general agent:

```text
Create a desktop registration page for Luma Creative Workshop with an event introduction, schedule, and registration form.
Confirm the design direction and image policy before generating an interactive prototype.
The form is a demonstration and must not connect to a real registration service.
```

UI design preferences specify the target device and design system. Default viewports are 1440×900 for desktop and 390×844 for mobile.

Preview the layout and interactions, then check whether the artifact is already on the canvas. For another design, reference the prototype, describe the changes and specify whether to update the existing work or create a separate alternative. Check names and version menus to confirm the result. Previewing a historical version does not switch the version mounted on the canvas.

![UI Design controls for prototype, desktop viewport, and design system](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pDSETYLJ5NsAAAAAQEAAAAgADuimAQFr/original)

> UI Design controls for prototype, desktop viewport, and design system

![Built-in design systems and Artis Standard preview](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/IRFTT6K0SykAAAAAQJAAAAgADuimAQFr/original)

> Built-in design systems and Artis Standard preview

![Registration prototype displayed on the canvas](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/PhOBSpMHDV4AAAAAQXAAAAgADuimAQFr/original)

> Registration prototype displayed on the canvas

![Artifact card showing v1 and Added to canvas](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/idcUQKXBJtUAAAAAQHAAAAgADuimAQFr/original)

> Artifact card showing v1 and Added to canvas

Export HTML or ZIP and check the unpacked page and assets. Demonstration interactions do not imply a connected business backend. See [UI Prototypes, Visuals, and Design Systems](../studio-ui-design/) for the other output types.

![HTML prototype options in Export Selection](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pH1tQKk_Kq8AAAAAQNAAAAgADuimAQFr/original)

> HTML prototype options in Export Selection

Continue with [creative consultation](../studio-creative/) or [multiple windows](../studio-collaboration/), or consult the [FAQ](../faq/).
