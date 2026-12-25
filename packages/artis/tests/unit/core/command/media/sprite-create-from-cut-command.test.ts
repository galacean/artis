import { it, vi, expect, describe } from 'vitest';
import type { SpriteCutEncoder } from '../../../../../src/core/command/commands/media/sprite-create-from-cut-command';
import { ItemDiagnosticsService } from '../../../../../src/core/service/item/item-diagnostics-service';
import { SpriteCreateFromCutCommand } from '../../../../../src/core/command';
import type { SpriteCreateFromCutCommandInput } from '../../../../../src/core/command';
import { ArtisItemType } from '../../../../../src/core/item';
import type { ArtisItem } from '../../../../../src/core/item';
import { AssetImportService } from '../../../../../src/core/service';
import type { ItemService } from '../../../../../src/core/service';
import type {
  ItemSchema,
  SpriteItemSchema,
  ArtisAssetImportProvider,
} from '../../../../../src/core/types';

const fakeFile = (name: string) => ({ name, type: 'image/png', size: 128 }) as File;

function clone<T> (value: T): T {
  return structuredClone(value);
}

function spriteSchema (overrides: Partial<SpriteItemSchema> = {}): SpriteItemSchema {
  return {
    type: ArtisItemType.SPRITE,
    id: 'source',
    name: '源图片',
    property: {
      image: 'https://cdn/source.png',
      width: 200,
      height: 100,
      position: [10, 20],
      scale: [-2, 0.5],
      sizeMode: 'fixed',
    },
    ...overrides,
  };
}

type MutableItem = {
  id: string;
  type: ItemSchema['type'];
  name?: string;
  parentId?: string;
  extension?: Record<string, unknown>;
  property: Record<string, unknown>;
  toSchema(withParent?: boolean): ItemSchema;
}

function itemFromSchema (schema: ItemSchema, keepParent: boolean): MutableItem {
  const item: MutableItem = {
    id: schema.id!,
    type: schema.type,
    name: schema.name,
    parentId: keepParent ? schema.parentId : undefined,
    extension: schema.extension === undefined ? undefined : clone(schema.extension),
    property: clone(schema.property),
    toSchema: (withParent?: boolean) => ({
      type: item.type,
      id: item.id,
      name: item.name,
      parentId: withParent ? item.parentId : undefined,
      extension: item.extension === undefined ? undefined : clone(item.extension),
      property: clone(item.property),
    }) as ItemSchema,
  };

  return item;
}

function containerSchema (type: ArtisItemType.FRAME | ArtisItemType.GROUP): ItemSchema {
  return type === ArtisItemType.FRAME
    ? {
      type,
      id: 'parent',
      property: { width: 500, height: 400, position: [0, 0], children: ['source'] },
    }
    : {
      type,
      id: 'parent',
      property: { position: [0, 0], children: ['source'] },
    };
}

