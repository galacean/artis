/**
 * Internal contract for Web media tools.
 *
 * Initially materialize only single-image results; retain the layer-set shape so later multilayer tools do not
 * scatter provider single-file response handling across UI components.
 */
export type MediaOperation = 'image-edit' | 'outpaint' | 'upscale' | 'cutout' | 'layer-separate'

export type MediaImageOutput = {
  kind: 'image';
  assetPath: string;
  width: number;
  height: number;
}

export type MediaLayerSetOutput = {
  kind: 'layer-set';
  canvas: { width: number; height: number };
  layers: {
    kind: 'image' | 'text';
    assetPath?: string;
    bbox: [number, number, number, number];
    zIndex?: number;
    role?: string;
    text?: Record<string, unknown>;
  }[];
}

export type MediaOutput = MediaImageOutput | MediaLayerSetOutput
