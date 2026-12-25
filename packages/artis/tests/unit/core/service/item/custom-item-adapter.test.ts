import { afterEach, describe, expect, it, vi } from 'vitest';
import { createItemService, createMockRenderer } from './item-service-fixture';
import { BaseItem } from '../../../../../src/core/item';
import type { ArtisItemOptions } from '../../../../../src/core/item';
import type { BaseItemProperty } from '../../../../../src/core/types';
import type { ItemAdapter } from '../../../../../src/core/service/item/types';
import { ItemDeleteCommand } from '../../../../../src/core/command/commands/item/item-delete-command';
import { ItemDuplicateCommand } from '../../../../../src/core/command/commands/item/item-duplicate-command';
import { ItemUpdatePropertyCommand } from '../../../../../src/core/command/commands/item/item-update-property-command';
import { IOPlugin } from '../../../../../src/core/plugin/io-plugin';
import { readArtisItemSchema } from '../../../../../src/core/scene-io';
import { JsonSceneSyncService } from '../../../../../src/core/service/json-scene-sync-service';
import { ArtisStore, SceneEditorStore } from '../../../../../src/core/store';
import { DefaultVFXItems, ShapeComponent, generateGUID, Vector2, Vector3, spec } from '../../../../../src/shared';
import type { VFXItem } from '../../../../../src/shared';

/** Test elements using the `density` attribute to represent serializable business properties. */
class TestParticleItem extends BaseItem {
  readonly type = 'test-particle' as const;
  property: BaseItemProperty & { density: number };

  constructor (options: ArtisItemOptions & { property?: Partial<TestParticleItem['property']> }) {
    super(options);
    this.property = structuredClone({ position: [0, 0], rotation: [0, 0, 0], scale: [1, 1],
      width: 100, height: 100, density: 0.5, ...options.property });
  }

  toSchema (withParent?: boolean) {
    return { ...this.getBaseSchema(withParent), type: this.type, property: structuredClone(this.property) };
  }

  clone () {
    return new TestParticleItem({ ...this.toSchema(true), id: generateGUID(), name: this.name });
  }
}

declare module '@galacean/artis' {
  interface ArtisItemMap { 'test-particle': TestParticleItem }
}

/** Use a circular component to display example elements. */
function particleComponent (item: TestParticleItem, id = item.id): spec.EllipseData {
  return { id: `${id}-particle`, item: { id }, dataType: spec.DataType.ShapeComponent,
    type: spec.ShapePrimitiveType.Ellipse, xRadius: 0.5, yRadius: 0.5,
    fills: [{ type: spec.FillType.Solid, color: { r: 0.2, g: 0.5, b: 1, a: item.property.density } }],
    strokes: [], strokeWidth: 0, renderer: {} };
}

/** Covering the minimum adapter, runtime, and serialization boundaries. */
function createParticleAdapter (onDispose: (id: string) => void): ItemAdapter<TestParticleItem> {
  return {
    create: (schema, composition) => {
      const item = new TestParticleItem({ ...schema, id: schema.id!, name: schema.name ?? 'Particle' });
      const playerItem = DefaultVFXItems.createShapeItem(composition, null, item.name);

      playerItem.getComponent(ShapeComponent).fromData(particleComponent(item, playerItem.getInstanceId()));

      return { item, playerItem };
    },
    read: (playerItem, schema) => schema?.type === 'test-particle'
      ? new TestParticleItem({ ...schema, id: playerItem.getInstanceId(), name: schema.name ?? 'Particle' }) : undefined,
    update: (item, playerItem) => {
      if (playerItem) { playerItem.getComponent(ShapeComponent).fromData(particleComponent(item, playerItem.getInstanceId())); }
    },
    serialize: item => {
      const component = particleComponent(item);

      return { item: { id: item.id, name: item.name, type: spec.ItemType.shape,
        dataType: spec.DataType.VFXItemData, components: [{ id: component.id }] } as spec.VFXItemData, components: [component] };
    },
    dispose: item => { onDispose(item.id); },
  };
}