function createFixture (options: {
  creationError?: Error;
  creationTask?: Promise<void>;
  source?: ItemSchema;
  parentType?: ArtisItemType.FRAME | ArtisItemType.GROUP;
  provider?: ArtisAssetImportProvider;
  replaceSource?: (id: string, url: string) => Promise<boolean>;
} = {}) {
  const sourceSchema = options.source ?? spriteSchema(options.parentType ? { parentId: 'parent' } : {});
  const items: MutableItem[] = [];

  if (options.parentType) {
    items.push(itemFromSchema(containerSchema(options.parentType), true));
  }
  items.push(itemFromSchema(sourceSchema, true));
  const loadErrors = new Map<string, Error>();
  let selected = ['old-selection'];

  const diagnostics = new ItemDiagnosticsService();
  const rawService = {
    withFailureSink: diagnostics.withFailureSink.bind(diagnostics),
    captureMutationSink: vi.fn(() => undefined),
    assertElementIdUnique: vi.fn((id: string) => {
      if (items.some(item => item.id === id)) {
        throw new Error(`duplicate ${id}`);
      }
    }),
    createItemCore: vi.fn((schema: ItemSchema) => {
      const item = itemFromSchema(schema, false);

      items.push(item);
      const sink = diagnostics.captureFailureSink();
      const failure = options.creationError;
      const resourcePromise = failure === undefined ? undefined : (options.creationTask ?? Promise.resolve()).then(() => {
        sink?.({ error: failure, itemId: item.id, resource: {} });
      });

      return { id: item.id, resourcePromise };
    }),
    removeItem: vi.fn((id: string) => {
      const index = items.findIndex(item => item.id === id);

      if (index < 0) {
        return;
      }
      items.splice(index, 1);
      for (const item of items) {
        const children = item.property.children;

        if (Array.isArray(children)) {
          item.property.children = children.filter(childId => childId !== id);
        }
      }
    }),
    getArtisItem: vi.fn((id: string) => items.find(item => item.id === id) as unknown as ArtisItem),
    getItemSchema: vi.fn((id: string, withParent?: boolean) =>
      items.find(item => item.id === id)?.toSchema(withParent)),
    updateItemTransform: vi.fn((id: string, transform: Record<string, unknown>) => {
      const item = items.find(candidate => candidate.id === id);

      if (item) {
        Object.assign(item.property, clone(transform));
      }
    }),
    replaceSourceSilent: vi.fn(async (id: string, url: string) => {
      if (options.replaceSource) {
        return options.replaceSource(id, url);
      }
      const item = items.find(candidate => candidate.id === id);

      if (!item) {
        return false;
      }
      item.property.image = url;

      return true;
    }),
    getLoadError: vi.fn((id: string) => loadErrors.get(id) ?? null),
    markResourceImportFailed: vi.fn((id: string, error: Error) => {
      loadErrors.set(id, error);
    }),
    cancelResourceImport: vi.fn(),
    emitError: vi.fn(),
    moveItemsToFrame: vi.fn((ids: string[], parentId: string) => {
      const parent = items.find(item => item.id === parentId)!;
      const children = parent.property.children as string[];

      for (const id of ids) {
        const item = items.find(candidate => candidate.id === id);

        if (item) {
          item.parentId = parentId;
        }
        if (!children.includes(id)) {
          children.push(id);
        }
      }
    }),
    restoreGroupChildren: vi.fn((parentId: string, children: string[], movedIds: string[]) => {
      const parent = items.find(item => item.id === parentId)!;

      parent.property.children = [...children];
      for (const id of movedIds) {
        const item = items.find(candidate => candidate.id === id);

        if (item) {
          item.parentId = parentId;
        }
      }
    }),
  };
  const assetImportService = new AssetImportService({ provider: options.provider });
  const applySelection = vi.fn((ids: string[]) => {
    selected = [...ids];
  });

  return {
    items,
    rawService,
    itemService: rawService as unknown as ItemService,
    assetImportService,
    applySelection,
    getSelectedIds: () => [...selected],
    selected: () => selected,
    toSelectionId: (id: string) => `runtime:${id}`,
  };
}

function createCommand (
  fixture: ReturnType<typeof createFixture>,
  input: Partial<SpriteCreateFromCutCommandInput> = {},
  encodeCut: SpriteCutEncoder = vi.fn(async () => ({
    file: fakeFile('cut.png'),
    pixelSize: { width: 100, height: 80 },
  })),
): SpriteCreateFromCutCommand {
  return new SpriteCreateFromCutCommand({
    sourceItemId: 'source',
    cropBox: { x: 0, y: 0, width: 1, height: 1 },
    ...input,
    itemService: fixture.itemService,
    assetImportService: fixture.assetImportService,
    encodeCut,
    getSelectedIds: fixture.getSelectedIds,
    applySelection: fixture.applySelection,
    toSelectionId: fixture.toSelectionId,
  });
}

