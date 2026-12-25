import { it, vi, expect, describe, expectTypeOf } from 'vitest';
import { ItemDiagnosticsService } from '../../../../../src/core/service/item/item-diagnostics-service';
import { AssetType } from '../../../../../src/core/asset';
import { AssetImportCommand } from '../../../../../src/core/command';
import type { AssetImportCommandInput } from '../../../../../src/core/command';
import { ArtisItemType } from '../../../../../src/core/item';
import type { ArtisItem } from '../../../../../src/core/item';
import { AssetImportService } from '../../../../../src/core/service';
import type { ItemService } from '../../../../../src/core/service';
import type {
  ItemSchema,
  AssetImportKind,
  VideoItemProperty,
  SpriteItemProperty,
  EffectsItemProperty,
  ItemInitPositionNode,
  ArtisAssetImportProvider,
} from '../../../../../src/core/types';

const fakeFile = (name: string, type = 'application/octet-stream') => ({
  name,
  type,
  size: 128,
}) as File;

function clone<T> (value: T): T {
  return structuredClone(value);
}

function createFixture (options: {
  creationError?: Error;
  creationTask?: Promise<void>;
  provider?: ArtisAssetImportProvider;
  probeImageSize?: () => Promise<{ width: number; height: number }>;
  probeVideoSize?: () => Promise<{ width: number; height: number }>;
  replaceSource?: (id: string, url: string) => Promise<boolean>;
} = {}) {
  const items: ArtisItem[] = [];
  let selected = ['old-selection'];
  const loadErrors = new Map<string, Error>();
  const diagnostics = new ItemDiagnosticsService();
  const service = {
    withFailureSink: diagnostics.withFailureSink.bind(diagnostics),
    captureMutationSink: vi.fn(() => undefined),
    assertElementIdUnique: vi.fn((id: string) => {
      if (items.some(item => item.id === id)) {
        throw new Error(`duplicate ${id}`);
      }
    }),
    createItemCore: vi.fn((schema: ItemSchema) => {
      const id = schema.id!;
      const item = {
        id,
        type: schema.type,
        name: schema.name,
        parentId: undefined,
        property: clone(schema.property),
        toSchema: (withParent?: boolean) => ({
          type: item.type,
          id: item.id,
          name: item.name,
          parentId: withParent ? item.parentId : undefined,
          extension: schema.extension === undefined ? undefined : clone(schema.extension),
          property: clone(item.property),
        }) as ItemSchema,
      } as unknown as ArtisItem;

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

      if (index >= 0) {
        items.splice(index, 1);
      }
    }),
    getArtisItem: vi.fn((id: string) => items.find(item => item.id === id)),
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
      const key = item.type === ArtisItemType.SPRITE
        ? 'image'
        : item.type === ArtisItemType.VIDEO ? 'video' : 'effects'

      ; (item.property as unknown as Record<string, unknown>)[key] = url;

      return true;
    }),
    getLoadError: vi.fn((id: string) => loadErrors.get(id) ?? null),
    markResourceImportFailed: vi.fn((id: string, error: Error) => {
      loadErrors.set(id, error);
    }),
    cancelResourceImport: vi.fn(),
    emitError: vi.fn(),
    moveItemsToFrame: vi.fn((ids: string[], parentId: string) => {
      ids.forEach(id => {
        const item = items.find(candidate => candidate.id === id);

        if (item) {
          item.parentId = parentId;
        }
      });
    }),
    restoreGroupChildren: vi.fn(),
  } as unknown as ItemService;
  const createObjectURL = vi.fn((file: File) => `blob:${file.name}`);
  const revokeObjectURL = vi.fn();
  const assetImportService = new AssetImportService({
    provider: options.provider,
    probeImageSize: options.probeImageSize ?? (async () => ({ width: 640, height: 360 })),
    probeVideoSize: options.probeVideoSize ?? (async () => ({ width: 1920, height: 1080 })),
    createObjectURL,
    revokeObjectURL,
  });
  const getInitPosition = vi.fn((nodes: ItemInitPositionNode[]) => nodes.map(({ id }) => ({ id, position: [100, 200] as [number, number] })));
  const applySelection = vi.fn((ids: string[]) => {
    selected = [...ids];
  });

  return {
    items,
    service,
    assetImportService,
    getInitPosition,
    applySelection,
    getSelectedIds: () => [...selected],
    selected: () => selected,
    toSelectionId: (id: string) => `runtime:${id}`,
    createObjectURL,
    revokeObjectURL,
  };
}

