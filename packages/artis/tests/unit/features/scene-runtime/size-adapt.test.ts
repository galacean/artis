// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { Box3 } from '@galacean/effects-math/es/core/box3';
import { SizeAdaptDirection } from '../../../../src/core';
import { SizeAdapt } from '../../../../src/features/scene-runtime/adaptation/size-adapt';
import { Box2, Matrix4, spec, Vector2, Vector3 } from '../../../../src/shared';

function createTransform (size = new Vector2(100, 60)) {
  const position = new Vector3();

  return {
    position,
    size,
    getWorldPosition: vi.fn(() => position.clone()),
    getWorldMatrix: vi.fn(() => new Matrix4()),
    setValid: vi.fn(),
    updateLocalMatrix: vi.fn(),
    translate: vi.fn((x: number, y: number, z: number) => position.add(new Vector3(x, y, z))),
  };
}

/** Test the runtime synthetic plugin (aligning spec.Composition read from SizeAdapt). */
interface StubComposition {
  items: StubItem[];
  sceneRoot: { transform: { getWorldMatrix: () => Matrix4 } };
  camera: {
    getInverseVPRatio: () => { x: number; y: number };
    getViewProjectionMatrix: () => Matrix4;
  };
}

type StubItem = ReturnType<typeof createItem>;

function createItem (id: string, name: string, type = spec.ItemType.sprite) {
  const transform = createTransform();
  const item = {
    id,
    name,
    type,
    parentId: undefined,
    composition: undefined as StubComposition | undefined,
    getInstanceId: vi.fn(() => id),
    getComponent: vi.fn(),
    transform,
    scale: vi.fn(),
  };

  return item;
}

function createComposition (items: StubItem[]): StubComposition {
  const composition = {
    items,
    sceneRoot: { transform: { getWorldMatrix: () => new Matrix4() } },
    camera: {
      getInverseVPRatio: () => ({ x: 1, y: 1 }),
      getViewProjectionMatrix: () => new Matrix4(),
    },
  };

  items.forEach(item => {
    item.composition = composition;
  });

  return composition;
}

function createAdapt (): SizeAdapt {
  return Object.create(SizeAdapt.prototype) as SizeAdapt;
}