/** Only replace the boundary of the Player node, preserving the real Store, query, command, and serialization flow. */
function fixture () {
  const items: VFXItem[] = [];
  const composition = { id: 'custom-scene', engine: { effectsObjectServer: { objectsCache: {} } }, sceneRoot: { id: 'root', children: items }, items };
  const renderer = { ...createMockRenderer(), player: { getCompositions: () => [composition] } };
  const context = createItemService({ store: new ArtisStore(), renderer });
  const released = vi.fn();
  const adapter = createParticleAdapter(released);
  let runtimeSequence = 0;

  const addRuntime = (id: string, definition?: spec.VFXItemData) => {
    const component = {
      definition: undefined as spec.ShapeComponentData | undefined,
      item: { getInstanceId: () => id },
      getInstanceId: () => component.definition!.id,
      get shape () { return this.definition; },
      get fills () { return this.definition!.fills; },
      get strokes () { return this.definition!.strokes; },
      get strokeWidth () { return this.definition!.strokeWidth; },
      fromData (data: spec.ShapeComponentData) {
        this.definition = structuredClone(data);
      },
    };
    const transform = {
      position: new Vector3(), rotation: new Vector3(), scale: new Vector3(1, 1, 1), size: new Vector2(1, 1),
      getRotation: () => transform.rotation,
      setPosition: (x: number, y: number, z: number) => transform.position.set(x, y, z),
      setRotation: (x: number, y: number, z: number) => transform.rotation.set(x, y, z),
      setScale: (x: number, y: number, z: number) => transform.scale.set(x, y, z),
      setSize: (x: number, y: number) => transform.size.set(x, y),
    };
    const runtime = {
      id, definition, transform, children: [],
      isVisible: true,
      setVisible (visible: boolean) { this.isVisible = visible; },
      getInstanceId: () => id,
      getComponent: (type: unknown) => type === ShapeComponent ? component : undefined,
      dispose: vi.fn(() => composition.items.splice(composition.items.indexOf(playerItem), 1)),
    };
    const playerItem = runtime as unknown as VFXItem;

    composition.items.push(playerItem);

    return { playerItem, component };
  };

  vi.spyOn(DefaultVFXItems, 'createShapeItem').mockImplementation(() => addRuntime(`runtime-${++runtimeSequence}`).playerItem);
  context.service.registerItemAdapter('test-particle', adapter);
  const io = new IOPlugin();
  const ioHost = { ...context, serializeCustomItem: context.service.serializeCustomItem.bind(context.service) } as unknown as Parameters<IOPlugin['activate']>[0];

  io.activate(ioHost);

  return { ...context, renderer: ioHost.renderer, released, addRuntime, io };
}

afterEach(() => vi.restoreAllMocks());

