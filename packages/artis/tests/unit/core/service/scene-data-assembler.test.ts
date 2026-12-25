/**
 * SceneDataAssembler unit test
 */
import { describe,expect,it,vi } from 'vitest';
import { ArtisItemType,CardItem,FrameItem,GeneratorItem } from '../../../../src/core/item';
import { writeArtisItemMetadata } from '../../../../src/core/scene-io';
import { SceneDataAssembler } from '../../../../src/core/service';
import type { ArtisItemTypeTable, InteractionService } from '../../../../src/core/service';
import type { Renderer } from '../../../../src/core/renderer';
import { GeneratorType } from '../../../../src/core/types';
import {
  Euler,
  EulerOrder,
  FrameLayoutMode,
  FrameManager,
  Matrix4,
  Quaternion,
  spec,
  Vector2,
  Vector3,
} from '../../../../src/shared';
import type { Composition, Engine, VFXItem } from '../../../../src/shared';

/** Cover the SceneDataAssembler for reading contracts with the minimal transform test substitute. */
interface MockItemTransform {
  updateLocalMatrix: () => void;
  getWorldMatrix: () => Matrix4;
  assignWorldTRS: (position?: Vector3, quaternion?: Quaternion, scale?: Vector3) => void;
  size: { toArray: () => number[] };
}

/** Configuration parameters for the mockVfxItem. */
interface MockVfxItemOptions {
  id: string;
  name?: string;
  type: spec.ItemType;
  hasFrameComponent?: boolean;
  children?: VFXItem[];
  parent?: VFXItem;
  transform?: MockItemTransform;
  definition?: spec.VFXItemData;
}

/** Provide explicit semantic for business types; do not rely on type name to infer missing fields. */
function metadataDefinition (id: string, type: ArtisItemType) {
  const definition = { id } as spec.VFXItemData;
  const options = { id, name: id };
  const item = type === ArtisItemType.FRAME
    ? new FrameItem({ ...options, property: { layoutMode: FrameLayoutMode.FREE } })
    : type === ArtisItemType.CARD
      ? new CardItem({ ...options, property: { cardType: 'preview' } })
      : new GeneratorItem({ ...options, property: { generatorType: GeneratorType.IMAGE } });

  writeArtisItemMetadata(item, definition);

  return definition;
}

/** Construct a test substitute that conforms to the current Effects Transform world decomposition contract. */
function mockTransform (worldMatrix = new Matrix4()): MockItemTransform {
  return {
    updateLocalMatrix: () => {},
    getWorldMatrix: () => worldMatrix,
    assignWorldTRS: (position?: Vector3, quaternion?: Quaternion, scale?: Vector3) => {
      worldMatrix.decompose(
        position ?? new Vector3(),
        quaternion ?? new Quaternion(),
        scale ?? new Vector3(),
      );
    },
    size: { toArray: () => [100, 100, 0] },
  };
}

/**
 * Construct the smallest VFXItem that controls type, parent relationship, and runtime components.
 *
 * @param opts - Element identity, type, hierarchy, FrameComponent, and transform configuration.
 */
function mockVfxItem (opts: MockVfxItemOptions): VFXItem {
  return {
    getInstanceId: () => opts.id,
    name: opts.name ?? opts.id,
    type: opts.type,
    isVisible: true,
    children: opts.children ?? [],
    parent: opts.parent,
    parentId: opts.parent?.getInstanceId?.(),
    composition: { transform: { getWorldMatrix: () => ({ elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }) } },
    transform: opts.transform ?? mockTransform(),
    definition: opts.definition,
    getComponent: () => opts.hasFrameComponent ? {} : undefined,
  } as unknown as VFXItem;
}

