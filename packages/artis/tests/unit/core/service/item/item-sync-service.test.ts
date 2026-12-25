import { it, vi, expect, describe } from 'vitest';
import { RenderingData, RendererComponent, SceneRendering } from '@galacean/effects';
import type { Composition, Engine } from '@galacean/effects';
import { FrameItem, GroupItem, SpriteItem, TextItem } from '../../../../../src/core/item';
import { ItemSyncService } from '../../../../../src/core/service/item';
import { Renderer } from '../../../../../src/core/renderer';
import type { InteractionService } from '../../../../../src/core/service/interaction';
import type { ArtisStore } from '../../../../../src/core/store';
import {
  spec,
  Euler,
  Matrix4,
  Vector2,
  Vector3,
  EulerOrder,
  Quaternion,
  TextComponent,
  VFXItem,
} from '../../../../../src/shared';

/** The `syncItemTransform` uses the `Player` element's smallest anchor. */
interface PlayerItemStub {
  children: unknown[];
  composition: { transform: { getWorldMatrix: () => Matrix4 } };
  getComponent: () => undefined;
  getInstanceId: () => string;
  parent: unknown;
  parentId: string;
  transform: {
    assignWorldTRS: (position?: Vector3, quaternion?: Quaternion, scale?: Vector3) => void;
    getWorldMatrix: () => Matrix4;
    size: { toArray: () => [number, number, number] };
    updateLocalMatrix: () => void;
  };
  type: spec.ItemType;
}

