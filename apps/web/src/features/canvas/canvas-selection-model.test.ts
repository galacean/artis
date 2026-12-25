/**
 * canvas-selection-model pure-function unit tests
 */
import { describe, it, expect } from 'vitest';
import { ArtisItemType, ShapeItem, PenItem } from '@galacean/artis';
import type { ItemSchema } from '@galacean/artis';
import {
  classifySelection,
  canGroup,
  hasGenerationInfo,
  getCreativeInfo,
  getElementToolbarVisibility,
  getGroupToolbarVisibility,
  supportsCanvasLayersPanel,
  isPointInSelectionBounds,
  shouldKeepContextSelection,
  resolveContextSelectionAction,
} from './canvas-selection-model';

function makeSprite (id: string, ext?: Record<string, unknown>): ItemSchema {
  return { type: ArtisItemType.SPRITE, id, property: { position: [0, 0] }, extension: ext };
}
function makeVideo (id: string): ItemSchema {
  return { type: ArtisItemType.VIDEO, id, property: { position: [0, 0] } };
}
function makeText (id: string): ItemSchema {
  return { type: ArtisItemType.TEXT, id, property: { position: [0, 0], width: 100, text: 'hi', fontSize: 14, fontFamily: 'sans', lineHeight: 20, color: [0, 0, 0, 1] } };
}
function makeGroup (id: string, children: string[], ext?: Record<string, unknown>): ItemSchema {
  return { type: ArtisItemType.GROUP, id, property: { children, position: [0, 0] }, extension: ext };
}
function makeEffect (id: string): ItemSchema {
  return { type: ArtisItemType.EFFECTS, id, property: {} } as ItemSchema;
}
function makeFrame (id: string): ItemSchema {
  return { type: ArtisItemType.FRAME, id, property: { position: [0, 0], width: 100, height: 100, children: [] } };
}

describe('classifySelection', () => {
  it('空数组返回 empty', () => {
    expect(classifySelection([])).toBe('empty');
  });
  it('单个图片返回 single-image', () => {
    expect(classifySelection([makeSprite('a')])).toBe('single-image');
  });
  it('单个视频返回 single-video', () => {
    expect(classifySelection([makeVideo('a')])).toBe('single-video');
  });
  it('单个文字返回 single-text', () => {
    expect(classifySelection([makeText('a')])).toBe('single-text');
  });
  it('单个动效返回 single-effect', () => {
    expect(classifySelection([makeEffect('a')])).toBe('single-effect');
  });
  it('单个编组返回 single-group', () => {
    const group = makeGroup('g', ['a']);

    expect(classifySelection([group])).toBe('single-group');
  });
  it('多个同类型叶元素返回 multi-groupable', () => {
    expect(classifySelection([makeSprite('a'), makeSprite('b')])).toBe('multi-groupable');
  });
  it('图片与视频混合可编组，返回 multi-groupable', () => {
    expect(classifySelection([makeSprite('a'), makeVideo('b')])).toBe('multi-groupable');
  });
  it('造型与钢笔路径可与其他叶元素编组', () => {
    const shape = new ShapeItem({ id: 'shape', name: 'Shape' }).toSchema();
    const pen = new PenItem({ id: 'pen', name: 'Pen' }).toSchema();

    expect(classifySelection([shape, pen])).toBe('multi-groupable');
    expect(canGroup([shape, pen, makeSprite('image')])).toBe(true);
  });
  it('画板与叶元素混合返回 multi-mixed', () => {
    expect(classifySelection([makeFrame('a'), makeSprite('b')])).toBe('multi-mixed');
  });
  it('叶元素 + 既有编组返回 multi-groupable', () => {
    expect(classifySelection([makeSprite('a'), makeSprite('b'), makeGroup('g', ['c', 'd'])])).toBe('multi-groupable');
  });
  it('单个画板返回 single-frame', () => {
    expect(classifySelection([makeFrame('a')])).toBe('single-frame');
  });
});

describe('supportsCanvasLayersPanel', () => {
  it('支持动效、编组和画板', () => {
    expect(supportsCanvasLayersPanel(makeEffect('effect'))).toBe(true);
    expect(supportsCanvasLayersPanel(makeGroup('group', ['child']))).toBe(true);
    expect(supportsCanvasLayersPanel(makeFrame('frame'))).toBe(true);
  });
  it('叶元素和空选区不支持', () => {
    expect(supportsCanvasLayersPanel(makeSprite('image'))).toBe(false);
    expect(supportsCanvasLayersPanel(undefined)).toBe(false);
  });
});

