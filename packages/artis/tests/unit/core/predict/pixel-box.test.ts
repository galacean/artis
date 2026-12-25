import { it, expect, describe } from 'vitest';
import { ArtisItemType } from '../../../../src/core/item';
import { getPixelBoxBySchema, getPixelBoxBySchemas } from '../../../../src/core/predict';
import type { ItemSchema } from '../../../../src/core/types';

describe('core/predict - getPixelBoxBySchema', () => {
  it('非空节点按 position + size + scale 算盒', () => {
    const schema: ItemSchema = {
      id: 's1',
      type: ArtisItemType.SPRITE,
      name: 's1',
      property: { position: [100, 100], rotation: 0, scale: [2, 2], width: 50, height: 50 },
    };

    const box = getPixelBoxBySchema(schema);

    expect(box.isEmpty()).toBe(false);
  });

  it('空 GROUP 返回空盒', () => {
    const schema: ItemSchema = {
      id: 'g1',
      type: ArtisItemType.GROUP,
      name: 'g1',
      property: { children: [] },
    };

    expect(getPixelBoxBySchema(schema).isEmpty()).toBe(true);
  });

  it('GROUP 返回所有子元素包围盒的 union', () => {
    const childA: ItemSchema = {
      id: 'c1',
      type: ArtisItemType.SPRITE,
      name: 'c1',
      property: { position: [0, 0], rotation: 0, scale: [1, 1], width: 100, height: 100 },
    };
    const childB: ItemSchema = {
      id: 'c2',
      type: ArtisItemType.SPRITE,
      name: 'c2',
      property: { position: [200, 0], rotation: 0, scale: [1, 1], width: 100, height: 100 },
    };
    const group: ItemSchema = {
      id: 'g1',
      type: ArtisItemType.GROUP,
      name: 'g1',
      property: { children: ['c1', 'c2'] },
    };
    const schemaMap = new Map([childA, childB].map(schema => [schema.id!, schema]));

    const box = getPixelBoxBySchema(group, id => schemaMap.get(id));

    expect(box.min.x).toBe(-50);
    expect(box.min.y).toBe(-50);
    expect(box.max.x).toBe(250);
    expect(box.max.y).toBe(50);
  });

  it('GROUP 支持嵌套并防止循环引用', () => {
    const leaf: ItemSchema = {
      id: 'leaf',
      type: ArtisItemType.SPRITE,
      name: 'leaf',
      property: { position: [100, 100], rotation: 0, scale: [1, 1], width: 40, height: 20 },
    };
    const inner: ItemSchema = {
      id: 'inner',
      type: ArtisItemType.GROUP,
      name: 'inner',
      property: { children: ['outer', 'leaf'] },
    };
    const outer: ItemSchema = {
      id: 'outer',
      type: ArtisItemType.GROUP,
      name: 'outer',
      property: { children: ['inner'] },
    };
    const schemaMap = new Map([leaf, inner, outer].map(schema => [schema.id!, schema]));

    const box = getPixelBoxBySchema(outer, id => schemaMap.get(id));

    expect(box.min.x).toBe(80);
    expect(box.min.y).toBe(90);
    expect(box.max.x).toBe(120);
    expect(box.max.y).toBe(110);
  });

  it('text 高度缺省时取 lineHeight 算盒', () => {
    const schema: ItemSchema = {
      id: 't1',
      type: ArtisItemType.TEXT,
      name: 't1',
      property: {
        position: [0, 0],
        rotation: 0,
        scale: [1, 1],
        width: 100,
        text: 'x',
        fontSize: 20,
        fontFamily: 'sans',
        lineHeight: 30,
        color: [0, 0, 0, 1],
      },
    };

    expect(getPixelBoxBySchema(schema).isEmpty()).toBe(false);
  });

  it('effects 缺宽高时返回空盒', () => {
    const schema: ItemSchema = {
      id: 'e1',
      type: ArtisItemType.EFFECTS,
      name: 'e1',
      property: { position: [0, 0], rotation: 0, scale: [1, 1], effects: 'x' },
    };

    expect(getPixelBoxBySchema(schema).isEmpty()).toBe(true);
  });
});

describe('core/predict - getPixelBoxBySchemas', () => {
  it('非空节点按 position + size + scale 算盒', () => {
    const schemas: ItemSchema[] = [{
      id: 's1',
      type: ArtisItemType.SPRITE,
      name: 's1',
      property: { position: [100, 100], rotation: 0, scale: [2, 2], width: 50, height: 50 },
    }];

    const boxes = getPixelBoxBySchemas(schemas);

    expect(boxes.get('s1')?.isEmpty()).toBe(false);
  });

  it('GROUP 空节点 box = 本批子元素 box 的 union', () => {
    const schemas: ItemSchema[] = [
      { id: 'c1', type: ArtisItemType.SPRITE, name: 'c1', property: { position: [0, 0], rotation: 0, scale: [1, 1], width: 100, height: 100 } },
      { id: 'c2', type: ArtisItemType.SPRITE, name: 'c2', property: { position: [200, 0], rotation: 0, scale: [1, 1], width: 100, height: 100 } },
      { id: 'g1', type: ArtisItemType.GROUP, name: 'g1', property: { children: ['c1', 'c2'] } },
    ];

    const boxes = getPixelBoxBySchemas(schemas);
    const groupBox = boxes.get('g1')!;

    expect(groupBox.isEmpty()).toBe(false);
    // c1 and c2 should be separated along the x-axis, and the union should have a width much greater than the width of a single element (100).
    const width = groupBox.max.x - groupBox.min.x;

    expect(width).toBeGreaterThan(200);
  });

  it('GROUP 子元素不在本批时 box 为空', () => {
    const schemas: ItemSchema[] = [
      { id: 'g1', type: ArtisItemType.GROUP, name: 'g1', property: { children: ['missing'] } },
    ];

    const boxes = getPixelBoxBySchemas(schemas);

    expect(boxes.get('g1')?.isEmpty()).toBe(true);
  });

  it('支持 GROUP 嵌套：外层 box 含内层后代的 union', () => {
    const schemas: ItemSchema[] = [
      { id: 'leaf', type: ArtisItemType.SPRITE, name: 'leaf', property: { position: [300, 0], rotation: 0, scale: [1, 1], width: 50, height: 50 } },
      { id: 'inner', type: ArtisItemType.GROUP, name: 'inner', property: { children: ['leaf'] } },
      { id: 'outer', type: ArtisItemType.GROUP, name: 'outer', property: { children: ['inner'] } },
    ];

    const boxes = getPixelBoxBySchemas(schemas);
    const inner = boxes.get('inner')!;
    const outer = boxes.get('outer')!;

    expect(inner.isEmpty()).toBe(false);
    // outer contains inner (which contains only leaf), so their bounding boxes should be the same.
    expect(outer.min.x).toBe(inner.min.x);
    expect(outer.max.x).toBe(inner.max.x);
  });
});
