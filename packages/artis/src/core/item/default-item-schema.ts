import { ArtisItemType } from './types';
import { GeneratorType } from '../types/item-property';
import type { ItemSchema } from '../types/item-schema';
import { spec, ItemCreateType, FrameLayoutMode } from '../../shared';

/**
 * Create default element Schema based on Gizmo.
 * @param type Create a Gizmo of a type.
 * @param position Position in pixel coordinates.
 * @param id Item ID
 * @param textWidth Set the text width.
 * @returns By default, Schema; return undefined when not created.
 */
export function buildItemSchemaByCreateType (
  type: ItemCreateType,
  position: spec.vec2,
  id: string,
  textWidth?: number,
): ItemSchema | undefined {
  const pixelPosition: [number, number] = [position[0], position[1]];

  switch (type) {
    case ItemCreateType.RICH_TEXT: {
      const fontSize = 40;
      const lineHeight = Math.round(fontSize * 1.35);

      return {
        type: ArtisItemType.RICH_TEXT,
        id,
        name: '富文本',
        property: {
          position: pixelPosition,
          width: textWidth ?? 200,
          height: lineHeight,
          text: '输入文字',
          fontSize,
          fontFamily: 'sans-serif',
          lineHeight,
          color: [31, 31, 31, 1],
          textVerticalAlign: spec.TextVerticalAlign.top,
          textOverflow: spec.TextOverflow.visible,
          wrapEnabled: true,
          autoResize: textWidth === undefined ? spec.TextSizeMode.autoWidth : spec.TextSizeMode.autoHeight,
        },
      };
    }
    case ItemCreateType.TEXT: {
      // Match text-box height to line height to avoid extra vertical compensation during scaling.
      const lineHeight = 48;

      return {
        type: ArtisItemType.TEXT,
        id,
        name: '文本',
        property: {
          position: pixelPosition,
          width: textWidth ?? 300,
          height: lineHeight,
          text: '请输入文本',
          fontSize: 40,
          fontFamily: 'sans-serif',
          lineHeight,
          color: [0, 0, 0, 1] as [number, number, number, number],
        },
      };
    }
    case ItemCreateType.IMAGE_GENERATOR:
      return {
        type: ArtisItemType.GENERATOR,
        id,
        name: '图片生成器',
        property: {
          position: pixelPosition,
          width: 1024,
          height: 1024,
          generatorType: GeneratorType.IMAGE,
        },
      };
    case ItemCreateType.VIDEO_GENERATOR:
      return {
        type: ArtisItemType.GENERATOR,
        id,
        name: '视频生成器',
        property: {
          position: pixelPosition,
          width: 1024,
          height: 1024,
          generatorType: GeneratorType.VIDEO,
        },
      };
    case ItemCreateType.FRAME:
      return {
        type: ArtisItemType.FRAME,
        id,
        name: '画板',
        property: {
          position: pixelPosition,
          width: 1024,
          height: 1024,
          layoutMode: FrameLayoutMode.FREE,
          children: [],
        },
      };
    case ItemCreateType.NONE:
    default:
      return undefined;
  }
}
