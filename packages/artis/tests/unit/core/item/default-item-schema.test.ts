import { it, expect, describe } from 'vitest';
import { ItemCreateType } from '../../../../src/shared/gizmo';
import { spec } from '../../../../src/shared';
import { buildItemSchemaByCreateType } from '../../../../src/core/item/default-item-schema';

describe('buildItemSchemaByCreateType', () => {
  it('keeps the legacy default text width for click creation', () => {
    const schema = buildItemSchemaByCreateType(ItemCreateType.TEXT, [10, 20], 'text-id');

    expect(schema).toMatchObject({
      id: 'text-id',
      property: {
        position: [10, 20],
        width: 300,
      },
    });
  });

  it('uses the fixed width produced by text drag creation', () => {
    const schema = buildItemSchemaByCreateType(ItemCreateType.TEXT, [40, 50], 'text-id', 180);

    expect(schema).toMatchObject({
      id: 'text-id',
      property: {
        position: [40, 50],
        width: 180,
      },
    });
  });

  it('keeps text box height equal to lineHeight so resize does not jump', () => {
    const schema = buildItemSchemaByCreateType(ItemCreateType.TEXT, [10, 20], 'text-id');

    const property = schema?.property as { height?: number; lineHeight?: number };

    // The layout.height must be equal to lineHeight multiplied by lineCount (where lineCount is 1 for a single line).
    // Otherwise ResizeSelection compensates scale.y by heightPropertyScalar, causing font-size/text-box-height jumps.
    expect(property.height).toBe(property.lineHeight);
  });

  it.each([
    { dragWidth: undefined, width: 200, autoResize: spec.TextSizeMode.autoWidth },
    { dragWidth: 180, width: 180, autoResize: spec.TextSizeMode.autoHeight },
  ])('applies the Gizmo2D rich text defaults with width $width', ({ dragWidth, width, autoResize }) => {
    const schema = buildItemSchemaByCreateType(ItemCreateType.RICH_TEXT, [10, 20], 'rich-text-id', dragWidth);

    expect(schema).toMatchObject({
      id: 'rich-text-id',
      type: 'richtext',
      property: {
        position: [10, 20],
        width,
        height: 54,
        text: '输入文字',
        fontSize: 40,
        fontFamily: 'sans-serif',
        lineHeight: 54,
        color: [31, 31, 31, 1],
        textVerticalAlign: spec.TextVerticalAlign.top,
        textOverflow: spec.TextOverflow.visible,
        wrapEnabled: true,
        autoResize,
      },
    });
  });
});
