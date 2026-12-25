import { it, vi, expect, describe } from 'vitest';
import { registerEditingCommands } from '../../../src/artis/wiring/register-commands';
import { registerImageCommands } from '../../../src/artis/wiring/register-commands';
import type {
  MaskSetConfigureCommand} from '../../../src/core';
import {
  AssetImportCommand,
  AssetImportService,
  TransformMoveCommand,
  VideoSetSourceCommand,
  GeneratorCreateCommand,
  SpriteSetSourceCommand,
  ItemCreatePlacedCommand,
  ItemUpdateExtensionCommand,
  SpriteCreateFromCutCommand,
  StateItemCreateSessionCommand,
} from '../../../src/core';
import { ArtisItemType } from '../../../src/core/item';
import { registerBaseCommands, COMMAND_TARGET_ID_EXTRACTORS } from '../../../src/artis/wiring/register-commands';
import type { RegisterCommandsContext } from '../../../src/artis/wiring/register-commands';
import { GeneratorType } from '../../../src/core/types';
import { Box2, Vector2, ItemCreateType } from '../../../src/shared';

type Factory = (args: unknown) => unknown

function createFixture () {
  const source = {
    id: 'source',
    type: ArtisItemType.SPRITE,
    name: 'source',
    property: {
      image: 'https://cdn/source.png',
      width: 200,
      height: 100,
      position: [10, 20],
      scale: [1, 1],
    },
    getAllExtension: vi.fn(() => ({ old: true })),
    clearExtension: vi.fn(),
    setExtensions: vi.fn(),
    toSchema: vi.fn(() => ({
      type: ArtisItemType.SPRITE,
      id: 'source',
      property: {
        image: 'https://cdn/source.png',
        width: 200,
        height: 100,
        position: [10, 20],
        scale: [1, 1],
      },
    })),
  };
  const store = { items: [source] };
  const getInitPosition = vi.fn((
    nodes: { id: string; nodeSize: Vector2 }[],
    _options: { rowAnchor: Vector2; rowScale: Vector2 },
  ) => nodes.map(({ id }) => ({ id, position: [50, 60] as [number, number] })));
  const pixelBox = new Box2(new Vector2(10, 20), new Vector2(210, 120));
  const viewBox = new Box2(new Vector2(-1, -1), new Vector2(1, 1));
  const itemService = {
    assertElementIdUnique: vi.fn(),
    toElementId: vi.fn((id: string) => id.replace('runtime:', '')),
    toVfxItemId: vi.fn((id: string) => `runtime:${id}`),
    getArtisItem: vi.fn((id: string) => store.items.find(item => item.id === id)),
    getInitPosition,
    getPixelBox: vi.fn(() => pixelBox.clone()),
    getViewBox: vi.fn(() => viewBox.clone()),
  };
  const selection = {
    getSelectedIds: vi.fn(() => ['runtime:old']),
    setSelectedItems: vi.fn(),
  };
  const maskGizmo = { clearMask: vi.fn(), setMode: vi.fn() };
  const gizmoManager = {
    configs: { set: vi.fn() },
    get: vi.fn((id: string) => id === 'mask' ? maskGizmo : undefined),
  };
  const states = {
    activeState: { id: 'move' },
    activate: vi.fn(),
  };
  const factories = new Map<string, Factory>();
  const commandService = {
    registerCommand: vi.fn((id: string, factory: Factory) => factories.set(id, factory)),
  };
  const assetImportService = new AssetImportService();
  const viewService = { fitToBox: vi.fn() };
  let createType = ItemCreateType.FRAME;

  const context = {
    commandService,
    getItemService: () => itemService,
    store,
    getSelection: () => selection,
    getGizmoManager: () => gizmoManager,
    viewService,
    getStateManager: () => states,
    getItemCreateType: () => createType,
    setItemCreateType: (value: ItemCreateType) => {
      createType = value;
    },
    subscribeItemCreated: () => () => undefined,
    subscribeDispose: () => () => undefined,
    assetImportService,
  } as unknown as RegisterCommandsContext;

  registerBaseCommands(context);
  registerEditingCommands(context);
  registerImageCommands(context);

  return {
    factories,
    itemService,
    selection,
    maskGizmo,
    gizmoManager,
    states,
    getInitPosition,
    pixelBox,
    viewService,
    dispose: () => {
      assetImportService.dispose();
    },
  };
}