describe('SpriteCreateFromCutCommand', () => {
  it('规范化裁切框并按源 scale 在右侧创建新 Sprite，源元素保持不变', async () => {
    const uploadAsset = vi.fn(async () => ({ url: 'https://cdn/cut.png' }));
    const fixture = createFixture({ provider: { uploadAsset } });
    const sourceBefore = clone(fixture.items[0].toSchema(true));
    const encodeCut = vi.fn(async () => ({
      file: fakeFile('cut.png'),
      pixelSize: { width: 500, height: 400 },
    }));
    const command = createCommand(fixture, {
      cropBox: { x: -0.1, y: 0.2, width: 0.6, height: 1 },
      gap: 20,
    }, encodeCut);

    command.execute();
    const created = fixture.items.find(item => item.id === command.createdId)!;

    expect(created.property).toMatchObject({
      image: '',
      width: 100,
      height: 80,
      position: [330, 15],
      scale: [-2, 0.5],
      sizeMode: 'fixed',
    });
    expect(fixture.selected()).toEqual([`runtime:${command.createdId}`]);

    await command.completion;

    expect(encodeCut).toHaveBeenCalledWith(expect.objectContaining({
      imageUrl: 'https://cdn/source.png',
      cropBox: { x: 0, y: 0.2, width: 0.5, height: 0.8 },
      signal: expect.any(AbortSignal),
    }));
    expect(uploadAsset).toHaveBeenCalledWith(expect.objectContaining({ kind: 'image' }));
    expect(created.property.image).toBe('https://cdn/cut.png');
    expect(command.finalUrl).toBe('https://cdn/cut.png');
    expect(fixture.items[0].toSchema(true)).toEqual(sourceBefore);
  });

  it('成功后 undo/redo 使用最终 Schema，不重复裁切或上传', async () => {
    const uploadAsset = vi.fn(async () => ({ url: 'https://cdn/final.png' }));
    const encodeCut = vi.fn(async () => ({
      file: fakeFile('cut.png'),
      pixelSize: { width: 200, height: 100 },
    }));
    const fixture = createFixture({ provider: { uploadAsset } });
    const command = createCommand(fixture, {}, encodeCut);

    command.execute();
    await command.completion;
    const stableId = command.createdId;

    command.undo();
    expect(fixture.items.map(item => item.id)).toEqual(['source']);
    expect(fixture.selected()).toEqual(['old-selection']);

    command.redo();
    await command.completion;

    expect(command.createdId).toBe(stableId);
    expect(fixture.items.find(item => item.id === stableId)?.property.image).toBe('https://cdn/final.png');
    expect(encodeCut).toHaveBeenCalledTimes(1);
    expect(uploadAsset).toHaveBeenCalledTimes(1);
    expect(command.serializeReplay().replayable).toBe(false);
  });

  it.each([ArtisItemType.FRAME, ArtisItemType.GROUP] as const)(
    '重连 %s 父级并重新应用局部 transform，同时声明 children/property 事件',
    async parentType => {
      const fixture = createFixture({
        parentType,
        provider: { uploadAsset: async () => ({ url: 'https://cdn/cut.png' }) },
      });
      const command = createCommand(fixture);

      command.execute();
      await command.completion;

      const created = fixture.items.find(item => item.id === command.createdId)!;

      expect(created.parentId).toBe('parent');
      expect(fixture.items[0].property.children).toContain(command.createdId);
      expect(fixture.rawService.updateItemTransform).toHaveBeenCalledWith(command.createdId, {
        position: [430, 20],
        width: 200,
        height: 100,
        scale: [-2, 0.5],
      }, undefined);
    },
  );

  it('编码失败保留错误占位，redo 不重复编码', async () => {
    const failure = new Error('encode failed');
    const uploadAsset = vi.fn(async () => ({ url: 'unused' }));
    const fixture = createFixture({ provider: { uploadAsset } });
    const encodeCut = vi.fn(() => {
      throw failure;
    }) as SpriteCutEncoder;
    const command = createCommand(fixture, {}, encodeCut);

    command.execute();
    await expect(command.completion).resolves.toBeUndefined();

    expect(command.error).toBe(failure);
    expect(command.failure).toMatchObject({
      error: failure,
      code: 'asset-import-failed',
      stage: 'asset-import',
      itemId: command.createdId,
      resourceUrl: 'https://cdn/source.png',
    });
    expect(fixture.items.find(item => item.id === command.createdId)?.property.image).toBe('');
    expect(fixture.rawService.markResourceImportFailed).toHaveBeenCalledWith(
      command.createdId,
      failure,
      'sprite.createFromCut',
      'https://cdn/source.png',
    );
    expect(uploadAsset).not.toHaveBeenCalled();

    command.undo();
    command.redo();
    await command.completion;
    expect(encodeCut).toHaveBeenCalledTimes(1);
    expect(command.failure).toMatchObject({ error: failure, itemId: command.createdId });
  });

  it('cancel 拦截晚到上传结果，保留占位且不发布失败', async () => {
    let resolveUpload!: (result: { url: string }) => void;
    const uploadAsset = vi.fn(() => new Promise<{ url: string }>(resolve => {
      resolveUpload = resolve;
    }));
    const fixture = createFixture({ provider: { uploadAsset } });
    const command = createCommand(fixture);

    command.execute();
    await vi.waitFor(() => expect(uploadAsset).toHaveBeenCalledTimes(1));
    const completion = command.completion;

    command.cancel();
    resolveUpload({ url: 'https://cdn/late.png' });
    await completion;

    expect(fixture.items.find(item => item.id === command.createdId)?.property.image).toBe('');
    expect(fixture.rawService.replaceSourceSilent).not.toHaveBeenCalled();
    expect(fixture.rawService.cancelResourceImport).toHaveBeenCalledWith(command.createdId);
    expect(fixture.rawService.markResourceImportFailed).not.toHaveBeenCalled();
    expect(command.error).toBeUndefined();
  });

  it('构造期拒绝非 Sprite、空 URL、无交集裁切框和非法 gap', () => {
    const nonSprite = createFixture({
      source: {
        type: ArtisItemType.TEXT,
        id: 'source',
        property: {
          text: 'text',
          width: 100,
          position: [0, 0],
          fontSize: 20,
          fontFamily: 'Arial',
          lineHeight: 24,
          color: [1, 1, 1, 1],
        },
      },
    });

    expect(() => createCommand(nonSprite)).toThrow('必须为 Sprite');

    const emptyUrl = createFixture({ source: spriteSchema({ property: {
      image: '', width: 100, height: 100, position: [0, 0], scale: [1, 1],
    } }) });

    expect(() => createCommand(emptyUrl)).toThrow('canonical image URL');

    const fixture = createFixture();

    expect(() => createCommand(fixture, {
      cropBox: { x: 2, y: 2, width: 0.5, height: 0.5 },
    })).toThrow('没有有效交集');
    expect(() => createCommand(fixture, { gap: -1 })).toThrow('gap');
  });

  it('redo 子创建 resolve+404 时向外返回详情，下一次成功重做清空旧错误', async () => {
    const options: NonNullable<Parameters<typeof createFixture>[0]> = { provider: { uploadAsset: async () => ({ url: 'https://cdn/final.png' }) } };
    const fixture = createFixture(options);
    const command = createCommand(fixture);

    command.execute();
    await command.completion;
    command.undo();
    options.creationError = Object.assign(new Error('expired resource'), { status: 404, resourceUrl: 'https://cdn/expired.png' });
    command.redo();
    await expect(command.completion).resolves.toBeUndefined();
    expect(command.failure).toMatchObject({ error: options.creationError, status: 404, itemId: command.createdId });
    command.undo();
    options.creationError = undefined;
    command.redo();
    await command.completion;
    expect(command.failures).toEqual([]);
  });

  it('旧 redo 晚到的失败不污染 undo 后的新 redo', async () => {
    let finish!: () => void;
    const options: NonNullable<Parameters<typeof createFixture>[0]> = { provider: { uploadAsset: async () => ({ url: 'https://cdn/final.png' }) } };
    const fixture = createFixture(options);
    const command = createCommand(fixture);

    command.execute();
    await command.completion;
    command.undo();
    options.creationError = new Error('old redo failed');
    options.creationTask = new Promise<void>(resolve => { finish = resolve; });
    command.redo();
    const oldCompletion = command.completion;

    command.undo();
    options.creationError = undefined;
    options.creationTask = undefined;
    command.redo();
    await command.completion;
    finish();
    await oldCompletion;
    expect(command.failures).toEqual([]);
  });

});
