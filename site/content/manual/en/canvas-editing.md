# Edit and Arrange a Composition

The host integration defines the available canvas items and tools. The steps below describe Agent Studio; other integrated hosts use their exposed controls for the same select, edit, and review workflow.

## Select and Transform

Click an item to select it, then drag to move it. In Agent Studio, scale and rotation handles appear for supported item types and tool states. Multi-selection can transform selected items together. Check the selection bounds before dragging so nearby items are not included unintentionally.

In Agent Studio, selecting text, an image, or a frame shows type-specific floating controls. Numeric fields commit on confirmation or blur. Use the property panel to make precise changes to position, size, or content, then check the canvas.

## Interact with an HTML Card

Double-click an interactive HTML card to use its buttons, inputs, and links. Click an empty area of the canvas or choose Exit interaction to return to canvas editing. To change webpage content, select the work and open Edit work files from the floating toolbar, or ask the agent to edit it.

## Add and Organize Items

In Agent Studio, use the left toolbar to create text or a frame, or open **Add** to upload an image, video, or effect. Local images and video can also be dragged onto the canvas. Imports are placed near the drop point and selected; multiple files are offset to avoid exact overlap. Wait for assets to load before continuing to edit.

When an asset fails to load, Agent Studio shows an error state on the canvas item. Check the format, file, and network access, then retry or import it again as prompted.

## Item-Specific Controls

- **Text**: Set font, size, weight, alignment, color, and outline. Wait for a newly selected font to load before checking the final layout.
- **Frames**: Agent Studio supports switching between auto and free layout. Width and height can be edited in free layout; invalid dimensions are reverted to their previous values.
- **Images**: Select an image and use the crop tool to adjust its bounds before applying. Image expansion requires a media model that supports expansion; configure it in media settings before using the control.
- **Containers and groups**: Agent Studio shows child layers for a frame, group, or effect container. Collapse tree nodes, toggle visibility, or select a child. Runtime-generated child items cannot be selected directly.

If the expected control is missing, confirm the selected item supports the action and check whether its required service or model is available.

## Copy and Paste

In Agent Studio, copy and paste work when the canvas has focus; the same actions are also available from its context menu. While a text field is being edited, keyboard shortcuts apply to the text instead of the canvas. Pasting external files supports only resource types recognized by the product.

## Arrange Layout and Order

Alignment and distribution help arrange multiple items consistently; ordering controls which items appear in front. Agent Studio provides auto layout and a layers panel for supported selections. Check the selection before deleting, grouping, or making bulk changes.

In Agent Studio, right-click selected items to access actions such as copy, paste, group, ungroup, reorder, focus selection, and export. With multiple items selected, the floating toolbar provides grouping, alignment, distribution, and auto layout. Actions unsupported by the current selection are disabled or hidden.

## Next

See [Viewport, History, and Shortcuts](../canvas-viewport/) for zoom, undo, and redo, or [Scenes and Preview](../canvas-scenes/) for SceneArtis boundaries.

## Alternate Direct Editing and Agent Tasks

In Studio, use an image as the main visual and add separate text, frames, or other elements. Bitmap contents do not automatically become editable objects. Select and reference a target, state changes and constraints, then continue direct editing after execution.

![Generated poster artwork on the English canvas](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/cWnDTaEKoTAAAAAAQWAAAAgADuimAQFr/original)

> Generated poster artwork on the English canvas

A separate selection box identifies an independently editable text item. Selecting an image and entering Crop shows the grid, dimensions, and Crop action; check the area to retain before applying.

![Image crop grid, dimensions, and Crop action](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/FGBPRZqp0_8AAAAAQOAAAAgADuimAQFr/original)

> Image crop grid, dimensions, and Crop action

Layout edits and asset generation are separate operations. Cropping does not regenerate; expansion requires media capabilities. See the [tutorial](../studio-quickstart/) and [media reuse](../studio-media/).