describe('geometry selection flows', () => {
  it.each([
    ['single-shape', new ShapeItem({ id: 'shape', name: 'Shape' }).toSchema()],
    ['single-pen', new PenItem({ id: 'pen', name: 'Pen' }).toSchema()],
  ] as const)('%s 使用叶元素工具栏，并保留右键导出', (expectedCategory, schema) => {
    const category = classifySelection([schema]);

    expect(category).toBe(expectedCategory);
    expect(getElementToolbarVisibility(category, schema)).toEqual({
      info: false,
      download: true,
      addToChat: true,
      textControls: false,
      frameControls: false,
      layersPanel: false,
    });
    expect(getGroupToolbarVisibility(category, [schema])).toMatchObject({
      download: true,
      group: false,
      ungroup: false,
      align: false,
      distribute: false,
      smartLayout: false,
      addToChat: false,
      layersPanel: false,
    });
    expect(supportsCanvasLayersPanel(schema)).toBe(false);
  });
});

describe('canGroup', () => {
  it('单个元素不可编组', () => {
    expect(canGroup([makeSprite('a')])).toBe(false);
  });
  it('多个同类型可编组', () => {
    expect(canGroup([makeSprite('a'), makeSprite('b'), makeSprite('c')])).toBe(true);
  });
  it('视频可与其它叶类型混编', () => {
    expect(canGroup([makeSprite('a'), makeVideo('b')])).toBe(true);
  });
  it('视频与多种叶类型混编可编组', () => {
    expect(canGroup([makeSprite('a'), makeVideo('b'), makeText('c')])).toBe(true);
  });
  it('视频皆同类型可编组', () => {
    expect(canGroup([makeVideo('a'), makeVideo('b')])).toBe(true);
  });
  it('图片+文字+动效可编组', () => {
    expect(canGroup([makeSprite('a'), makeText('b'), makeEffect('c')])).toBe(true);
  });
  it('叶元素 + 既有编组可编组（既有 Group 作为嵌套子组）', () => {
    expect(canGroup([makeSprite('a'), makeSprite('b'), makeGroup('g', ['c', 'd'])])).toBe(true);
  });
  it('多个既有编组可编组（套娃成新组）', () => {
    expect(canGroup([makeGroup('g1', ['a']), makeGroup('g2', ['b'])])).toBe(true);
  });
  it('混合画板不可编组', () => {
    expect(canGroup([makeSprite('a'), makeSprite('b'), makeFrame('f')])).toBe(false);
    expect(canGroup([makeSprite('a'), makeGroup('g', ['b'])])).toBe(true);
  });
});

describe('getCreativeInfo', () => {
  it('无 extension 返回空对象', () => {
    const info = getCreativeInfo(makeSprite('a'));

    expect(info.prompt).toBeUndefined();
  });
  it('提取 prompt', () => {
    const info = getCreativeInfo(makeSprite('a', { creative: { extInfo: { customOutput: { prompt: 'a cat', model: 'model-1' } } } }));

    expect(info.prompt).toBe('a cat');
    expect(info.model).toBe('model-1');
  });
  it('提取 ratio', () => {
    const info = getCreativeInfo(makeSprite('a', { ratio: '16:9' }));

    expect(info.ratio).toBe('16:9');
  });
});

describe('hasGenerationInfo', () => {
  it('无 extension 返回 false', () => {
    expect(hasGenerationInfo(makeSprite('a'))).toBe(false);
  });
  it('有 prompt 返回 true', () => {
    expect(hasGenerationInfo(makeSprite('a', { creative: { extInfo: { customOutput: { prompt: 'cat' } } } }))).toBe(true);
  });
});

