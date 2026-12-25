import type { AssetImportCommandInput, SpriteItemProperty, SpriteItemSchema } from '@galacean/artis';
import { translate as t } from '../../shared/i18n';
import type { MediaImageOutput } from './media-operation';

export type ImageExpandImportInput = {
  source: SpriteItemSchema;
  generatedUrl: string;
  output: MediaImageOutput;
  margins: { left: number; top: number; right: number; bottom: number };
  generatedSize: { width: number; height: number };
  sourceItemId: string;
  taskId: string;
}

/** Map a completed media image into an Artis import command while preserving the source transform. */
export function buildImageExpandImportInput (input: ImageExpandImportInput): AssetImportCommandInput {
  const { source, output, generatedSize, margins } = input;
  const position = source.property.position ?? [0, 0];
  const scale = source.property.scale ?? [1, 1];
  const rotation = Array.isArray(source.property.rotation) ? source.property.rotation[2] : source.property.rotation ?? 0;
  // The provider may return a supported size (for example 1024×1024) that
  // differs from the requested expansion box (for example 2698×2252). Use
  // the actual raster dimensions for the sprite so the resource keeps its
  // aspect ratio instead of being stretched to the requested box.
  const generatedWidth = Number.isFinite(generatedSize.width) && generatedSize.width > 0 ? generatedSize.width : output.width;
  const generatedHeight = Number.isFinite(generatedSize.height) && generatedSize.height > 0 ? generatedSize.height : output.height;
  // position is the element center. The source center is offset from the
  // requested output center by the difference between opposite margins.
  const offsetX = (margins.left - margins.right) / 2;
  const offsetY = (margins.top - margins.bottom) / 2;
  const radians = rotation * Math.PI / 180;
  const scaledX = offsetX * scale[0];
  const scaledY = offsetY * scale[1];
  const nextPosition: [number, number] = [
    position[0] - scaledX * Math.cos(radians) + scaledY * Math.sin(radians),
    position[1] - scaledX * Math.sin(radians) - scaledY * Math.cos(radians),
  ];
  const { image: _image, colorAdjustment: sourceColorAdjustment, ...sourceProperty } = source.property;
  const property: Partial<Omit<SpriteItemProperty, 'image'>> = {
    ...sourceProperty,
    rotation: Array.isArray(source.property.rotation) ? source.property.rotation : [0, 0, source.property.rotation ?? 0],
    scale,
    width: generatedWidth,
    height: generatedHeight,
    position: nextPosition,
    ...(sourceColorAdjustment ? {
      colorAdjustment: {
        hue: sourceColorAdjustment.hue ?? 0,
        saturation: sourceColorAdjustment.saturation ?? 0,
        brightness: sourceColorAdjustment.brightness ?? 0,
        contrast: sourceColorAdjustment.contrast ?? 0,
      },
    } : {}),
    sizeMode: 'fixed' as const,
  };
  const schema: Extract<AssetImportCommandInput, { kind: 'image' }>['schema'] = {
    name: t('canvas:canvasMediaOutputAdapter.expandImage', { value1: source.name ?? t('canvas:canvasExportDialog.picture') }),
    parentId: source.parentId,
    extension: {
      ...(source.extension ?? {}),
      media: {
        source: 'expand',
        operation: 'outpaint',
        sourceItemId: input.sourceItemId,
        taskId: input.taskId,
        margins: input.margins,
        generatedSize: input.generatedSize,
      },
    },
    property,
  };

  return {
    kind: 'image',
    source: { type: 'url', url: input.generatedUrl },
    placement: { mode: 'preserve' },
    select: true,
    schema,
  };
}