/** Build an InteractionService stub returning fixed pixel results to isolate real matrix calculations. */
function mockInteractionService (): InteractionService {
  return {
    viewportParam: { width: 800, height: 600 },
    initInteractionPlane: () => {},
    projectPoint: () => ({ x: 0, y: 0 }),
    getPixelPositionByViewPoint: () => ({ toArray: () => [10, 20] }),
    getPixelSizeByWorldSize: () => ({ toArray: () => [100, 50] }),
    getPixelSizeByViewSize: () => ({ toArray: () => [100, 50] }),
  } as unknown as InteractionService;
}

/** Construct a SceneDataAssembler that uses fixed coordinates to convert to an empty Player. */
function createAssembler (interactionService: InteractionService = mockInteractionService()): SceneDataAssembler {
  return new SceneDataAssembler({
    interactionService,
    renderer: { player: { getCompositions: () => [] } } as unknown as Renderer,
    frameManager: new FrameManager({} as unknown as Engine),
  });
}

describe('SceneDataAssembler - 类型反推', () => {
  it('从场景定义还原尚未同步到 Player 的可见性', () => {
    const definition = Object.assign({ id: 'hidden-layer' } as spec.VFXItemData, { visible: false });
    const item = mockVfxItem({ id: definition.id, type: spec.ItemType.text, definition });

    expect(createAssembler().assembleItem(item)?.visible).toBe(false);
  });

  it('text → TEXT', () => {
    const a = createAssembler().assembleItem(mockVfxItem({ id: 't1', type: spec.ItemType.text }));

    expect(a?.type).toBe(ArtisItemType.TEXT);
  });

  it('video → VIDEO', () => {
    const a = createAssembler().assembleItem(mockVfxItem({ id: 'v1', type: spec.ItemType.video }));

    expect(a?.type).toBe(ArtisItemType.VIDEO);
  });

  it('sprite 无类型表 → 兜底 SPRITE', () => {
    const a = createAssembler().assembleItem(mockVfxItem({ id: 's1', type: spec.ItemType.sprite }));

    expect(a?.type).toBe(ArtisItemType.SPRITE);
  });

  it('sprite + 类型表 → GENERATOR / CARD', () => {
    const asm = createAssembler();
    const table: ArtisItemTypeTable = { g1: ArtisItemType.GENERATOR, c1: ArtisItemType.CARD };
    const g = asm.assembleItem(mockVfxItem({ id: 'g1', type: spec.ItemType.sprite, definition: metadataDefinition('g1', ArtisItemType.GENERATOR) }), table);
    const c = asm.assembleItem(mockVfxItem({ id: 'c1', type: spec.ItemType.sprite, definition: metadataDefinition('c1', ArtisItemType.CARD) }), table);

    expect(g?.type).toBe(ArtisItemType.GENERATOR);
    expect(c?.type).toBe(ArtisItemType.CARD);
  });

  it('null 无 FrameComponent → GROUP', () => {
    const a = createAssembler().assembleItem(mockVfxItem({ id: 'grp', type: spec.ItemType.null }));

    expect(a?.type).toBe(ArtisItemType.GROUP);
  });

  it('GROUP 保留空节点自身的世界 position、rotation 与 scale', () => {
    const worldMatrix = new Matrix4().compose(
      new Vector3(100, 200, 0),
      new Quaternion().setFromEuler(new Euler(0, 0, 32, EulerOrder.XYZ)),
      new Vector3(1.5, 0.75, 1),
    );
    const projectPoint = vi.fn((point: Vector3) => new Vector2(point.x, point.y));
    const interactionService = {
      ...mockInteractionService(),
      projectPoint,
      getPixelPositionByViewPoint: (point: Vector2) => point,
    };
    const a = createAssembler(interactionService as unknown as InteractionService).assembleItem(mockVfxItem({
      id: 'grp',
      type: spec.ItemType.null,
      transform: mockTransform(worldMatrix),
    }));

    expect(a?.property.rotation[0]).toBeCloseTo(0);
    expect(a?.property.rotation[1]).toBeCloseTo(0);
    expect(a?.property.rotation[2]).toBeCloseTo(32);
    expect(a?.property.scale).toEqual([1.5, 0.75]);
    expect(a?.property.position).toEqual([100, 200]);
    expect(projectPoint).toHaveBeenCalledWith(expect.objectContaining({ x: 100, y: 200 }));
  });

  it('null + FrameComponent 缺少布局语义时跳过装配', () => {
    const a = createAssembler().assembleItem(mockVfxItem({ id: 'f1', type: spec.ItemType.null, hasFrameComponent: true }));

    expect(a).toBeUndefined();
  });

  it('null + FrameComponent + 类型表 → EFFECTS', () => {
    const asm = createAssembler();
    const table: ArtisItemTypeTable = { e1: ArtisItemType.EFFECTS };
    const a = asm.assembleItem(mockVfxItem({ id: 'e1', type: spec.ItemType.null, hasFrameComponent: true }), table);

    expect(a?.type).toBe(ArtisItemType.EFFECTS);
  });

  it('类型表优先于 VFXItem 兜底', () => {
    const asm = createAssembler();
    const table: ArtisItemTypeTable = { t1: ArtisItemType.GENERATOR };
    const a = asm.assembleItem(mockVfxItem({ id: 't1', type: spec.ItemType.text, definition: metadataDefinition('t1', ArtisItemType.GENERATOR) }), table);

    expect(a?.type).toBe(ArtisItemType.GENERATOR);
  });
});