describe('自定义元素适配器', () => {
  it('创建领域模型，并通过属性命令及撤销重做更新运行时投影', async () => {
    const { service, store } = fixture();
    const schema = new TestParticleItem({ id: 'test-particle', name: 'Particle' }).toSchema();

    expect(service.createItemCore(schema).id).toBe('test-particle');
    const item = service.getArtisItem('test-particle') as TestParticleItem;
    const component = service.findPlayerItemById(item.id)!.getComponent(ShapeComponent);
    const command = new ItemUpdatePropertyCommand({ itemId: item.id, property: { density: 0.8 }, store, itemService: service });

    expect(item).toBeInstanceOf(TestParticleItem);
    expect(item.vfxItemId).toBe('runtime-1');
    expect(component.definition).toMatchObject({ fills: [{ color: { a: 0.5 } }] });
    for (const [operation, density] of [['execute', 0.8], ['undo', 0.5], ['redo', 0.8]] as const) {
      command[operation]();
      await command.completion;
      expect(item.property.density).toBe(density);
      expect(component.definition).toMatchObject({ fills: [{ color: { a: density } }] });
    }
    expect(schema.property.density).toBe(0.5);
  });

  it('复制和删除撤销保留自定义属性，每个模型的资源只释放一次', async () => {
    const { service, store, released } = fixture();

    service.createItemCore(new TestParticleItem({ id: 'test-particle', name: 'Particle', property: { density: 0.8 } }).toSchema());
    const original = service.getArtisItem('test-particle') as TestParticleItem;
    const duplicate = new ItemDuplicateCommand({
      itemIds: [original.id], placement: { type: 'offset', delta: [120, 0] }, itemService: service,
      getSelectedIds: () => [], applySelection: vi.fn(),
    });

    duplicate.execute();
    await duplicate.completion;
    const copy = service.getArtisItem(duplicate.result.createdIds[0]) as TestParticleItem;

    expect(copy).toBeInstanceOf(TestParticleItem);
    expect(copy.property).toMatchObject({ density: 0.8, position: [120, 0] });
    expect(copy.property).not.toBe(original.property);
    const deletion = new ItemDeleteCommand({ itemIds: [original.id], itemService: service, store });

    deletion.execute();
    expect(service.getArtisItem(original.id)).toBeUndefined();
    expect(released).toHaveBeenCalledExactlyOnceWith(original.id);
    deletion.undo();
    await deletion.completion;
    const restored = service.getArtisItem(original.id) as TestParticleItem;

    expect(restored).not.toBe(original);
    expect(restored.property.density).toBe(0.8);
    service.releaseCustomItems([original]);
    expect(released).toHaveBeenCalledTimes(1);
    service.releaseCustomItems();
    service.releaseCustomItems();
    expect(released.mock.calls.map(([id]) => id)).toEqual([original.id, copy.id, restored.id]);
  });

  it('导出 JSON 后恢复领域属性，并将后续编辑写回场景', async () => {
    const { service, store, renderer, io, addRuntime } = fixture();

    service.createItemCore(new TestParticleItem({ id: 'test-particle', name: 'Particle', property: { density: 0.3 } }).toSchema());
    const original = service.getArtisItem('test-particle') as TestParticleItem;
    const exported = JSON.parse(JSON.stringify(io.createSceneByItemIds(original.id))) as spec.JSONScene;
    const definition = exported.items.find(item => item.id === original.id)!;
    const serializedComponent = exported.components.find(component => component.id === definition.components[0].id)!;

    expect(serializedComponent).toMatchObject({ fills: [{ color: { a: 0.3 } }] });
    expect(readArtisItemSchema(definition, new Set(['test-particle']))).toMatchObject({ type: 'test-particle', property: { density: 0.3 } });
    service.removeItem(original.id);
    const { playerItem, component } = addRuntime(original.id, definition);

    component.fromData(serializedComponent as spec.ShapeComponentData);
    const restored = service.readCustomItem(playerItem) as TestParticleItem;

    expect(restored).toBeInstanceOf(TestParticleItem);
    expect(restored.property.density).toBe(0.3);
    store.items.push(restored);
    service.bindRuntimeItem(restored);
    const scenes = new SceneEditorStore();

    scenes.addScene({ id: 'scene', scene: exported, items: store.items, source: 'origin', contentSize: [100, 100] });
    scenes.setActiveScene('scene');
    const scene = scenes.getMutableEntry()!.scene;
    const sync = new JsonSceneSyncService({ store: scenes, renderer, serializeCustomItem: item => service.serializeCustomItem(item) });

    sync.captureBaseline(scene, store.items);
    const command = new ItemUpdatePropertyCommand({ itemId: restored.id, property: { density: 0.6 }, store, itemService: service });

    command.execute();
    await command.completion;
    sync.syncDirty(store.items);

    expect(scene.components.find(data => data.id === serializedComponent.id)).toMatchObject({ fills: [{ color: { a: 0.6 } }] });
    const updated = scene.items.find(item => item.id === definition.id)!;

    expect(readArtisItemSchema(updated, new Set(['test-particle']))).toMatchObject({ property: { density: 0.6 } });
  });
});
