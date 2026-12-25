/**
 * Tests for `ArtisItem.toSchema()` method.
 *
 * Create a real instance (not a mock), and verify the contract of toSchema one element at a time.
 *  - The type label is correct (ArtisItemType enum value).
 *  - Transmit the top-level `id` and `name`.
 *  - withParent: false omits parentId; true includes parentId when a parent exists.
 *  - extension: empty → no field; non-empty → field exists and equals getAllExtension
 *  - property: fields match each *ItemSchema; Sprite uses width/height rather than size.
 *  - Output JSON-serializable (export scenario does not throw errors)
 * Use real instances to cover serialization boundaries so stubs cannot hide inconsistent model fields.
 */
import { it, expect, describe } from 'vitest';
import {
  CardItem,
  TextItem,
  FrameItem,
  GroupItem,
  VideoItem,
  SpriteItem,
  EffectsItem,
  ArtisItemType,
  GeneratorItem,
  ShapeItem,
  PenItem,
} from '../../../../src/core/item';
import { spec, FrameLayoutMode } from '../../../../src/shared';
import { GeneratorType } from '../../../../src/core/types';

const base = { id: 'el-1', name: 'el-name', isCoreEditable: false };
const baseWithParent = { ...base, parentId: 'parent-1' };

describe('PenItem fill persistence', () => {
  it('新路径默认白色，显式无填充在序列化和克隆后仍保留', () => {
    const pen = new PenItem(base);

    expect(pen.toSchema().property.fill).toEqual([255, 255, 255, 1]);
    const transparent = new PenItem({ ...base, property: { fill: null } });

    expect(transparent.clone().property.fill).toBeNull();
    expect(transparent.toSchema().property.fill).toBeNull();
  });
});

/** Construct an instance that covers all element types and includes non-default base metadata. */
function createReversibleItems () {
  const metadata = {
    ...baseWithParent,
    duration: 42,
    delay: 3,
    endBehavior: spec.EndBehavior.destroy,
    visible: false,
    isLocked: true,
    extension: { nested: { value: 1 } },
  };

  return [
    new SpriteItem({ ...metadata, property: { image: 'a.png', position: [1, 2] } }),
    new TextItem({ ...metadata, property: { text: 'text', position: [1, 2] } }),
    new VideoItem({ ...metadata, property: { video: 'a.mp4', position: [1, 2] } }),
    new GroupItem({ ...metadata, children: ['child'], property: { position: [1, 2], children: ['child'] } }),
    new GeneratorItem({ ...metadata, property: { generatorType: GeneratorType.IMAGE, position: [1, 2] } }),
    new EffectsItem({ ...metadata, property: { effects: 'a.json', position: [1, 2] } }),
    new FrameItem({ ...metadata, children: ['child'], property: { position: [1, 2], children: ['child'] } }),
    new CardItem({ ...metadata, property: { cardType: 'banner', position: [1, 2] } }),
    new ShapeItem({ ...metadata, property: { shape: { type: 'ellipse' }, position: [1, 2] } }),
    new PenItem({ ...metadata, property: { fill: null, position: [1, 2] } }),
  ];
}

describe('SpriteItem.toSchema', () => {
  it('type/id/name 透传', () => {
    const s = new SpriteItem(base).toSchema();

    expect(s.type).toBe(ArtisItemType.SPRITE);
    expect(s.id).toBe('el-1');
    expect(s.name).toBe('el-name');
    expect(s.parentId).toBeUndefined();
  });

  it('withParent=false 不带 parentId，true 带 parentId', () => {
    const item = new SpriteItem(baseWithParent);

    expect(item.toSchema(false).parentId).toBeUndefined();
    expect(item.toSchema(true).parentId).toBe('parent-1');
  });

  it('property 直接用 width/height，不残留旧 size 字段', () => {
    const item = new SpriteItem({ ...base, property: { image: 'a.png', width: 100, height: 80 } });
    const p = item.toSchema().property;

    expect(p.width).toBe(100);
    expect(p.height).toBe(80);
    expect(p.image).toBe('a.png');
    expect((p as unknown as Record<string, unknown>).size).toBeUndefined();
  });

  it('extension 空时不出现字段；有值时透传', () => {
    const item = new SpriteItem(base);

    expect(item.toSchema().extension).toBeUndefined();
    item.setExtensions({ foo: 1 });
    expect(item.toSchema().extension).toEqual({ foo: 1 });
  });
});