describe('getElementToolbarVisibility', () => {
  it('图片显示全部按钮', () => {
    const vis = getElementToolbarVisibility('single-image', makeSprite('a'));

    expect(vis.download).toBe(true);
    expect(vis.addToChat).toBe(true);
  });
  it('图片无生成信息时不显示 info', () => {
    const vis = getElementToolbarVisibility('single-image', makeSprite('a'));

    expect(vis.info).toBe(false);
  });
  it('图片有生成信息时显示 info', () => {
    const vis = getElementToolbarVisibility('single-image', makeSprite('a', { creative: { extInfo: { customOutput: { prompt: 'cat' } } } }));

    expect(vis.info).toBe(true);
  });
  it('画板显示画板专用控件', () => {
    const vis = getElementToolbarVisibility('single-frame', makeFrame('a'));

    expect(vis.frameControls).toBe(true);
    expect(vis.textControls).toBe(false);
    expect(vis.layersPanel).toBe(true);
  });
  it('动效显示层级面板开关', () => {
    const vis = getElementToolbarVisibility('single-effect', makeEffect('a'));

    expect(vis.layersPanel).toBe(true);
  });
});

describe('getGroupToolbarVisibility', () => {
  it('普通编组显示解组和下载', () => {
    const vis = getGroupToolbarVisibility('single-group', [makeGroup('g', ['a'])]);

    expect(vis.ungroup).toBe(true);
    expect(vis.download).toBe(true);
    expect(vis.group).toBe(false);
    expect(vis.layersPanel).toBe(true);
    expect(vis.addToChat).toBe(true);
  });
  it('单个元素在右键菜单中显示下载', () => {
    const vis = getGroupToolbarVisibility('single-image', [makeSprite('a')]);

    expect(vis.download).toBe(true);
    expect(vis.group).toBe(false);
    expect(vis.ungroup).toBe(false);
  });
  it('可编组多选显示编组和对齐', () => {
    const vis = getGroupToolbarVisibility('multi-groupable', [makeSprite('a'), makeSprite('b'), makeSprite('c')]);

    expect(vis.group).toBe(true);
    expect(vis.align).toBe(true);
    expect(vis.distribute).toBe(true);
    expect(vis.distributeDisabled).toBe(false);
  });
  it('两个元素分布禁用', () => {
    const vis = getGroupToolbarVisibility('multi-groupable', [makeSprite('a'), makeSprite('b')]);

    expect(vis.distributeDisabled).toBe(true);
  });
  it('混合多选只有添加到对话', () => {
    const vis = getGroupToolbarVisibility('multi-mixed', [makeFrame('a'), makeSprite('b')]);

    expect(vis.addToChat).toBe(true);
    expect(vis.group).toBe(false);
    expect(vis.download).toBe(false);
  });
});

describe('resolveContextSelectionAction', () => {
  it('编组子元素命中时保持编组选中', () => {
    expect(resolveContextSelectionAction(['child'], ['group'], true)).toEqual({ type: 'keep' });
  });
  it('未选元素命中时切换到命中元素', () => {
    expect(resolveContextSelectionAction(['item'], ['group'], false)).toEqual({ type: 'select', itemId: 'item' });
  });
  it('空白处有选区时清空选区', () => {
    expect(resolveContextSelectionAction([], ['group'], false)).toEqual({ type: 'clear' });
  });
  it('空白处无选区时保持空选区', () => {
    expect(resolveContextSelectionAction([], [], false)).toEqual({ type: 'keep' });
  });
});

describe('isPointInSelectionBounds', () => {
  const bounds = { min: { x: 10, y: 20 }, max: { x: 30, y: 40 } };

  it('包围盒内及边界上的点命中', () => {
    expect(isPointInSelectionBounds(20, 30, bounds)).toBe(true);
    expect(isPointInSelectionBounds(10, 40, bounds)).toBe(true);
  });
  it('包围盒外或无效包围盒不命中', () => {
    expect(isPointInSelectionBounds(9, 30, bounds)).toBe(false);
    expect(isPointInSelectionBounds(20, 30)).toBe(false);
    expect(isPointInSelectionBounds(20, 30, { min: { x: Number.NaN, y: 0 }, max: { x: 1, y: 1 } })).toBe(false);
  });
});

describe('shouldKeepContextSelection', () => {
  it('多选状态下在选区包围盒内保留整个选区', () => {
    expect(shouldKeepContextSelection(['a', 'b'], 20, 30, {
      min: { x: 10, y: 20 },
      max: { x: 30, y: 40 },
    })).toBe(true);
  });
  it('没有选区或右键位于选区包围盒外时不保留选区', () => {
    const bounds = { min: { x: 10, y: 20 }, max: { x: 30, y: 40 } };

    expect(shouldKeepContextSelection([], 20, 30, bounds)).toBe(false);
    expect(shouldKeepContextSelection(['a', 'b'], 9, 30, bounds)).toBe(false);
  });
});