function createCommand (
  input: AssetImportCommandInput,
  fixture: ReturnType<typeof createFixture>,
): AssetImportCommand {
  return new AssetImportCommand({
    ...input,
    itemService: fixture.service,
    assetImportService: fixture.assetImportService,
    getInitPosition: fixture.getInitPosition,
    getSelectedIds: fixture.getSelectedIds,
    applySelection: fixture.applySelection,
    toSelectionId: fixture.toSelectionId,
  });
}

describe('AssetImportCommand', () => {
  it('URL image 创建空资源占位，探测后串行落位并应用最终 URL', async () => {
    const fixture = createFixture();
    const command = createCommand({
      kind: 'image',
      source: { type: 'url', url: 'https://cdn/source.png' },
      schema: { extension: { from: 'test' } },
    }, fixture);

    command.execute();

    expect(fixture.items).toHaveLength(1);
    expect(fixture.items[0].property).toMatchObject({
      image: '',
      width: 300,
      height: 300,
      position: [0, 0],
    });
    expect(fixture.selected()).toEqual([`runtime:${command.createdId}`]);

    await command.ready;
    expect(fixture.getInitPosition).toHaveBeenCalledWith(
      [{ id: command.createdId, nodeSize: { width: 640, height: 360 } }],
      { excludeIds: [command.createdId] },
    );
    expect(fixture.items[0].property).toMatchObject({
      width: 640,
      height: 360,
      position: [100, 200],
    });

    await command.completion;
    expect((fixture.items[0].property as SpriteItemProperty).image).toBe('https://cdn/source.png');
    expect(command.finalUrl).toBe('https://cdn/source.png');
    expect(command.error).toBeUndefined();
    expect(command.serializeReplay()).toMatchObject({
      args: {
        kind: 'image',
        source: { type: 'url', url: 'https://cdn/source.png' },
        placement: { mode: 'preserve' },
      },
      replayable: true,
    });
  });

  it('File video 使用 Blob URL 探测、Provider 上传并在完成后回收 URL', async () => {
    const uploadAsset = vi.fn(async () => ({ url: 'https://cdn/final.mp4' }));
    const fixture = createFixture({ provider: { uploadAsset } });
    const file = fakeFile('local.mp4', 'video/mp4');
    const command = createCommand({
      kind: 'video',
      source: { type: 'file', file },
      schema: { property: { muted: false } },
    }, fixture);

    command.execute();
    await command.ready;
    await command.completion;

    expect(fixture.createObjectURL).toHaveBeenCalledWith(file);
    expect(uploadAsset).toHaveBeenCalledWith({
      kind: 'video',
      file,
      signal: expect.any(AbortSignal),
    });
    expect(fixture.revokeObjectURL).toHaveBeenCalledWith('blob:local.mp4');
    expect(fixture.items[0].property).toMatchObject({
      video: 'https://cdn/final.mp4',
      width: 1920,
      height: 1080,
      muted: false,
    });

    command.undo();
    expect(fixture.items).toHaveLength(0);
    expect(fixture.selected()).toEqual(['old-selection']);
    command.redo();
    await command.completion;
    expect((fixture.items[0].property as VideoItemProperty).video).toBe('https://cdn/final.mp4');
    expect(uploadAsset).toHaveBeenCalledTimes(1);
    expect(fixture.createObjectURL).toHaveBeenCalledTimes(1);
  });

  it('Effect File 使用 prepare 的文件和尺寸上传', async () => {
    const preparedFile = fakeFile('prepared.ge');
    const provider: ArtisAssetImportProvider = {
      prepareEffect: vi.fn(async () => ({
        file: preparedFile,
        size: { width: 800, height: 600 },
      })),
      uploadAsset: vi.fn(async () => ({ url: 'https://cdn/effect.ge' })),
    };
    const fixture = createFixture({ provider });
    const sourceFile = fakeFile('source.json');
    const command = createCommand({
      kind: 'effect',
      source: { type: 'file', file: sourceFile },
      placement: { mode: 'auto', options: { layout: 'row' } },
    }, fixture);

    command.execute();
    await command.completion;

    expect(provider.prepareEffect).toHaveBeenCalledWith({
      file: sourceFile,
      signal: expect.any(AbortSignal),
    });
    expect(provider.uploadAsset).toHaveBeenCalledWith({
      kind: 'effect',
      file: preparedFile,
      signal: expect.any(AbortSignal),
    });
    expect(fixture.getInitPosition).toHaveBeenCalledWith(
      [{ id: command.createdId, nodeSize: { width: 800, height: 600 } }],
      { layout: 'row', excludeIds: [command.createdId] },
    );
    expect((fixture.items[0].property as EffectsItemProperty).effects).toBe('https://cdn/effect.ge');
  });

  it('上传失败保留可撤销错误占位、发布错误状态，redo 不重复上传', async () => {
    const failure = new Error('upload failed');
    const uploadAsset = vi.fn(async () => {
      throw failure;
    });
    const fixture = createFixture({ provider: { uploadAsset } });
    const command = createCommand({
      kind: 'image',
      source: { type: 'file', file: fakeFile('bad.png', 'image/png') },
    }, fixture);

    command.execute();
    await command.ready;
    await expect(command.completion).resolves.toBeUndefined();

    expect(command.error).toBe(failure);
    expect(command.failure).toMatchObject({
      error: failure,
      code: 'asset-import-failed',
      stage: 'asset-import',
      itemId: command.createdId,
    });
    expect(fixture.items).toHaveLength(1);
    expect((fixture.items[0].property as SpriteItemProperty).image).toBe('');
    expect(fixture.service.markResourceImportFailed).toHaveBeenCalledWith(
      command.createdId,
      failure,
      'asset.import',
    );
    expect(command.serializeReplay().replayable).toBe(false);

    command.undo();
    command.redo();
    await command.completion;
    expect(fixture.items).toHaveLength(1);
    expect(command.failure).toMatchObject({ error: failure, itemId: command.createdId });
    expect(uploadAsset).toHaveBeenCalledTimes(1);
  });

  it('Provider 拒绝结构化 HTTP 异常时保留消息和状态，失败占位重做仍可读取', async () => {
    const source = { message: 'Forbidden', status: 403, statusText: 'Forbidden', requestUrl: 'https://upload.example.com/image' };
    const uploadAsset = vi.fn().mockRejectedValue(source);
    const fixture = createFixture({ provider: { uploadAsset } });
    const command = createCommand({
      kind: 'image',
      source: { type: 'file', file: fakeFile('denied.png', 'image/png') },
    }, fixture);

    command.execute();
    await expect(command.completion).resolves.toBeUndefined();
    expect(command.failure).toMatchObject({
      status: 403, statusText: 'Forbidden', requestUrl: source.requestUrl,
      itemId: command.createdId, error: { message: source.message },
    });
    expect(fixture.service.markResourceImportFailed).toHaveBeenCalledWith(command.createdId, command.error, 'asset.import');
    command.undo();
    command.redo();
    await command.completion;
    expect(command.failure).toMatchObject({ status: 403, requestUrl: source.requestUrl, error: { message: source.message } });
    expect(uploadAsset).toHaveBeenCalledOnce();
  });

  it('undo 取消 Provider 晚到结果并删除元素，不把取消记录为导入失败', async () => {
    let resolveUpload!: (value: { url: string }) => void;
    const uploadAsset = vi.fn(() => new Promise<{ url: string }>(resolve => {
      resolveUpload = resolve;
    }));
    const fixture = createFixture({ provider: { uploadAsset } });
    const command = createCommand({
      kind: 'image',
      source: { type: 'file', file: fakeFile('slow.png', 'image/png') },
    }, fixture);

    command.execute();
    await command.ready;
    const originalCompletion = command.completion;

    command.undo();
    resolveUpload({ url: 'https://cdn/late.png' });
    await originalCompletion;

    expect(fixture.items).toHaveLength(0);
    expect(fixture.service.replaceSourceSilent).not.toHaveBeenCalled();
    expect(fixture.service.markResourceImportFailed).not.toHaveBeenCalled();
  });

  it('显式 cancel 保留占位并关闭 pending 状态，不产生错误', async () => {
    let resolveUpload!: (value: { url: string }) => void;
    const fixture = createFixture({
      provider: {
        uploadAsset: vi.fn(() => new Promise<{ url: string }>(resolve => {
          resolveUpload = resolve;
        })),
      },
    });
    const command = createCommand({
      kind: 'video',
      source: { type: 'file', file: fakeFile('cancel.mp4', 'video/mp4') },
    }, fixture);

    command.execute();
    await command.ready;
    const completion = command.completion;

    command.cancel();
    resolveUpload({ url: 'https://cdn/ignored.mp4' });
    await completion;

    expect(fixture.items).toHaveLength(1);
    expect(fixture.service.cancelResourceImport).toHaveBeenCalledWith(command.createdId);
    expect(fixture.service.markResourceImportFailed).not.toHaveBeenCalled();
    expect(command.error).toBeUndefined();
  });

  it('构造期拒绝非法 source、资源字段覆盖和无 position 的 preserve', () => {
    const fixture = createFixture();
    const build = (input: AssetImportCommandInput) => () => createCommand(input, fixture);

    expect(build({
      kind: 'image',
      source: { type: 'url', url: '' },
    })).toThrow('source.url');
    expect(build({
      kind: 'video',
      source: { type: 'url', url: 'video.mp4' },
      schema: { property: { video: 'override.mp4' } } as never,
    })).toThrow('property.video');
    expect(build({
      kind: 'effect',
      source: { type: 'url', url: 'effect.ge' },
      placement: { mode: 'preserve' },
    })).toThrow('position');
  });

  it('导入类别与命令入参一致，构造时拒绝未支持的资源类别', () => {
    expectTypeOf<AssetImportCommandInput['kind']>().toEqualTypeOf<AssetImportKind>();
    expectTypeOf<AssetImportKind>().toEqualTypeOf<`${AssetType.IMAGE | AssetType.VIDEO | AssetType.EFFECT}`>();
    const fixture = createFixture();
    const source = { type: 'url', url: 'resource' } as const;

    for (const kind of [AssetType.AUDIO, AssetType.FONT, 'unknown'] as const) {
      // @ts-expect-error Simulate a JavaScript caller passing an unsupported resource kind.
      expect(() => createCommand({ kind, source }, fixture)).toThrow('参数 kind');
    }
  });

  it('redo 子创建 resolve+404 时向外返回详情，下一次成功重做清空旧错误', async () => {
    const options: { creationError?: Error } = {};
    const fixture = createFixture(options);
    const command = createCommand({ kind: 'image', source: { type: 'url', url: 'https://cdn/source.png' } }, fixture);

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
    const options: { creationError?: Error; creationTask?: Promise<void> } = {};
    const fixture = createFixture(options);
    const command = createCommand({ kind: 'image', source: { type: 'url', url: 'https://cdn/source.png' } }, fixture);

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
