import { RenderingData, RendererComponent, SceneRendering, VFXItem } from '@galacean/effects';
import type { Composition, Engine } from '@galacean/effects';
import { expect, it, vi } from 'vitest';
import { ItemSetVisibilityCommand } from '../../../../../src/core/command';
import { syncSceneRenderOrder } from '../../../../../src/core/renderer/player/sync-scene-render-order';
import type { ItemService } from '../../../../../src/core/service';

it('显隐和撤销重做保留图层优先级及外部覆盖层顺序', () => {
  const engine = { effectsObjectServer: { registerObject: vi.fn(), objectsCache: {} } } as unknown as Engine;
  const sceneRoot = new VFXItem(engine) as VFXItem & { beginPlay: () => void };
  const sceneRendering = new SceneRendering();
  const composition = {
    engine,
    root: sceneRoot,
    sceneRoot,
    sceneRendering,
    sceneTicking: { addComponent: vi.fn(), removeComponent: vi.fn() },
  } as unknown as Composition;

  sceneRoot.composition = composition;

  const group = new VFXItem(engine);
  const addRenderer = (parent: VFXItem, name: string, priority = 0): RendererComponent => {
    const node = new VFXItem(engine);

    node.name = name;
    node.setParent(parent);
    const component = node.addComponent(RendererComponent);

    component.priority = priority;

    return component;
  };
  const overlay = addRenderer(sceneRoot, 'overlay', 5);

  group.setParent(sceneRoot);
  const background = addRenderer(group, 'background');
  const foreground = addRenderer(group, 'foreground');

  sceneRoot.beginPlay();
  syncSceneRenderOrder(composition, [{ vfxItemId: group.getInstanceId() }]);
  const enableForeground = vi.spyOn(foreground, 'onEnable');
  const item = { visible: true };
  const itemService = {
    getArtisItem: () => item,
    findPlayerItemById: () => background.item,
    setItemVisibility (id: string, visible: boolean) {
      item.visible = visible;
      background.item.setVisible(visible);
    },
  } as unknown as ItemService;
  const makeCommand = (visible: boolean) => new ItemSetVisibilityCommand({ itemService, itemIds: ['background'], visible });
  const getRenderOrder = () => {
    const data = new RenderingData();

    sceneRendering.collect(data);

    const names: string[] = [];

    for (const renderer of data.renderList.objects) {
      names.push(renderer.item.name);
    }

    return names;
  };
  const expectedOrder = ['background', 'foreground', 'overlay'];

  expect(getRenderOrder()).toEqual(expectedOrder);

  const hide = makeCommand(false);

  hide.execute();
  expect(getRenderOrder()).toEqual(['foreground', 'overlay']);
  hide.undo();
  expect(getRenderOrder()).toEqual(expectedOrder);
  hide.redo();
  expect(getRenderOrder()).toEqual(['foreground', 'overlay']);

  const show = makeCommand(true);

  show.execute();
  expect(getRenderOrder()).toEqual(expectedOrder);
  show.undo();
  expect(getRenderOrder()).toEqual(['foreground', 'overlay']);
  show.redo();
  expect(getRenderOrder()).toEqual(expectedOrder);
  expect(background.item.orderInParent).toBe(0);
  expect([background.priority, foreground.priority, overlay.priority]).toEqual([2, 3, 5]);
  expect(enableForeground).not.toHaveBeenCalled();
});
