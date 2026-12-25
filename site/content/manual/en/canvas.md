# Canvas Concepts and Modes

Artis provides an interactive browser canvas for creative products. Use it to arrange items and review edits. Agent Studio provides the controls described in this manual; integrated hosts define their own toolbars, property panels, save controls, and export options. Identify the mode and tools exposed by your product before following [Edit and Arrange a Composition](../canvas-editing/).

## Canvas, Viewport, and Items

- **Canvas**: The area where creative content is arranged and edited.
- **Viewport**: Which part of the canvas is visible and at what scale; zooming and panning change the view.
- **Items**: Editable objects such as text, images, video, effects, and containers. Available types and properties depend on the mode and host product.

## Common Item Types

- **Text**: Titles, descriptions, and other copy. Agent Studio provides font, size, weight, alignment, color, and outline controls; integrated hosts define their own text properties.
- **Images and video**: Independent canvas items that can be positioned. Agent Studio supports image cropping and exports supported canvas items; integrated hosts define their own import, editing, and export scope.
- **Frames, groups, and cards**: Organize items or hold artifacts such as prototypes and design systems. Some actions appear only in a context menu.
- **Effects**: Galacean Effects content with preview and export behavior distinct from static images. Agent Studio previews effects and exports a single effect as JSON.

After selecting an item, the toolbar changes based on its type and the selection count. If an action is unavailable in Agent Studio, check that the canvas is ready, the selection supports the action, and an agent is not applying a proposal.

## GIF Images

Artis image resources support GIF decoding and playback on the canvas while remaining image items for layout. Playback follows frame delays and loop metadata. Static screenshots and PNG, JPEG, or WebP exports do not preserve animation. You can attach files in Studio chat. Whether the agent can read them depends on its file and vision capabilities. See [attachments and canvas references](../studio-chat/).

## Artis and SceneArtis

- **Artis** works with business item data and suits editing experiences such as posters, whiteboards, cards, and asset compositions.
- **SceneArtis** works with Galacean Effects scene data and can support multiple scenes, viewport sizes, and animation previews.

Artis and SceneArtis are separate canvas modes. An integrated product selects its mode and exposed tools during integration. SceneArtis scene and animation features are not general controls of the Artis business-item mode.

| Content type | Mode | Confirm |
| --- | --- | --- |
| A composition made from text, images, and business items | Artis | The host exposes the item types and editing properties you need |
| An existing Galacean Effects scene | SceneArtis | Scene, viewport, and playback controls are available |

This table explains the modes; it does not mean users can switch runtime modes in every host.

## Galacean Effects and Artis

Galacean Effects provides the underlying real-time rendering and scene runtime. Artis builds creator-facing item editing, selection, viewport, and history capabilities on top. Creators edit through the host product UI. For scene data or integration details, see the [developer reference](../canvas-agent/) and API documentation.

![Canvas runtime layers](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/L0n1QZmxf9kAAAAAQCAAAAgADuimAQFr/original)

> Canvas runtime layers

## Using the Canvas in Agent Studio

The Agent Studio canvas sits beside the agent conversation in a project workspace. Once the canvas is ready:

1. Use **Select** on the left toolbar to choose an item; switch to **Hand** to move the viewport.
2. Use the left tools to create a frame or text, or open **Add** to upload an image, video, or effect.
3. Select an item to use its floating toolbar or context menu for editing, grouping, ordering, adding it to chat, or exporting it.
4. Use the canvas controls to undo, redo, zoom, fit the canvas, focus the selection or run auto layout.

Some actions appear only for specific items or selections. The canvas is temporarily locked while an agent applies a proposal; wait for it to finish and inspect the result before continuing.

## Read Next

- [Edit and Arrange a Composition](../canvas-editing/)
- [Viewport, History, and Shortcuts](../canvas-viewport/)
- [Scenes and Preview](../canvas-scenes/)
