# Media Generation and Reuse

Agent Studio uses independently configured media providers and models for images, video, and audio. Available actions depend on the service and model; chat and media models do not replace one another.

## Describe the Task to the General Agent

Enable Media Generation under Settings → Plugins, then configure a media provider. Specify the purpose, style, dimensions, reference images or duration in ordinary chat. Disabling the plugin removes standalone generation and regeneration. Saved assets stay accessible. UI Design may still incur image generation charges.

For images, you can discuss direction and use [consultation and confirmation](../studio-creative/) before generating. Current structured consultation covers images and UI; video/audio do not necessarily offer the same confirmation-card workflow.

If an action is unavailable or rejected, check provider, output type, and model in media settings. Reference-image, mask, and expansion support vary; image generation alone does not imply every editing capability.

## Preview and Regenerate

Completed asset cards show type, name, size, and result. Inspect or play the content before reuse. Video and audio have playback controls. Missing provider information does not mean zero usage or successful execution.

Regenerate creates a new task and may consume more service quota. It does not replace assets already used on the canvas. Use a supported source-replacement action or add the new asset and adjust the composition.

![Generated image result card and follow-up actions](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/sXeGS528tVMAAAAAQZAAAAgADuimAQFr/original)

> Generated image result card and follow-up actions

## Add Assets to the Canvas

Drag image/video results onto the canvas, or import supported local files from the add controls. The drop position places the new element; multiple files are offset nearby. Inspect the resulting selection and content.

Audio can be played and viewed as a project asset but cannot be dropped like images/video. Distinguish adding an element from replacing its source. A chat attachment is context, not automatic canvas insertion.

## Crop and Expand

Select an image, open Crop, adjust the region, and apply. Cropping changes its displayed canvas region rather than generating another image.

Expansion requires a compatible image model. Select the image, adjust the target region, and check the size and model before choosing **Expansion margin**. Follow its progress and inspect the imported image. After stopping, inspect task and image state. **Retry Import** restores insertion of an existing generated result.

![Image crop grid, dimensions, and Crop action](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/FGBPRZqp0_8AAAAAQOAAAAgADuimAQFr/original)

> Image crop grid, dimensions, and Crop action

The crop editor exposes width, height, aspect ratio, and a visible rectangle. Review the retained area before pressing **Crop**.

![Image expansion bounds with generation in progress](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/XdjmTYuUpqsAAAAAQPAAAAgADuimAQFr/original)

> Image expansion bounds with generation in progress

The progress state displays **Stop** and a progress bar. Check the imported image after generation completes.

Generation is external work. Canvas undo affects supported editing history and does not retract accepted requests or billing. Returned dimensions, aspect ratio, and format determine the actual output.

## Animation and Chat Attachments

Canvas images can play GIFs, while static screenshots and image exports do not retain animation. Video-to-GIF export is a separate feature.

Attach up to eight files in a message. For visual references, check that the agent supports the image format and vision input. A still frame can help when discussing animation. See [chat attachments](../studio-chat/).

## When a Result Is Unavailable

Check by stage: service/model before generation; error and acceptance state after task failure; asset type, accessibility, and canvas locks for failed drops; and whether generation already succeeded before retrying import. Avoid duplicate paid requests while configuration or task state is unclear. See the [FAQ](../faq/) and [delivery](../studio-delivery/).

[Plugins, slides and custom Skills](../studio-plugins/)