describe('ItemSyncService', () => {
  it.each([
    { name: '真实模板小数尺寸', width: 656.0219421386719, height: 86.8123456789, expectedWidth: 656.03, expectedHeight: 86.82 },
    { name: '已经是两位小数', width: 650.07, height: 650.19, expectedWidth: 650.07, expectedHeight: 650.19 },
    { name: '两位小数附近的浮点值', width: 64.40000000000003, height: 128.000006, expectedWidth: 64.41, expectedHeight: 128.01 },
    { name: '不足一百分之一的尺寸', width: 0.001, height: 0.009, expectedWidth: 0.01, expectedHeight: 0.01 },
    { name: '整数尺寸', width: 650, height: 87, expectedWidth: 650, expectedHeight: 87 },
  ])('文字宽高向上保留两位且重复保存不变：$name', ({ width, height, expectedWidth, expectedHeight }) => {
    const text = new TextItem({
      id: 'precise-text', name: 'text',
      property: { text: '双11免定卡，享0元付定', width, height, fontSize: 62, lineHeight: height },
    });
    const component = {
      textLayout: { width, height, lineHeight: height },
      textStyle: { fontSize: 62 },
    };
    const worldMatrix = new Matrix4();
    const playerItem = {
      children: [], isVisible: true, type: spec.ItemType.text,
      composition: { transform: { getWorldMatrix: () => new Matrix4() } },
      getComponent: (type: unknown) => type === TextComponent ? component : undefined,
      getInstanceId: () => text.id,
      transform: {
        assignWorldTRS: (position?: Vector3, quaternion?: Quaternion, scale?: Vector3) => {
          worldMatrix.decompose(position ?? new Vector3(), quaternion ?? new Quaternion(), scale ?? new Vector3());
        },
        getWorldMatrix: () => worldMatrix,
        size: { toArray: () => [100, 100, 0] },
        updateLocalMatrix: vi.fn(),
      },
    };
    const service = new ItemSyncService({
      store: { items: [text] } as unknown as ArtisStore,
      renderer: { player: { getCompositions: () => [] } } as unknown as Renderer,
      interactionService: {
        initInteractionPlane: vi.fn(),
        projectPoint: (point: Vector3) => new Vector2(point.x, point.y),
        getPixelPositionByViewPoint: (point: Vector2) => point,
        getPixelSizeByWorldSize: () => new Vector2(100, 100),
      } as unknown as InteractionService,
      findPlayerItemById: () => playerItem as unknown as VFXItem,
      elementIdOf: id => id,
    });

    for (let cycle = 0; cycle < 10; cycle++) {
      service.syncItemTransform(text.id);
      const saved = JSON.parse(JSON.stringify(text.toSchema())) as ReturnType<TextItem['toSchema']>;
      const restored = new TextItem({
        id: text.id, name: text.name,
        property: {
          text: saved.property.text,
          width: saved.property.width,
          height: saved.property.height,
          fontSize: saved.property.fontSize,
          lineHeight: saved.property.lineHeight,
        },
      });

      expect(text.property.width).toBe(expectedWidth);
      expect(text.property.height).toBe(expectedHeight);
      expect(restored.property.width).toBe(expectedWidth);
      expect(restored.property.height).toBe(expectedHeight);
      expect(restored.property.lineHeight).toBe(height);

      // Use the reloaded dimensions for the next sync.
      component.textLayout.width = restored.property.width;
      component.textLayout.height = restored.property.height ?? 0;
    }
  });

  it('同步运行时兄弟顺序、Group children 和不同优先级组件的绘制顺序', () => {
    const engine = { effectsObjectServer: { registerObject: vi.fn(), objectsCache: {} } } as unknown as Engine;
    const sceneRoot = new VFXItem(engine) as VFXItem & { beginPlay: () => void };
    const sceneRendering = new SceneRendering();
    const composition = {
      engine, root: sceneRoot, sceneRoot, sceneRendering,
      sceneTicking: { addComponent: vi.fn(), removeComponent: vi.fn() },
    } as unknown as Composition;

    sceneRoot.composition = composition;
    const runtimeById = new Map<string, VFXItem>();
    const createItem = (id: string, parent: VFXItem, priority?: number) => {
      const node = new VFXItem(engine);

      node.name = id;
      node.setParent(parent);
      if (priority !== undefined) {
        node.addComponent(RendererComponent).priority = priority;
      }
      runtimeById.set(id, node);

      return { id, vfxItemId: node.getInstanceId(), parentId: parent === sceneRoot ? undefined : parent.name, property: {} };
    };
    const group = { ...createItem('group', sceneRoot), property: { children: ['child-a', 'child-b'] } };
    const runtimeGroup = runtimeById.get('group')!;
    const childA = createItem('child-a', runtimeGroup, 2);
    const childB = createItem('child-b', runtimeGroup, 3);
    const other = createItem('other', sceneRoot, 4);

    sceneRoot.beginPlay();
    const renderer = Object.create(Renderer.prototype) as Renderer;
    const goto = vi.fn();

    Object.assign(renderer, { playerAdapter: { player: { getCompositions: () => [composition] } }, goto });
    const service = new ItemSyncService({
      store: { items: [other, group, childB, childA] } as unknown as ArtisStore,
      renderer,
      interactionService: {} as unknown as InteractionService,
      findPlayerItemById: id => runtimeById.get(id),
      elementIdOf: id => id,
    });

    service.syncRenderOrder();

    expect(sceneRoot.children).toEqual([runtimeById.get('other'), runtimeGroup]);
    expect(runtimeGroup.children).toEqual([runtimeById.get('child-b'), runtimeById.get('child-a')]);
    expect(group.property.children).toEqual(['child-b', 'child-a']);
    const data = new RenderingData();

    sceneRendering.collect(data);
    const names: string[] = [];

    for (const component of data.renderList.objects) {
      names.push(component.item.name);
    }
    expect(names).toEqual(['other', 'child-b', 'child-a']);
    expect(goto).toHaveBeenCalledOnce();
  });

  it('Group 位置取所有子元素联合包围盒的中心，而非空节点自身位置', () => {
    const group = new GroupItem({
      id: 'group-element',
      name: 'group',
      isCoreEditable: true,
      children: [],
      property: {
        position: [0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1],
        width: 100,
        height: 100,
      },
    });
    const worldMatrix = new Matrix4().compose(
      new Vector3(100, 200, 0),
      new Quaternion().setFromEuler(new Euler(0, 0, 35, EulerOrder.XYZ)),
      new Vector3(1.25, 0.8, 1),
    );
    const composition = {
      camera: {
        getProjectionMatrix: () => new Matrix4(),
        getViewMatrix: () => new Matrix4(),
      },
      transform: { getWorldMatrix: () => new Matrix4() },
    };
    const createChildPlayerItem = (id: string, position: Vector3, size: Vector2) => {
      const childWorldMatrix = new Matrix4().compose(
        position,
        new Quaternion(),
        new Vector3(1, 1, 1),
      );

      return {
        getInstanceId: () => id,
        isVisible: true,
        children: [],
        type: spec.ItemType.sprite,
        getComponent: () => undefined,
        composition,
        transform: {
          size,
          updateLocalMatrix: vi.fn(),
          getWorldMatrix: () => childWorldMatrix,
        },
      };
    };
    const firstChild = createChildPlayerItem(
      'child-a-vfx',
      new Vector3(-0.5, 0.5, 0),
      new Vector2(0.2, 0.2),
    );
    const secondChild = createChildPlayerItem(
      'child-b-vfx',
      new Vector3(0.5, -0.5, 0),
      new Vector2(0.4, 0.2),
    );
    const groupPlayerItem = {
      getInstanceId: () => 'group-vfx',
      name: 'group',
      type: spec.ItemType.null,
      isVisible: true,
      children: [firstChild, secondChild],
      parent: undefined,
      parentId: undefined,
      composition: { transform: { getWorldMatrix: () => new Matrix4() } },
      getComponent: () => undefined,
      transform: {
        updateLocalMatrix: vi.fn(),
        getWorldMatrix: () => worldMatrix,
        assignWorldTRS: (position?: Vector3, quaternion?: Quaternion, scale?: Vector3) => {
          worldMatrix.decompose(
            position ?? new Vector3(),
            quaternion ?? new Quaternion(),
            scale ?? new Vector3(),
          );
        },
      },
    };
    const service = new ItemSyncService({
      store: { items: [group] } as unknown as ArtisStore,
      renderer: {} as unknown as Renderer,
      interactionService: {
        viewportParam: { width: 800, height: 600 },
        initInteractionPlane: vi.fn(),
        projectPoint: (point: Vector3) => new Vector2(point.x, point.y),
        getPixelPositionByViewPoint: (point: Vector2) => point,
        getPixelSizeByViewSize: (size: Vector2) => size,
      } as unknown as InteractionService,
      findPlayerItemById: () => groupPlayerItem as unknown as VFXItem,
      elementIdOf: id => ({
        'group-vfx': 'group-element',
        'child-a-vfx': 'child-a-element',
        'child-b-vfx': 'child-b-element',
      })[id],
    });

    service.syncItemTransform('group-element');

    expect(group.property.rotation[0]).toBeCloseTo(0);
    expect(group.property.rotation[1]).toBeCloseTo(0);
    expect(group.property.rotation[2]).toBeCloseTo(35);
    expect(group.property.scale[0]).toBeCloseTo(1.25);
    expect(group.property.scale[1]).toBeCloseTo(0.8);
    // The center of the mean of two unequal-width child elements is [400, 300], while the center of the enclosing box is [420, 300].
    expect(group.property.position).toEqual([420, 300]);
    expect(group.property.width).toBe(520);
    expect(group.property.height).toBe(360);
    expect(group.property.children).toEqual(['child-a-element', 'child-b-element']);
  });

  it('不把 SceneArtis 内部遮罩写成顶层元素的业务 parentId', () => {
    const sprite = new SpriteItem({
      id: 'sprite-runtime',
      name: 'sprite',
      isCoreEditable: true,
      property: {
        position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 100, image: '',
      },
    });
    const mask = {
      definition: { content: { options: { __isSceneMaskFrame: true } } },
      getInstanceId: () => 'mask-runtime',
      type: spec.ItemType.null,
    };
    const wrapper = {
      getInstanceId: () => 'wrapper-runtime',
      parent: mask,
      parentId: 'mask-runtime',
      type: spec.ItemType.composition,
    };
    const worldMatrix = new Matrix4();
    const playerItem: PlayerItemStub = {
      children: [],
      composition: { transform: { getWorldMatrix: () => new Matrix4() } },
      getComponent: () => undefined,
      getInstanceId: () => 'sprite-runtime',
      parent: wrapper,
      parentId: 'wrapper-runtime',
      transform: {
        assignWorldTRS: (position?: Vector3, quaternion?: Quaternion, scale?: Vector3) => {
          worldMatrix.decompose(
            position ?? new Vector3(),
            quaternion ?? new Quaternion(),
            scale ?? new Vector3(),
          );
        },
        getWorldMatrix: () => worldMatrix,
        size: { toArray: () => [100, 100, 0] },
        updateLocalMatrix: vi.fn(),
      },
      type: spec.ItemType.sprite,
    };
    const service = new ItemSyncService({
      store: { items: [sprite] } as unknown as ArtisStore,
      renderer: {} as unknown as Renderer,
      interactionService: {
        initInteractionPlane: vi.fn(),
        projectPoint: (point: Vector3) => new Vector2(point.x, point.y),
        getPixelPositionByViewPoint: (point: Vector2) => point,
        getPixelSizeByWorldSize: () => new Vector2(100, 100),
      } as unknown as InteractionService,
      findPlayerItemById: () => playerItem as unknown as VFXItem,
      elementIdOf: id => id,
    });

    service.syncItemTransform('sprite-runtime');

    expect(sprite.parentId).toBeUndefined();
  });

  it('保留能映射到 Store Frame 的 composition 业务父级', () => {
    const frame = new FrameItem({
      id: 'frame-runtime',
      name: 'frame',
      property: {
        position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 200, height: 200,
        children: [], layoutInfos: {},
      },
      children: [],
    });
    const sprite = new SpriteItem({
      id: 'sprite-runtime',
      name: 'sprite',
      isCoreEditable: true,
      property: {
        position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 100, image: '',
      },
    });
    const frameController = {
      getInstanceId: () => 'frame-controller',
      type: spec.ItemType.null,
    };
    const frameComposition = {
      getInstanceId: () => 'frame-runtime',
      parent: frameController,
      parentId: 'frame-controller',
      type: spec.ItemType.composition,
    };
    const sceneRoot = {
      getInstanceId: () => 'scene-root',
      type: spec.ItemType.null,
    };
    const worldMatrix = new Matrix4();
    const playerItem: PlayerItemStub = {
      children: [],
      composition: { transform: { getWorldMatrix: () => new Matrix4() } },
      getComponent: () => undefined,
      getInstanceId: () => 'sprite-runtime',
      parent: frameComposition,
      parentId: 'frame-runtime',
      transform: {
        assignWorldTRS: (position?: Vector3, quaternion?: Quaternion, scale?: Vector3) => {
          worldMatrix.decompose(
            position ?? new Vector3(),
            quaternion ?? new Quaternion(),
            scale ?? new Vector3(),
          );
        },
        getWorldMatrix: () => worldMatrix,
        size: { toArray: () => [100, 100, 0] },
        updateLocalMatrix: vi.fn(),
      },
      type: spec.ItemType.sprite,
    };
    const service = new ItemSyncService({
      store: { items: [frame, sprite] } as unknown as ArtisStore,
      renderer: {
        player: { getCompositions: () => [{ sceneRoot }] },
      } as unknown as Renderer,
      interactionService: {
        initInteractionPlane: vi.fn(),
        projectPoint: (point: Vector3) => new Vector2(point.x, point.y),
        getPixelPositionByViewPoint: (point: Vector2) => point,
        getPixelSizeByWorldSize: () => new Vector2(100, 100),
      } as unknown as InteractionService,
      findPlayerItemById: () => playerItem as unknown as VFXItem,
      elementIdOf: id => id,
    });

    service.syncItemTransform('sprite-runtime');

    expect(sprite.parentId).toBe('frame-runtime');

    playerItem.parent = sceneRoot;
    playerItem.parentId = 'scene-root';
    service.syncItemTransform('sprite-runtime');

    expect(sprite.parentId).toBeUndefined();
  });
});