describe('TextItem.toSchema', () => {
  it('type 与基础字段', () => {
    const s = new TextItem(base).toSchema();

    expect(s.type).toBe(ArtisItemType.TEXT);
    expect(s.id).toBe('el-1');
    expect(s.parentId).toBeUndefined();
  });

  it('withParent 开关', () => {
    const item = new TextItem(baseWithParent);

    expect(item.toSchema().parentId).toBeUndefined();
    expect(item.toSchema(true).parentId).toBe('parent-1');
  });

  it('property 含文本字段', () => {
    const item = new TextItem({ ...base, property: { text: 'hi', fontSize: 24, fontFamily: 'Arial', lineHeight: 1.2, color: [0, 0, 0, 1] } });
    const p = item.toSchema().property;

    expect(p.text).toBe('hi');
    expect(p.fontSize).toBe(24);
    expect(p.color).toEqual([0, 0, 0, 1]);
  });

  it('extension 透传', () => {
    const item = new TextItem(base);

    item.setExtensions({ k: 'v' });
    expect(item.toSchema().extension).toEqual({ k: 'v' });
  });
});

describe('VideoItem.toSchema', () => {
  it('type 与基础字段', () => {
    const s = new VideoItem(base).toSchema();

    expect(s.type).toBe(ArtisItemType.VIDEO);
    expect(s.id).toBe('el-1');
  });

  it('withParent 开关', () => {
    const item = new VideoItem(baseWithParent);

    expect(item.toSchema().parentId).toBeUndefined();
    expect(item.toSchema(true).parentId).toBe('parent-1');
  });

  it('property 含视频字段', () => {
    const item = new VideoItem({ ...base, property: { video: 'x.mp4', muted: true, volume: 0.5 } });
    const p = item.toSchema().property;

    expect(p.video).toBe('x.mp4');
    expect(p.muted).toBe(true);
    expect(p.volume).toBe(0.5);
  });
});

describe('GroupItem.toSchema', () => {
  it('type 为 group，property.children 携带子元素列表', () => {
    const item = new GroupItem({ ...base, children: ['c1', 'c2'] });
    const s = item.toSchema();

    expect(s.type).toBe(ArtisItemType.GROUP);
    expect(s.property.children).toEqual(['c1', 'c2']);
  });

  it('withParent 开关', () => {
    const item = new GroupItem(baseWithParent);

    expect(item.toSchema().parentId).toBeUndefined();
    expect(item.toSchema(true).parentId).toBe('parent-1');
  });
});

describe('GeneratorItem.toSchema', () => {
  it('type 与 generatorType', () => {
    const item = new GeneratorItem({ ...base, property: { generatorType: GeneratorType.IMAGE } });
    const s = item.toSchema();

    expect(s.type).toBe(ArtisItemType.GENERATOR);
    expect(s.property.generatorType).toBe(GeneratorType.IMAGE);
  });

  it('withParent 开关', () => {
    const item = new GeneratorItem(baseWithParent);

    expect(item.toSchema().parentId).toBeUndefined();
    expect(item.toSchema(true).parentId).toBe('parent-1');
  });
});

describe('GeneratorItem.toSpriteSchema / toVideoSchema · 转换改名', () => {
  // Converted real item names must no longer match generator-name recognition rules.
  it('图片生成器 → toSpriteSchema 的 name 去"生成器"后缀(→ "图片")', () => {
    const item = new GeneratorItem({ ...base, name: '图片生成器', property: { generatorType: GeneratorType.IMAGE } });

    expect(item.toSpriteSchema('img.png').name).toBe('图片');
  });

  it('视频生成器 → toVideoSchema 的 name 去"生成器"后缀(→ "视频")', () => {
    const item = new GeneratorItem({ ...base, name: '视频生成器', property: { generatorType: GeneratorType.VIDEO } });

    expect(item.toVideoSchema('v.mp4').name).toBe('视频');
  });

  it('name 不含"生成器"时转换名不变', () => {
    const item = new GeneratorItem({ ...base, name: 'custom', property: { generatorType: GeneratorType.IMAGE } });

    expect(item.toSpriteSchema('img.png').name).toBe('custom');
  });

  it('toSchema 仍保留原名(生成器占位语义不变,仅转换时改名)', () => {
    const item = new GeneratorItem({ ...base, name: '图片生成器', property: { generatorType: GeneratorType.IMAGE } });

    expect(item.toSchema().name).toBe('图片生成器');
  });

});