describe('SizeAdapt', () => {
  it('adjustment 复用播放器，按宽高比触发分布与吸附规则', async () => {
    const adapt = createAdapt();
    let compositions: object[] = [];
    const player = {
      getCompositions: vi.fn(() => compositions),
      resize: vi.fn(),
      loadScene: vi.fn(async () => {
        compositions = [{ textures: [] }];
      }),
      gotoAndStop: vi.fn(),
      disposed: false,
      destroyCurrentCompositions: vi.fn(),
      dispose: vi.fn(),
    };

    Object.assign(adapt, { player, container: document.createElement('canvas') });
    const keepDistribute = vi.spyOn(adapt, 'keepDistribute').mockImplementation(() => {});
    const keepAdsorption = vi.spyOn(adapt, 'keepAdsorption').mockImplementation(() => {});
    const keepDoubleAdsorption = vi.spyOn(adapt, 'keepDoubleAdsorption').mockImplementation(() => {});
    const scene = { compositions: [{ id: 'main' }] } as never;

    await adapt.adjustment(scene, 1.5, [800, 400], [800, 600], [10, 20, 30, 40]);
    expect(player.resize).toHaveBeenCalledOnce();
    expect(player.loadScene).toHaveBeenCalledWith(expect.anything(), { reusable: true, autoplay: false });
    expect(player.gotoAndStop).toHaveBeenCalledWith(1.5);
    expect(keepDistribute).toHaveBeenCalledWith(expect.anything(), compositions[0], 2 / 3, [800, 600]);
    expect(keepAdsorption).toHaveBeenCalledTimes(5);
    expect(keepDoubleAdsorption).toHaveBeenCalledOnce();

    compositions = [{ textures: [] }];
    await adapt.adjustment(scene, 0, [400, 800], [800, 600], undefined, SizeAdaptDirection.X);
    expect(keepDistribute).toHaveBeenCalledTimes(1);
    adapt.dispose();
    expect(player.dispose).toHaveBeenCalledOnce();
  });

  it('为图形元素计算投影视图包围盒，并递归合并空节点子元素', () => {
    const adapt = createAdapt();
    const sprite = createItem('sprite', 'sprite');
    const box = adapt.getViewBoxByHeadlessPlayerItem(sprite as never, [], point => point.toVector2());

    expect(box.getSize().toArray()).toEqual([100, 60]);
    expect(sprite.transform.setValid).toHaveBeenCalledWith(true);

    const child = createItem('child', 'child');
    const empty = createItem('empty', 'empty', spec.ItemType.null);

    createComposition([empty, child]);
    const nested = adapt.getViewBoxByHeadlessPlayerItem(empty as never, [child] as never[], point => point.toVector2());

    expect(nested.getSize().toArray()).toEqual([100, 60]);
    adapt.dispose();
  });

  it('原生路径按局部几何边界计算适配范围', () => {
    const adapt = createAdapt();
    const shape = createItem('path', 'Path', spec.ItemType.shape);
    const bounds = new Box3(new Vector3(10, 20, 0), new Vector3(110, 80, 0));

    shape.transform.size.set(1, 1);
    shape.getComponent.mockReturnValue({ getBoundingBox: () => bounds });
    createComposition([shape]);
    const box = adapt.getViewBoxByHeadlessPlayerItem(shape as never, [], point => point.toVector2());

    expect(box.min.toArray()).toEqual([10, 20]);
    expect(box.max.toArray()).toEqual([110, 80]);
  });

  it('把位置、旋转和缩放增量写回场景，并安全忽略非法输入', () => {
    const adapt = createAdapt();
    const scene = {
      items: [{
        id: 'item',
        transform: {
          position: { x: 10, y: 20, z: 30 },
          eulerHint: { x: 0, y: 10, z: 20 },
          scale: { x: 2, y: 3, z: 1 },
        },
      }],
    } as unknown as spec.JSONScene;

    adapt.transformSceneItem(scene, 'item', 'position', [1, 2, 3]);
    adapt.transformSceneItem(scene, 'item', 'rotation', [4, 5, 6]);
    adapt.transformSceneItem(scene, 'item', 'scale', [2, 0.5]);
    adapt.transformSceneItem(scene, 'item', 'position', [1, 2]);
    adapt.transformSceneItem(scene, 'missing', 'position', [1, 2, 3]);

    expect(scene.items[0].transform).toEqual({
      position: { x: 11, y: 22, z: 33 },
      eulerHint: { x: 4, y: 15, z: 26 },
      scale: { x: 4, y: 1.5, z: 1 },
    });
  });

  it('按安全区方向移动吸附元素，并记录累积位置与缩放变化', () => {
    const adapt = createAdapt();
    const item = createItem('left', 'L-0.5-limit');
    const composition = createComposition([item]);
    const scene = {
      items: [{
        id: 'left',
        transform: {
          position: { x: 0, y: 0, z: 0 },
          eulerHint: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
        },
      }],
    } as unknown as spec.JSONScene;

    vi.spyOn(adapt, 'getViewBoxByHeadlessPlayerItem').mockReturnValue(
      new Box2(new Vector2(-40, -40), new Vector2(40, 40)),
    );

    adapt.keepAdsorption(
      'leftAdsorption', scene, composition as never, [4, 6],
      new Box2(new Vector2(-50, -50), new Vector2(50, 50)),
      new Box2(new Vector2(-50, -50), new Vector2(50, 50)),
      SizeAdaptDirection.Y,
    );

    expect(item.transform.translate).toHaveBeenCalled();
    expect(scene.items[0].transform!.position).not.toEqual({ x: 0, y: 0, z: 0 });
    expect(scene.items[0].transform!.scale.x).toBeGreaterThan(0);
  });
});
