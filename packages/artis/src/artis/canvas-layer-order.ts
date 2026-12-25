/**
 * Artis canvas DOM hierarchy contract.
 */
export const ARTIS_CANVAS_LAYER_Z_INDEX = {
  gesture: 1,
  htmlCard: 2,
} as const;

/**
 * @internal
 * The DOM nodes collection used to assemble the Artis canvas layer.
 */
export type ArtisCanvasLayers = {
  gesture: HTMLElement;
  htmlCard: HTMLElement;
}

/**
 * @internal
 * Apply the Artis canvas hierarchy and name layers for debugging and integration testing purposes.
 * @param layers The sorted Gizmo interaction layer and the HTML card layer.
 */
export function applyArtisCanvasLayerOrder ({ gesture, htmlCard }: ArtisCanvasLayers): void {
  gesture.dataset.artisCanvasLayer = 'gesture';
  gesture.style.zIndex = `${ARTIS_CANVAS_LAYER_Z_INDEX.gesture}`;
  htmlCard.dataset.artisCanvasLayer = 'html-card';
  htmlCard.style.zIndex = `${ARTIS_CANVAS_LAYER_Z_INDEX.htmlCard}`;
}