describe('EffectsItem.toSchema', () => {
  it('即使传入可编辑标记，特效及其克隆仍只读', () => {
    const item = new EffectsItem({ ...base, isCoreEditable: true, property: { effects: 'e.json' } });

    expect(item.isCoreEditable).toBe(false);
    expect(item.toSchema().isCoreEditable).toBe(false);
    expect(item.clone().toSchema().isCoreEditable).toBe(false);
  });

  it('type 与 effects 资源', () => {
    const item = new EffectsItem({ ...base, property: { effects: 'e.json' } });
    const s = item.toSchema();

    expect(s.type).toBe(ArtisItemType.EFFECTS);
    expect(s.property.effects).toBe('e.json');
  });

  it('背景色随 schema 和克隆保留，旧数据缺省为白色', () => {
    const item = new EffectsItem({ ...base, property: { effects: 'e.json', backgroundColor: [0.2, 0.3, 0.4, 0] } });

    expect(item.toSchema().property.backgroundColor).toEqual([0.2, 0.3, 0.4, 0]);
    expect(item.clone().toSchema().property.backgroundColor).toEqual([0.2, 0.3, 0.4, 0]);
    expect(new EffectsItem({ ...base, property: { effects: 'old.json' } }).toSchema().property.backgroundColor).toEqual([1, 1, 1, 1]);
  });

  it('withParent=true 且有父时带 parentId；无父时不带', () => {
    expect(new EffectsItem(baseWithParent).toSchema(true).parentId).toBe('parent-1');
    expect(new EffectsItem(base).toSchema(true).parentId).toBeUndefined();
    expect(new EffectsItem(baseWithParent).toSchema(false).parentId).toBeUndefined();
  });
});

describe('FrameItem.toSchema', () => {
  it('type 为 frame，property 含 layoutMode/children', () => {
    const item = new FrameItem({ ...base, children: ['a'] });
    const s = item.toSchema();

    expect(s.type).toBe(ArtisItemType.FRAME);
    expect(s.property.children).toEqual(['a']);
    expect(s.property.layoutMode).toBe(FrameLayoutMode.FREE);
  });

  it('withParent=true 且有父时带 parentId', () => {
    expect(new FrameItem(baseWithParent).toSchema(true).parentId).toBe('parent-1');
    expect(new FrameItem(base).toSchema(true).parentId).toBeUndefined();
    expect(new FrameItem(baseWithParent).toSchema(false).parentId).toBeUndefined();
  });

  it('layoutMode 可被覆盖为 AUTO', () => {
    const item = new FrameItem({ ...base, property: { layoutMode: FrameLayoutMode.AUTO } });

    expect(item.toSchema().property.layoutMode).toBe(FrameLayoutMode.AUTO);
  });
});

describe('CardItem.toSchema', () => {
  it('type 为 card，property 含 cardType', () => {
    const item = new CardItem({ ...base, property: { cardType: 'banner' } });
    const s = item.toSchema();

    expect(s.type).toBe(ArtisItemType.CARD);
    expect(s.property.cardType).toBe('banner');
  });

  it('withParent 开关', () => {
    const item = new CardItem(baseWithParent);

    expect(item.toSchema().parentId).toBeUndefined();
    expect(item.toSchema(true).parentId).toBe('parent-1');
  });
});