describe('SceneDataAssembler - 装配结构', () => {
  it('优先从 Player definition 的版本化 metadata 恢复完整语义，并采用运行时 ID', () => {
    const source = new CardItem({
      id: 'store-card',
      name: 'profile card',
      duration: 12,
      delay: 0.5,
      visible: false,
      isLocked: true,
      isCoreEditable: false,
      extension: { source: 'metadata' },
      property: {
        position: [1, 2], rotation: [0, 0, 3], scale: [1.5, 0.5], width: 280, height: 160,
        cardType: 'profile', autoHeight: true,
        html: { content: { kind: 'inline', html: '<div>profile</div>' } },
      },
    });
    const definition = { id: 'runtime-card' } as spec.VFXItemData;

    writeArtisItemMetadata(source, definition);

    const assembled = createAssembler().assembleItem(mockVfxItem({
      id: 'runtime-card',
      type: spec.ItemType.sprite,
      definition,
    })) as CardItem;

    expect(assembled).toBeInstanceOf(CardItem);
    expect(assembled.id).toBe('runtime-card');
    expect(assembled.vfxItemId).toBe('runtime-card');
    expect(assembled.name).toBe('profile card');
    expect(assembled.duration).toBe(12);
    expect(assembled.visible).toBe(false);
    expect(assembled.isLocked).toBe(true);
    expect(assembled.property).toMatchObject({
      cardType: 'profile', autoHeight: true, width: 280, height: 160,
    });
    expect(assembled.property.html).toEqual({ content: { kind: 'inline', html: '<div>profile</div>' } });
    expect(assembled.getAllExtension()).toEqual({ source: 'metadata' });
  });

  it('从 composition 本体恢复 Frame 时以运行时 ID 作为子合成 ID', () => {
    const source = new FrameItem({
      id: 'stored-frame',
      name: 'stored frame',
      property: {
        position: [0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1],
        width: 200,
        height: 200,
        layoutMode: FrameLayoutMode.FREE,
        children: [],
        layoutInfos: {},
      },
      children: [],
    });
    const definition = { id: 'stored-frame' } as spec.VFXItemData;

    writeArtisItemMetadata(source, definition);

    const assembled = createAssembler().assembleItem(mockVfxItem({
      id: 'runtime-frame',
      type: spec.ItemType.composition,
      definition,
    })) as FrameItem;

    expect(assembled).toBeInstanceOf(FrameItem);
    expect(assembled.id).toBe('runtime-frame');
    expect(assembled.subCompositionItemId).toBe('runtime-frame');
  });

  it('SPRITE 应含完整 property（position/width/height/scale/image）', () => {
    const a = createAssembler().assembleItem(mockVfxItem({ id: 's1', type: spec.ItemType.sprite }));

    expect(a).toBeDefined();
    expect(a!.property.position).toEqual([10, 20]);
    expect(a!.property.width).toBe(100);
    expect(a!.property.height).toBe(50);
    expect(a!.property.scale).toEqual([1, 1]);
    expect(a!.property).toHaveProperty('image');
  });

  it('FRAME 保留显式 metadata 中的 layoutMode', () => {
    const a = createAssembler().assembleItem(mockVfxItem({ id: 'f1', type: spec.ItemType.null, hasFrameComponent: true, definition: metadataDefinition('f1', ArtisItemType.FRAME) })) as FrameItem;

    expect(a.property.layoutMode).toBe(FrameLayoutMode.FREE);
  });

  it('GENERATOR 保留显式 metadata 中的 generatorType', () => {
    const asm = createAssembler();
    const a = asm.assembleItem(mockVfxItem({ id: 'g1', type: spec.ItemType.sprite, definition: metadataDefinition('g1', ArtisItemType.GENERATOR) }), { g1: ArtisItemType.GENERATOR }) as unknown as GeneratorItem;

    expect(a.property.generatorType).toBe(GeneratorType.IMAGE);
  });

  it('assemble 空 composition 返回 []', () => {
    const a = createAssembler().assemble({ items: [] } as unknown as Composition);

    expect(a).toEqual([]);
  });

  it('comp.items 为全量扁平（getDescendants）时子节点不被重复装配', () => {
    // The `Composition.items` actually returns the `sceneRoot.getDescendants()` —— the complete, flat list of descendants.
    // traverse should visit once, without recursing into item.children again; otherwise non-composition children assemble twice with duplicate ids.
    const sprite = mockVfxItem({ id: 's1', type: spec.ItemType.sprite });
    const frame = mockVfxItem({
      id: 'f1',
      type: spec.ItemType.null,
      hasFrameComponent: true,
      children: [sprite],
      definition: metadataDefinition('f1', ArtisItemType.FRAME),
    });

    sprite.parent = frame;
    sprite.parentId = frame.getInstanceId();
    const result = createAssembler().assemble({ items: [frame, sprite] } as unknown as Composition);
    const ids = result.map(i => i.id);

    expect(ids).toEqual(['f1', 's1']);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('过滤 runtime 属性或 definition options 标记的场景遮罩节点', () => {
    const maskFrame = mockVfxItem({
      id: 'mask1',
      name: '画板',
      type: spec.ItemType.null,
      hasFrameComponent: true,
    })

    ;(maskFrame as unknown as { __isSceneMaskFrame?: boolean }).__isSceneMaskFrame = true;
    const maskWrapper = mockVfxItem({
      id: 'mask-wrapper',
      type: spec.ItemType.composition,
      definition: { content: { options: { __isSceneMaskFrame: true } } } as unknown as spec.VFXItemData,
    });
    const sprite = mockVfxItem({ id: 's1', type: spec.ItemType.sprite });
    const result = createAssembler().assemble({ items: [maskFrame, maskWrapper, sprite] } as unknown as Composition);
    const ids = result.map(i => i.id);

    expect(ids).toEqual(['s1']);
  });
});

describe('SceneDataAssembler missing semantics', () => {
  it.each([ArtisItemType.CARD, ArtisItemType.GENERATOR])('类型表仅声明 %s 时不伪造业务字段', type => {
    const assembled = createAssembler().assembleItem(mockVfxItem({ id: 'unknown', type: spec.ItemType.sprite }), { unknown: type });

    expect(assembled).toBeUndefined();
  });
});
