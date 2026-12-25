# Scenes and Preview

Scene and animation preview are SceneArtis capabilities, not general tools of the Artis business-item mode. Use the workflow below when the host integrates SceneArtis and exposes its scene controls.

## Artis and SceneArtis

The regular Artis mode centers on business items for direct composition editing. SceneArtis works with Galacean Effects scenes and can support workflows such as switching scenes, viewing multiple viewport sizes, and previewing animation.

## Check Before You Begin

- Does the current product use SceneArtis mode?
- Does it provide controls for switching scenes or viewport sizes?
- Are playback, pause, or preview controls available?
- Can you continue editing while preview is active?

## Review the Preview

After entering preview, confirm the active scene, viewport size, and playback state. Check that the animation completes, items are not clipped, and layouts remain correct across viewport variants. If content does not change after switching scenes, wait for the switch to complete and inspect the view again.

If these controls are absent, the host has not integrated or exposed SceneArtis controls; this does not indicate a canvas failure. Scene file formats and integration belong in developer documentation; see the API and integration guides.

## If Your Product Provides These Controls

1. Choose a scene from the host's scene list.
2. Select the canvas size or view you want to inspect.
3. Use playback controls to review animation and observe item or timeline changes.
4. Stop preview before editing. If editing is disabled during playback, switch back to edit mode as prompted.

Save current edits before switching scenes or sizes. The host product defines scene-state persistence and switching behavior.