describe('所有元素 toSchema 输出可 JSON 序列化', () => {
  const items = () => [
    new SpriteItem({ ...base, property: { image: 'a.png', width: 1, height: 1 } }),
    new TextItem({ ...base, property: { text: 'hi' } }),
    new VideoItem({ ...base, property: { video: 'x.mp4' } }),
    new GroupItem({ ...base, children: ['c1'] }),
    new GeneratorItem({ ...base, property: { generatorType: GeneratorType.IMAGE } }),
    new EffectsItem({ ...base, property: { effects: 'e.json' } }),
    new FrameItem({ ...base, children: [] }),
    new CardItem({ ...base, property: { cardType: 'banner' } }),
  ];

  it('每种元素 toSchema 都能 JSON.stringify 且往返还原 type', () => {
    for (const it of items()) {
      const round = JSON.parse(JSON.stringify(it.toSchema()));

      expect(round.type).toBe(it.type);
      expect(round.id).toBe('el-1');
    }
  });
});

describe('所有元素共享 loadingTips property', () => {
  it('构造、clone 与 toSchema 均保留图片加载提示', () => {
    const loadingTips = { type: 'image', url: '/spinner', imageType: 'svg', fallbackText: '资源生成中', iconSize: { width: 48, height: 48 } } as const;
    const items = [
      new SpriteItem({ ...base, property: { loadingTips } }),
      new TextItem({ ...base, property: { loadingTips } }),
      new VideoItem({ ...base, property: { loadingTips } }),
      new GroupItem({ ...base, property: { loadingTips } }),
      new GeneratorItem({ ...base, property: { loadingTips } }),
      new EffectsItem({ ...base, property: { loadingTips } }),
      new FrameItem({ ...base, property: { loadingTips } }),
      new CardItem({ ...base, property: { loadingTips } }),
    ];

    for (const item of items) {
      expect(item.property.loadingTips).toEqual(loadingTips);
      expect(item.clone().property.loadingTips).toEqual(loadingTips);
      expect(item.toSchema().property.loadingTips).toEqual(loadingTips);
    }
  });
});

describe('所有元素基础 Schema 与 clone 可逆性', () => {
  it('toSchema 写入版本和全部基础元数据', () => {
    for (const item of createReversibleItems()) {
      expect(item.toSchema(true)).toMatchObject({
        schemaVersion: 1,
        id: 'el-1',
        name: 'el-name',
        parentId: 'parent-1',
        duration: 42,
        delay: 3,
        endBehavior: spec.EndBehavior.destroy,
        visible: false,
        isLocked: true,
        isCoreEditable: false,
        extension: { nested: { value: 1 } },
      });
    }
  });

  it('toSchema 返回值与元素 property/extension 不共享嵌套引用', () => {
    for (const item of createReversibleItems()) {
      const schema = item.toSchema(true);

      schema.property.position![0] = 999
      ;((schema.extension?.nested as { value: number })).value = 2;

      expect(item.property.position[0]).toBe(1);
      expect(item.getExtension('nested')).toEqual({ value: 1 });
    }
  });

  it('clone 保留基础元数据、隔离嵌套数据且生成新 ID', () => {
    for (const item of createReversibleItems()) {
      const clone = item.clone();

      expect(clone.id).not.toBe(item.id);
      expect(clone).toMatchObject({
        name: item.name,
        parentId: item.parentId,
        duration: 42,
        delay: 3,
        endBehavior: spec.EndBehavior.destroy,
        visible: false,
        isLocked: true,
        isCoreEditable: false,
      });
      clone.property.position[0] = 999;
      expect(item.property.position[0]).toBe(1);
      expect(clone.getExtension('nested')).toEqual({ value: 1 });
    }
  });
});

describe('vfxItemId 不进序列化（决策 D2）', () => {
  it('未提供 vfxItemId 时使用元素 ID 作为初始运行时 ID', () => {
    const item = new SpriteItem(base);

    expect(item.vfxItemId).toBe('el-1');
  });

  it('显式传入 vfxItemId 时保留', () => {
    const item = new SpriteItem({ ...base, vfxItemId: 'vfx-9' });

    expect(item.vfxItemId).toBe('vfx-9');
    // id remains the element ID, and double IDs are separated.
    expect(item.id).toBe('el-1');
  });

  it('toSchema 不含 vfxItemId（D2 落盘约束）', () => {
    const item = new SpriteItem({ ...base, vfxItemId: 'vfx-9' });

    expect((item.toSchema() as unknown as Record<string, unknown>).vfxItemId).toBeUndefined();
    expect(item.toSchema().id).toBe('el-1');
  });
});