describe('Command registry wiring', () => {
  it('viewport fit 命令统一消费 pixel-space Box2', () => {
    const fixture = createFixture();
    const fitItems = fixture.factories.get('viewport.fitToItems') as (args: { itemIds: string[] }) => { execute: () => void };
    const fitBox = fixture.factories.get('viewport.fitToBox') as (args: { box?: Box2 }) => { execute: () => void };

    fitItems({ itemIds: ['source'] }).execute();
    expect(fixture.itemService.getPixelBox).toHaveBeenCalledWith('source');
    expect(fixture.itemService.getViewBox).not.toHaveBeenCalled();
    expect(fixture.viewService.fitToBox).toHaveBeenLastCalledWith(fixture.pixelBox, undefined);

    fixture.itemService.getPixelBox.mockClear();
    fitBox({}).execute();
    expect(fixture.itemService.getPixelBox).toHaveBeenCalledWith('source');
    expect(fixture.itemService.getViewBox).not.toHaveBeenCalled();

    fixture.dispose();
  });

  it('注册当前命令 ID，并为元素写命令提供准确 target extractor', () => {
    const fixture = createFixture();

    expect([...fixture.factories.keys()]).toEqual(expect.arrayContaining([
      'transform.move',
      'item.updateExtension',
      'mask.setConfigure',
      'item.createPlaced',
      'state.itemCreateSession',
      'generator.create',
      'asset.import',
      'sprite.createFromCut',
      'sprite.setSource',
      'video.setSource',
    ]));
    expect(COMMAND_TARGET_ID_EXTRACTORS['item.delete']?.({ itemId: 'a' })).toEqual(['a']);
    expect(COMMAND_TARGET_ID_EXTRACTORS['item.delete']?.({ itemIds: ['a', 'b'] })).toEqual(['a', 'b']);
    expect(COMMAND_TARGET_ID_EXTRACTORS['transform.move']?.({ itemIds: ['a', 'b'] })).toEqual(['a', 'b']);
    expect(COMMAND_TARGET_ID_EXTRACTORS['item.updateExtension']?.({ itemId: 'a' })).toEqual(['a']);
    expect(COMMAND_TARGET_ID_EXTRACTORS['sprite.createFromCut']?.({ sourceItemId: 'source' })).toEqual(['source']);
    expect(COMMAND_TARGET_ID_EXTRACTORS['sprite.setSource']?.({ itemId: 'source' })).toEqual(['source']);
    expect(COMMAND_TARGET_ID_EXTRACTORS['video.setSource']?.({ itemId: 'video' })).toEqual(['video']);

    fixture.dispose();
  });

  it('factory 只接收公开 Input，并注入服务、Selection、State 与落位适配', () => {
    const fixture = createFixture();
    const factory = (id: string): Factory => fixture.factories.get(id)!;

    const move = factory('transform.move')({
      itemIds: ['runtime:source', 'runtime:source'],
      deltaPosition: [3, 4],
    }) as TransformMoveCommand;

    expect(move).toBeInstanceOf(TransformMoveCommand);
    expect(move.itemIds).toEqual(['source']);

    const extension = factory('item.updateExtension')({
      itemId: 'source',
      extension: { next: true },
      mode: 'merge',
    });

    expect(extension).toBeInstanceOf(ItemUpdateExtensionCommand);

    const placed = factory('item.createPlaced')({
      schema: {
        type: ArtisItemType.FRAME,
        property: { width: 300, height: 200, children: [] },
      },
      placement: {
        mode: 'auto',
        options: { rowAnchor: [1, 2], rowScale: [3, 4] },
      },
      select: true,
    });

    expect(placed).toBeInstanceOf(ItemCreatePlacedCommand);
    const [nodes, options] = fixture.getInitPosition.mock.calls[0];

    expect(nodes).toHaveLength(1);
    expect(nodes[0].id).toBe((placed as ItemCreatePlacedCommand).schema.id);
    expect(nodes[0].nodeSize).toBeInstanceOf(Vector2);
    expect(nodes[0].nodeSize.toArray()).toEqual([300, 200]);
    expect(options.rowAnchor.toArray()).toEqual([1, 2]);
    expect(options.rowScale.toArray()).toEqual([3, 4]);

    expect(factory('state.itemCreateSession')({ createType: ItemCreateType.FRAME }))
      .toBeInstanceOf(StateItemCreateSessionCommand);
    expect(factory('generator.create')({
      mode: 'direct',
      generatorType: GeneratorType.IMAGE,
    })).toBeInstanceOf(GeneratorCreateCommand);
    expect(factory('asset.import')({
      kind: 'image',
      source: { type: 'url', url: 'https://cdn/image.png' },
    })).toBeInstanceOf(AssetImportCommand);
    expect(factory('sprite.createFromCut')({
      sourceItemId: 'source',
      cropBox: { x: 0, y: 0, width: 1, height: 1 },
    })).toBeInstanceOf(SpriteCreateFromCutCommand);
    expect(factory('sprite.setSource')({
      itemId: 'source',
      newImageUrl: 'https://cdn/next.png',
    })).toBeInstanceOf(SpriteSetSourceCommand);
    expect(factory('video.setSource')({
      itemId: 'video',
      newVideoUrl: 'https://cdn/next.mp4',
    })).toBeInstanceOf(VideoSetSourceCommand);

    fixture.dispose();
  });

  it('mask.setConfigure 通过 Gizmo/State 适配器按 Command 顺序执行', () => {
    const fixture = createFixture();
    const command = fixture.factories.get('mask.setConfigure')!({
      config: { brushSize: 24 },
      status: 'open',
      clear: true,
      mode: 'box-erase',
    }) as MaskSetConfigureCommand;

    command.execute();

    expect(fixture.gizmoManager.configs.set).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'tool.mask' }),
      { brushSize: 24 },
    );
    expect(fixture.states.activate).toHaveBeenCalledWith('imageMask', { brushSize: 24 });
    expect(fixture.maskGizmo.clearMask).toHaveBeenCalledOnce();
    expect(fixture.maskGizmo.setMode).toHaveBeenCalledWith('box-erase');

    fixture.dispose();
  });
});
