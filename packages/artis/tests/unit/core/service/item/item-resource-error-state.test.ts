import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssetType } from '../../../../../src/core/asset';
import { HistoryManager } from '../../../../../src/core/history';
import { CommandService, ItemCreateCommand, ItemUpdatePropertyCommand, ItemReplaceSourceCommand, ItemUpdatePropertyBySchemaCommand, SpriteSetSourceCommand } from '../../../../../src/core/command';
import {
  CardItem,
  EffectsItem,
  FrameItem,
  GeneratorItem,
  GroupItem,
  SpriteItem,
  TextItem,
  VideoItem,
  ArtisItemType,
} from '../../../../../src/core/item';
import type { ArtisItem } from '../../../../../src/core/item';
import type { ItemResourceService } from '../../../../../src/core/service/item';
import { DEFAULT_ITEM_ERROR_TEXT, DEFAULT_SPRITE_COLOR_ADJUSTMENT } from '../../../../../src/core/types';
import type { AssetLoadResult, ItemErrorCreateEventInfo } from '../../../../../src/core/types';
import type { spec } from '../../../../../src/shared';
import { createItemService } from './item-service-fixture';

/** Construct a `ItemService`, `LoadingManager`, and a controlled resource port. @param item The test element. */
function fixture (item: ArtisItem = new SpriteItem({ id: 'sprite', vfxItemId: 'runtime', name: 'sprite' })) {
  const host = createItemService({ store: { items: [item] } });
  const resource = (host.service as unknown as { resourceService: ItemResourceService }).resourceService;
  const emit = vi.fn();

  host.service.setEventEmitter(emit);
  vi.spyOn(host.service, 'toVfxItemId').mockReturnValue(item.vfxItemId);

  return { ...host, item, resource, emit, loading: host.loadingManager };
}

/** Create a Promise that is explicitly resolved by a test. */
function deferred<T> () {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>(/** Save completion/failure entry points so tests can advance requests. */ (_resolve, _reject) => {
    resolve = _resolve;
    reject = _reject;
  });

  return { promise, resolve, reject };
}

/** Run tests for the error state, labels, and lifecycles of the elements. */
describe('元素创建错误态', () => {
  afterEach(/** Restore the resource port and event spy. */ () => vi.restoreAllMocks());

  it.each([AssetType.IMAGE, AssetType.VIDEO] as const)('首次 %s 失败保持 loading 且回调中能读取新状态', /** Verify that error state and display text are committed before the failure callback. */ async source => {
    const f = fixture();

    f.item.property.errorText = '资源暂时不可用';
    const failure = new Error('network');

    vi.spyOn(f.service.assetService, 'loadItemAsset').mockResolvedValue({ success: false, error: failure });
    const removed = vi.fn();

    f.loading.on('change', /** Ensure that the loading is not closed and reopened before the removal process fails. */ change => {
      removed(change.removedIds);
    });
    f.emit.mockImplementation(/** Check the state and text immediately after the callback executes. */ (event: string, info: ItemErrorCreateEventInfo) => {
      if (event === 'item.errorCreate') {
        expect(f.service.getItemErrorState(info.id)).toBe(true);
        expect(f.loading.get('runtime')).toMatchObject({ type: 'text', text: '资源暂时不可用' });
      }
    });
    await f.resource.loadInitialItemAsset(f.item.id, 'bad-url', { assetType: source });
    expect(f.emit).toHaveBeenCalledWith('item.errorCreate', {
      id: f.item.id, type: f.item.type, error: failure, errorText: '资源暂时不可用', source: 'resource-load',
      resourceUrl: 'bad-url',
      commandId: `resource-load:${f.item.id}`,
    });
    expect(f.item.loadError).toBe(failure);
    expect(f.loading.ids).toEqual(['runtime']);
    expect(removed.mock.calls.flat(2)).not.toContain('runtime');
  });

  it('资源失败事件应返回 HTTP 状态与实际请求地址', async () => {
    const f = fixture();
    const failure = Object.assign(new Error('Load image fail'), {
      requestUrl: 'https://cdn.example.com/403.png',
      status: 403,
      statusText: 'Forbidden',
    });

    vi.spyOn(f.service.assetService, 'loadItemAsset').mockResolvedValue({
      success: false,
      error: failure,
      requestUrl: failure.requestUrl,
      resourceUrl: failure.requestUrl,
      status: failure.status,
      statusText: failure.statusText,
    });
    await f.resource.loadInitialItemAsset(f.item.id, failure.requestUrl, { assetType: AssetType.IMAGE });

    const errorEvent = f.emit.mock.calls.find(call => call[0] === 'item.errorCreate')?.[1] as ItemErrorCreateEventInfo;
    const reportEvent = f.emit.mock.calls.find(call => call[0] === 'artis.error')?.[1] as { status?: number; statusText?: string; resourceUrl?: string; requestUrl?: string };

    expect(errorEvent).toMatchObject({ status: 403, statusText: 'Forbidden', resourceUrl: failure.requestUrl, requestUrl: failure.requestUrl });
    expect(reportEvent).toMatchObject({ status: 403, statusText: 'Forbidden', resourceUrl: failure.requestUrl, requestUrl: failure.requestUrl });
    expect(errorEvent.error).toBe(failure);
  });

  it('首次动效失败 resolve 并保持默认错误文案', /** preserve the existing animation on completion of the contract. */ async () => {
    const f = fixture(new EffectsItem({ id: 'effects', name: 'effects' }));

    vi.spyOn(f.service.assetService, 'loadEffectsAsset').mockRejectedValue('bad scene');
    await expect(f.resource.loadInitialEffectsAsset('effects', 'bad', { name: 'effects', worldSize: [10, 10], autoFit: false })).resolves.toBeUndefined();
    expect(f.loading.get('effects')).toMatchObject({ type: 'text', text: DEFAULT_ITEM_ERROR_TEXT });
    expect(f.emit).toHaveBeenCalledWith('item.errorCreate', expect.objectContaining({ source: 'resource-load', resourceUrl: 'bad', error: expect.any(Error) }));
  });

  it('Frame 失败保留 rejection 和错误覆盖层', /** Verify that Frame resources errors are both cancellable and observable. */ async () => {
    const f = fixture(new FrameItem({ id: 'frame', name: 'frame' }));
    const failure = new Error('frame scene failed');

    vi.spyOn(f.service.assetService, 'loadFrameAsset').mockRejectedValue(failure);
    await expect(f.resource.loadFrameAsset('frame', {} as spec.JSONScene, { compositionItemId: 'sub', worldSize: [10, 10] })).rejects.toBe(failure);
    expect(f.loading.get('frame')).toMatchObject({ type: 'text', text: DEFAULT_ITEM_ERROR_TEXT });
    expect(f.emit).toHaveBeenCalledWith('item.errorCreate', expect.objectContaining({ source: 'resource-load', error: failure }));
  });

  it('手动错误态、默认文案、空文案和清除恢复不触发创建事件', /** Verify the separation of manual state and failure events. */ () => {
    const f = fixture();

    expect(f.service.getItemErrorState('missing')).toBeUndefined();
    expect(f.service.getItemErrorText('missing')).toBeUndefined();
    expect(f.service.setItemErrorState('missing', true)).toBe(false);
    expect(f.service.setItemErrorText('missing', 'bad')).toBe(false);
    expect(f.service.getItemErrorState(f.item.id)).toBe(false);
    expect(f.service.setItemErrorState(f.item.id, true)).toBe(true);
    expect(f.loading.get('runtime')).toMatchObject({ type: 'text', text: DEFAULT_ITEM_ERROR_TEXT });
    f.service.setItemErrorText(f.item.id, '');
    expect(f.loading.get('runtime')).toMatchObject({ type: 'text', text: '' });
    f.service.setItemErrorText(f.item.id, undefined);
    expect(f.loading.get('runtime')).toMatchObject({ type: 'text', text: DEFAULT_ITEM_ERROR_TEXT });
    f.service.setItemErrorState(f.item.id, false);
    expect(f.loading.ids).toEqual([]);
    expect(f.emit).not.toHaveBeenCalled();
  });

  it('错误文案支持 Command 撤销重做，普通 loading 文案不会覆盖错误文案', /** Verify that the text and the projection are synchronized by using real properties commands. */ () => {
    const f = fixture();

    f.service.setItemErrorState(f.item.id, true);
    const command = new ItemUpdatePropertyCommand({ itemId: f.item.id, property: { errorText: '请重试' }, itemService: f.service, store: f.store });

    command.execute();
    expect(f.loading.get('runtime')).toMatchObject({ type: 'text', text: '请重试' });
    f.service.updateItemLoadingTips(f.item.id, { type: 'text', text: '正在下载' });
    expect(f.loading.get('runtime')).toMatchObject({ type: 'text', text: '请重试' });
    command.undo();
    expect(f.item.property.errorText).toBeUndefined();
    expect(f.loading.get('runtime')).toMatchObject({ type: 'text', text: DEFAULT_ITEM_ERROR_TEXT });
    command.redo();
    expect(f.loading.get('runtime')).toMatchObject({ type: 'text', text: '请重试' });
  });

  it('待补源或在途任务清除错误态后继续普通 loading', /** Manually clearing errors does not prematurely close unfinished resource tasks. */ async () => {
    const f = fixture();

    f.item.property.loadingTips = { type: 'text', text: '等待资源' };
    f.resource.markResourcePending(f.item.id);
    f.service.setItemErrorState(f.item.id, true);
    f.service.setItemErrorState(f.item.id, false);
    expect(f.loading.get('runtime')).toMatchObject({ type: 'text', text: '等待资源' });
    f.item.pendingResource = false;
    const pending = deferred<AssetLoadResult>();

    vi.spyOn(f.service.assetService, 'loadItemAsset').mockReturnValue(pending.promise);
    const completion = f.resource.loadInitialItemAsset(f.item.id, 'new', { assetType: AssetType.IMAGE });

    f.service.setItemErrorState(f.item.id, true);
    f.service.setItemErrorState(f.item.id, false);
    expect(f.loading.get('runtime')).toMatchObject({ type: 'text', text: '等待资源' });
    pending.resolve({ success: true });
    await completion;
    expect(f.loading.ids).toEqual([]);
  });

  it('错误元素重试失败仍保持错误态，成功后关闭 loading', /** Verify the final states of retrying failure and success. */ async () => {
    const f = fixture();

    f.service.markResourceImportFailed(f.item.id, new Error('upload'), 'asset.import');
    const replace = vi.spyOn(f.service.assetService, 'updateSpriteImage').mockResolvedValue(false);

    expect(await f.service.replaceSourceSilent(f.item.id, 'bad')).toBe(false);
    expect(f.loading.get('runtime')).toMatchObject({ type: 'text', text: DEFAULT_ITEM_ERROR_TEXT });
    expect(f.service.getItemErrorState(f.item.id)).toBe(true);
    replace.mockResolvedValue(true);
    expect(await f.service.replaceSourceSilent(f.item.id, 'good')).toBe(true);
    expect(f.service.getItemErrorState(f.item.id)).toBe(false);
    expect(f.item.loadError).toBeNull();
    expect(f.loading.ids).toEqual([]);
    expect(f.emit.mock.calls.filter(/** Count only errors related to event creation. */ call => call[0] === 'item.errorCreate')).toHaveLength(1);
  });

  it('普通换源失败不触发创建错误态', /** Verify the state after an attempt to replace the source of a ready element fails. */ async () => {
    const f = fixture();

    vi.spyOn(f.service.assetService, 'updateSpriteImage').mockResolvedValue(false);
    await f.service.replaceSourceSilent(f.item.id, 'bad');
    expect(f.service.getItemErrorState(f.item.id)).toBe(false);
    expect(f.loading.ids).toEqual([]);
    expect(f.emit.mock.calls.filter(/** Count only errors related to event creation. */ call => call[0] === 'item.errorCreate')).toHaveLength(0);
  });

  it.each([30, 0])('图片色相设为 %s 时保持旧状态且不进入 loading，贴图完成后再提交参数', async hue => {
    const f = fixture(new SpriteItem({
      id: 'sprite',
      vfxItemId: 'runtime',
      name: 'sprite',
      property: {
        image: 'old.png',
        colorAdjustment: { hue: 10, saturation: 0, brightness: 0, contrast: 0 },
      },
    }));
    const sprite = f.item as SpriteItem;
    const pending = deferred<boolean>();
    const addLoading = vi.spyOn(f.loading, 'add');
    const removeSelection = vi.fn();

    f.loading.on('removeselecteditems', removeSelection);
    const update = vi.spyOn(f.service.assetService, 'updateSpriteImage').mockReturnValue(pending.promise);
    const completion = f.service.updateSpriteColorAdjustment(sprite.id, { hue });

    await vi.waitFor(() => expect(update).toHaveBeenCalledWith(
      'sprite',
      'old.png',
      {
        shouldApply: expect.any(Function),
        colorAdjustment: { hue, saturation: 0, brightness: 0, contrast: 0 },
      },
    ));
    expect(f.loading.ids).toEqual([]);
    expect(sprite.property.colorAdjustment).toEqual({ hue: 10, saturation: 0, brightness: 0, contrast: 0 });

    pending.resolve(true);
    await completion;

    expect(sprite.property.colorAdjustment).toEqual({ hue, saturation: 0, brightness: 0, contrast: 0 });
    expect(sprite.property.image).toBe('old.png');
    expect(f.loading.ids).toEqual([]);
    expect(addLoading).not.toHaveBeenCalled();
    expect(removeSelection).not.toHaveBeenCalled();
    expect(f.renderer.gotoEdit).toHaveBeenCalledOnce();
  });

  it('调色贴图生成失败时保留原参数，不显示 loading 或清除选区', async () => {
    const adjustment = { ...DEFAULT_SPRITE_COLOR_ADJUSTMENT, brightness: 10 };
    const sprite = new SpriteItem({ id: 'sprite', vfxItemId: 'runtime', name: 'sprite', property: { image: 'old.png', colorAdjustment: adjustment } });
    const f = fixture(sprite);
    const pending = deferred<boolean>();
    const addLoading = vi.spyOn(f.loading, 'add');
    const removeSelection = vi.fn();
    const failure = new Error('texture failed');

    f.loading.on('removeselecteditems', removeSelection);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(f.service.assetService, 'updateSpriteImage').mockReturnValue(pending.promise);
    const completion = f.service.updateSpriteColorAdjustment(sprite.id, { brightness: 20 });
    const rejection = expect(completion).rejects.toBe(failure);

    expect(f.loading.ids).toEqual([]);
    pending.reject(failure);
    await rejection;
    expect(sprite.property).toMatchObject({ image: 'old.png', colorAdjustment: adjustment });
    expect(sprite.errorState).toBe(false);
    expect(f.loading.ids).toEqual([]);
    expect(addLoading).not.toHaveBeenCalled();
    expect(removeSelection).not.toHaveBeenCalled();
  });

  it('连续调色仅提交最后一次结果，旧请求晚完成时不显示 loading', async () => {
    const sprite = new SpriteItem({ id: 'sprite', vfxItemId: 'runtime', name: 'sprite', property: { image: 'old.png' } });
    const f = fixture(sprite);
    const first = deferred<boolean>();
    const last = deferred<boolean>();
    const addLoading = vi.spyOn(f.loading, 'add');

    vi.spyOn(f.service.assetService, 'updateSpriteImage')
      .mockImplementationOnce(async (_id, _url, { shouldApply } = {}) => (await first.promise) && (shouldApply?.() ?? true))
      .mockImplementationOnce(async (_id, _url, { shouldApply } = {}) => (await last.promise) && (shouldApply?.() ?? true));
    const firstCompletion = f.service.updateSpriteColorAdjustment(sprite.id, { brightness: 20 });
    const lastCompletion = f.service.updateSpriteColorAdjustment(sprite.id, { brightness: 40 });

    expect(f.loading.ids).toEqual([]);
    last.resolve(true);
    await lastCompletion;
    expect(sprite.property.colorAdjustment).toEqual({ ...DEFAULT_SPRITE_COLOR_ADJUSTMENT, brightness: 40 });
    first.resolve(true);
    await firstCompletion;
    expect(sprite.property.colorAdjustment).toEqual({ ...DEFAULT_SPRITE_COLOR_ADJUSTMENT, brightness: 40 });
    expect(f.loading.ids).toEqual([]);
    expect(addLoading).not.toHaveBeenCalled();
  });

  it('清除调色的换源命令可撤销恢复原调色，重做仍应用默认调色', async () => {
    const adjustment = { hue: 30, saturation: 20, brightness: 10, contrast: 5 };
    const sprite = new SpriteItem({ id: 'sprite', name: 'sprite', property: { image: 'old.png', colorAdjustment: adjustment } });
    const f = fixture(sprite);
    const update = vi.spyOn(f.service.assetService, 'updateSpriteImage').mockResolvedValue(true);
    const command = new SpriteSetSourceCommand({
      itemId: sprite.id,
      newImageUrl: 'new.png',
      clearColorAdjustment: true,
      itemService: f.service,
      store: f.store,
    });

    command.execute();
    await command.completion;
    expect(sprite.property).toMatchObject({ image: 'new.png', colorAdjustment: DEFAULT_SPRITE_COLOR_ADJUSTMENT });
    expect(update).toHaveBeenLastCalledWith(sprite.id, 'new.png', expect.objectContaining({ colorAdjustment: DEFAULT_SPRITE_COLOR_ADJUSTMENT }));

    command.undo();
    await command.completion;
    expect(sprite.property).toMatchObject({ image: 'old.png', colorAdjustment: adjustment });
    expect(update).toHaveBeenLastCalledWith(sprite.id, 'old.png', expect.objectContaining({ colorAdjustment: adjustment }));

    command.redo();
    await command.completion;
    expect(sprite.property).toMatchObject({ image: 'new.png', colorAdjustment: DEFAULT_SPRITE_COLOR_ADJUSTMENT });
  });

  it.each([true, false])('换源与增量调色仅在贴图成功时一并提交：%s', async succeeds => {
    const adjustment = { hue: 30, saturation: 20, brightness: 10, contrast: 5 };
    const sprite = new SpriteItem({ id: 'sprite', name: 'sprite', property: { image: 'old.png', colorAdjustment: adjustment } });
    const f = fixture(sprite);
    const pending = deferred<boolean>();
    const update = vi.spyOn(f.service.assetService, 'updateSpriteImage').mockReturnValue(pending.promise);
    const completion = f.service.replaceSpriteSource(sprite.id, 'new.png', { colorAdjustment: { hue: 60 } });

    expect(sprite.property).toMatchObject({ image: 'old.png', colorAdjustment: adjustment });
    expect(update).toHaveBeenCalledWith(sprite.id, 'new.png', expect.objectContaining({ colorAdjustment: { ...adjustment, hue: 60 } }));
    if (succeeds) {
      pending.resolve(true);
      await completion;
      expect(sprite.property).toMatchObject({ image: 'new.png', colorAdjustment: { ...adjustment, hue: 60 } });
    } else {
      const error = Object.assign(new Error('Not Found'), { status: 404, resourceUrl: 'new.png' });

      pending.reject(error);
      await expect(completion).rejects.toBe(error);
      expect(sprite.property).toMatchObject({ image: 'old.png', colorAdjustment: adjustment });
      expect(f.emit).toHaveBeenCalledWith('artis.error', expect.objectContaining({ status: 404, resourceUrl: 'new.png' }));
    }
  });

  it('静默换源通过 options 指定的 mutation 出口记录异步结果', async () => {
    const f = fixture();
    const pending = deferred<boolean>();
    const origin = vi.fn();
    const other = vi.fn();

    vi.spyOn(f.service.assetService, 'updateSpriteImage').mockReturnValue(pending.promise);
    f.service.setMutationRecorder({ record: other, capture: () => other });
    const completion = f.service.replaceSourceSilent(f.item.id, 'new.png', { mutationSink: origin });

    expect(origin).not.toHaveBeenCalled();
    pending.resolve(true);
    await expect(completion).resolves.toBe(true);
    expect(origin).toHaveBeenCalledWith({ type: 'item.property', itemId: f.item.id, propertyKeys: ['image'] });
    expect(other).not.toHaveBeenCalled();
  });

  it('导入失败重复回写只通知一次，取消时清理错误态', /** Verify that importing, tailoring, and canceling behaviors are idempotent. */ () => {
    const f = fixture();
    const error = new Error('upload failed');

    f.service.markResourceImportFailed(f.item.id, error, 'asset.import');
    f.service.markResourceImportFailed(f.item.id, error, 'asset.import');
    expect(f.emit.mock.calls.filter(/** Count only errors related to event creation. */ call => call[0] === 'item.errorCreate')).toHaveLength(1);
    f.service.cancelResourceImport(f.item.id);
    expect(f.service.getItemErrorState(f.item.id)).toBe(false);
    expect(f.loading.ids).toEqual([]);
  });

  it('删除后同 ID 新元素不受旧请求失败影响', /** Verify both object identity and request lineage while isolating late results. */ async () => {
    const f = fixture();
    const pending = deferred<AssetLoadResult>();

    vi.spyOn(f.service.assetService, 'loadItemAsset').mockReturnValue(pending.promise);
    const completion = f.resource.loadInitialItemAsset(f.item.id, 'old', { assetType: AssetType.IMAGE });

    f.resource.cancelPendingRequests(f.item.id);
    const next = new SpriteItem({ id: f.item.id, name: 'next' });

    f.store.items = [next];
    pending.resolve({ success: false, error: new Error('late failure') });
    await completion;
    expect(next.errorState).toBe(false);
    expect(f.emit).not.toHaveBeenCalled();
  });

  it('错误回调立即发起重试时旧请求不得关闭新 loading', /** Verify that old tasks lose cleanup rights after callback reentrancy. */ async () => {
    const f = fixture();

    vi.spyOn(f.service.assetService, 'loadItemAsset').mockResolvedValue({ success: false, error: new Error('initial') });
    const pending = deferred<boolean>();

    vi.spyOn(f.service.assetService, 'updateSpriteImage').mockReturnValue(pending.promise);
    let retry: Promise<boolean> | undefined;

    f.emit.mockImplementation(/** The host retries directly in the failure callback. */ (event: string) => {
      if (event === 'item.errorCreate') {
        retry = f.service.replaceSourceSilent(f.item.id, 'good');
      }
    });
    await f.resource.loadInitialItemAsset(f.item.id, 'bad', { assetType: AssetType.IMAGE });
    expect(f.loading.ids).toEqual(['runtime']);
    pending.resolve(true);
    await retry;
    expect(f.loading.ids).toEqual([]);
  });

  it('全部元素持久化错误文案，克隆不继承运行时错误态', /** Cover all constructors and Schema/clone boundaries. */ () => {
    for (const Item of [SpriteItem, VideoItem, EffectsItem, FrameItem, TextItem, CardItem, GroupItem, GeneratorItem]) {
      const item = new Item({ id: 'item', name: 'item', property: { errorText: '自定义失败' } });

      item.errorState = true;
      item.loadError = new Error('runtime');
      expect(item.toSchema().property.errorText).toBe('自定义失败');
      expect(item.toSchema()).not.toHaveProperty('errorState');
      expect(item.toSchema()).not.toHaveProperty('loadError');
      expect(item.clone().property.errorText).toBe('自定义失败');
      expect(item.clone().errorState).toBe(false);
    }
  });

  it('创建 Command 的 Frame rejection 只触发一次业务错误事件', /** Wait for real resources tasks to be ready, preventing duplicate business event dispatch. */ async () => {
    const f = fixture(new FrameItem({ id: 'frame', name: 'frame' }));
    const failure = new Error('bad frame');

    vi.spyOn(f.service.assetService, 'loadFrameAsset').mockRejectedValue(failure);
    vi.spyOn(f.service, 'assertElementIdUnique').mockImplementation(/** Test only the resource task, skip identity pre-check. */ () => undefined);
    vi.spyOn(f.service, 'createItemCore').mockImplementation(/** Pass the command result to the real Frame resource loop. */ () => ({
      id: 'frame', resourcePromise: f.resource.loadFrameAsset('frame', {} as spec.JSONScene, { compositionItemId: 'sub', worldSize: [10, 10] }).then(() => undefined),
    }));
    const command = new ItemCreateCommand({ schemas: f.item.toSchema(), itemService: f.service });

    command.execute();
    await expect(command.completion).rejects.toBe(failure);
    expect(f.emit.mock.calls.filter(/** Count business creation errors. */ call => call[0] === 'item.errorCreate')).toHaveLength(1);
    expect(f.emit.mock.calls.filter(/** Count general diagnostic errors. */ call => call[0] === 'artis.error')).toHaveLength(1);
  });
});

describe('资源操作失败归属与命令报告', () => {
  afterEach(() => vi.restoreAllMocks());

  it('正式交互合并失败→成功→新失败，只返回当前候选结果', async () => {
    const f = fixture();
    const commands = new CommandService(new HistoryManager());
    const forbidden = Object.assign(new Error('Forbidden'), { status: 403 });
    const missing = Object.assign(new Error('Not Found'), { status: 404 });

    commands.registerCommand('item.updateProperty', args =>
      new ItemUpdatePropertyCommand({ ...args, itemService: f.service, store: f.store }));
    vi.spyOn(f.service.assetService, 'updateSpriteImage')
      .mockRejectedValueOnce(forbidden)
      .mockResolvedValueOnce(true)
      .mockRejectedValueOnce(missing);
    const command = commands.beginInteraction('item.updateProperty', { itemId: f.item.id, property: { image: 'a.png' } });

    await command.completion;
    expect(command.failure?.status).toBe(403);
    commands.updateInteraction('item.updateProperty', { itemId: f.item.id, property: { image: 'b.png' } });
    await command.completion;
    expect(command.failures).toEqual([]);
    commands.updateInteraction('item.updateProperty', { itemId: f.item.id, property: { image: 'c.png' } });
    await command.completion;
    expect(command.failure).toMatchObject({ error: missing, status: 404, resourceUrl: 'c.png' });
    commands.endInteraction();
  });

  it.each(['different.png', 'same.png'])('过期请求晚到时不能借用后续请求错误：%s', async firstUrl => {
    const f = fixture();
    const old = deferred<boolean>();
    const currentError = Object.assign(new Error('current failed'), { status: 404 });

    vi.spyOn(f.service.assetService, 'updateSpriteImage').mockReturnValueOnce(old.promise).mockRejectedValueOnce(currentError);
    const a = new ItemReplaceSourceCommand({ itemId: f.item.id, newUrl: firstUrl, itemService: f.service, store: f.store });
    const b = new ItemReplaceSourceCommand({ itemId: f.item.id, newUrl: 'same.png', itemService: f.service, store: f.store });

    a.execute();
    b.execute();
    await b.completion;
    old.reject(new Error('old failed'));
    await a.completion;
    expect(a.failures).toEqual([]);
    expect(b.failure).toMatchObject({ error: currentError, status: 404, resourceUrl: 'same.png' });
    expect(f.emit.mock.calls.filter(call => call[0] === 'artis.error')).toHaveLength(1);
  });

  it('旧 execute 晚于 undo 完成时不污染撤销后的失败集合', async () => {
    const f = fixture();
    const old = deferred<boolean>();

    vi.spyOn(f.service.assetService, 'updateSpriteImage').mockReturnValueOnce(old.promise).mockResolvedValueOnce(true);
    const command = new ItemReplaceSourceCommand({ itemId: f.item.id, newUrl: 'new.png', itemService: f.service, store: f.store });

    command.execute();
    const oldCompletion = command.completion;

    command.undo();
    await command.completion;
    old.reject(new Error('late failure'));
    await oldCompletion;
    expect(command.failures).toEqual([]);
    expect(f.emit.mock.calls.filter(call => call[0] === 'artis.error')).toHaveLength(0);
  });

  it('批量 resolve 失败收集全部元素，包含 await 后启动的第二个请求', async () => {
    const f = fixture();
    const second = new SpriteItem({ id: 'second', name: 'second' });

    f.store.items.push(second);
    vi.spyOn(f.service.assetService, 'updateSpriteImage')
      .mockRejectedValueOnce(Object.assign(new Error('first'), { status: 403 }))
      .mockRejectedValueOnce(Object.assign(new Error('second'), { status: 404 }));
    const command = new ItemUpdatePropertyBySchemaCommand({
      itemService: f.service,
      schema: [
        { id: f.item.id, type: ArtisItemType.SPRITE, property: { image: 'first.png' } },
        { id: second.id, type: second.type, property: { image: 'second.png' } },
      ],
    });

    command.execute();
    await command.completion;
    expect(command.failures).toMatchObject([
      { itemId: f.item.id, status: 403, resourceUrl: 'first.png' },
      { itemId: second.id, status: 404, resourceUrl: 'second.png' },
    ]);
    expect(f.emit.mock.calls.filter(call => call[0] === 'artis.error')).toHaveLength(2);
  });

  it('批量第二项严格失败只归给第二项，不猜首个 Schema，也不重复报告', async () => {
    const f = fixture();
    const second = new SpriteItem({ id: 'second', name: 'second' });
    const failure = Object.assign(new Error('second'), { status: 404 });

    f.store.items.push(second);
    vi.spyOn(f.service.assetService, 'updateSpriteImage').mockResolvedValueOnce(true).mockRejectedValueOnce(failure);
    const command = new ItemUpdatePropertyBySchemaCommand({
      itemService: f.service,
      schema: [
        { id: f.item.id, type: ArtisItemType.SPRITE, property: { image: 'first.png' } },
        { id: second.id, type: second.type, property: { image: 'second.png', colorAdjustment: {} } },
      ],
    });

    command.execute();
    await command.completion;
    expect(command.failures).toHaveLength(1);
    expect(command.failure).toMatchObject({ itemId: second.id, status: 404, resourceUrl: 'second.png', stage: 'resource-replace' });
    expect(f.emit.mock.calls.filter(call => call[0] === 'artis.error')).toHaveLength(1);
  });

  it.each([false, true])('严格换源只发一次通用事件，重复使用同一 Error 的重试仍会上报；monitor=%s', async monitor => {
    const f = fixture();
    const commands = new CommandService(new HistoryManager());
    const report = vi.fn();
    const failure = Object.assign(new Error('Forbidden'), { status: 403 });

    commands.setErrorEventHandler((error, phase, ctx) => f.service.emitError(error, phase, ctx));
    if (monitor) {
      commands.setErrorMonitor({ report });
    }
    commands.registerCommand('sprite.setSource', (args: { itemId: string; newImageUrl: string }) =>
      new SpriteSetSourceCommand({ ...args, itemService: f.service, store: f.store }));
    vi.spyOn(f.service.assetService, 'updateSpriteImage').mockRejectedValue(failure);
    for (let attempt = 1; attempt <= 2; attempt++) {
      const command = commands.execute('sprite.setSource', { itemId: f.item.id, newImageUrl: 'bad.png' });

      await expect(command.completion).rejects.toBe(failure);
      expect(command.failure).toMatchObject({ error: failure, status: 403 });
      expect(f.emit.mock.calls.filter(call => call[0] === 'artis.error')).toHaveLength(attempt);
    }
    if (monitor) {
      expect(report).toHaveBeenCalledTimes(2);
      expect(report.mock.calls[0][3]).toMatchObject({ error: failure, status: 403 });
    }
  });

  it.each([new Error('frame failed'), 'frame failed', undefined, null])('Frame 创建拒绝 %s 经 CommandService 仅记录和上报一次，并保留域事件', async failure => {
    const f = fixture(new FrameItem({ id: 'frame', name: 'frame' }));
    const commands = new CommandService(new HistoryManager());

    vi.spyOn(f.service, 'assertElementIdUnique').mockImplementation(() => undefined);
    vi.spyOn(f.service, 'createItemCore').mockImplementation(() => ({
      id: 'frame',
      resourcePromise: f.resource.loadFrameAsset('frame', {} as spec.JSONScene, { compositionItemId: 'sub', worldSize: [10, 10] }).then(() => undefined),
    }));
    vi.spyOn(f.service.assetService, 'loadFrameAsset').mockRejectedValue(failure);
    commands.setErrorEventHandler((error, phase, ctx) => f.service.emitError(error, phase, ctx));
    commands.registerCommand('test.frame', () => new ItemCreateCommand({ schemas: f.item.toSchema(), itemService: f.service }));
    const command = commands.execute('test.frame', undefined);

    await expect(command.completion).rejects.toBe(failure);
    expect(command.failures).toHaveLength(1);
    expect(command.failure).toMatchObject({ itemId: 'frame', error: { message: String(failure instanceof Error ? failure.message : failure) } });
    expect(f.emit.mock.calls.filter(call => call[0] === 'artis.error')).toHaveLength(1);
    expect(f.emit.mock.calls.filter(call => call[0] === 'item.errorCreate')).toHaveLength(1);
  });

  it.each([403, 404])('Frame 结构化拒绝值中的 HTTP %s 同时进入事件与命令详情，completion 仍拒绝原值', async status => {
    const f = fixture(new FrameItem({ id: 'frame', name: 'frame' }));
    const commands = new CommandService(new HistoryManager());
    const failure = {
      message: 'scene unavailable', status, statusText: 'unavailable',
      resourceUrl: 'https://cdn.example.com/scene.json', requestUrl: 'https://cdn.example.com/scene.json?v=1',
    };

    vi.spyOn(f.service, 'assertElementIdUnique').mockImplementation(() => undefined);
    vi.spyOn(f.service, 'createItemCore').mockImplementation(() => ({
      id: 'frame',
      resourcePromise: f.resource.loadFrameAsset('frame', {} as spec.JSONScene, { compositionItemId: 'sub', worldSize: [10, 10] }).then(() => undefined),
    }));
    vi.spyOn(f.service.assetService, 'loadFrameAsset').mockRejectedValue(failure);
    commands.setErrorEventHandler((error, phase, ctx) => f.service.emitError(error, phase, ctx));
    commands.registerCommand('test.frame', () => new ItemCreateCommand({ schemas: f.item.toSchema(), itemService: f.service }));
    const command = commands.execute('test.frame', undefined);
    const { message, ...details } = failure;

    await expect(command.completion).rejects.toBe(failure);
    expect(command.failures).toHaveLength(1);
    expect(command.failure).toMatchObject({ ...details, itemId: 'frame', error: { message } });
    for (const name of ['artis.error', 'item.errorCreate']) {
      const events = f.emit.mock.calls.filter(call => call[0] === name);

      expect(events).toHaveLength(1);
      expect(events[0][1]).toMatchObject({ ...details, error: command.failure?.error });
    }
  });

  it('批量重做的资源错误回调立即撤销时，旧 completion 仍复用原阶段上报标记', async () => {
    const f = fixture();
    const second = new SpriteItem({ id: 'second', name: 'second' });
    const history = new HistoryManager();
    const commands = new CommandService(history);
    const report = vi.fn();
    const failure = Object.assign(new Error('Forbidden'), { status: 403 });

    f.store.items.push(second);
    const updateSource = vi.spyOn(f.service.assetService, 'updateSpriteImage').mockResolvedValue(true);

    commands.setErrorEventHandler((error, phase, ctx) => f.service.emitError(error, phase, ctx));
    commands.setErrorMonitor({ report });
    commands.registerCommand('sprite.setSource', (args: { itemId: string; newImageUrl: string }) =>
      new SpriteSetSourceCommand({ ...args, itemService: f.service, store: f.store }));
    commands.beginBatch();
    commands.execute('sprite.setSource', { itemId: f.item.id, newImageUrl: 'first.png' });
    commands.execute('sprite.setSource', { itemId: second.id, newImageUrl: 'second.png' });
    const batch = commands.endBatch()!;

    await batch.completion;
    history.undo();
    await batch.completion;
    updateSource.mockRejectedValueOnce(failure);
    f.emit.mockImplementation((event: string) => {
      if (event === 'artis.error') {
        history.undo();
      }
    });
    history.redo();
    const redoCompletion = batch.completion;

    await expect(redoCompletion).rejects.toBe(failure);
    await batch.completion;
    expect(batch.failures).toEqual([]);
    const events = f.emit.mock.calls.filter(call => call[0] === 'artis.error');

    expect(events).toHaveLength(1);
    expect(events[0][1]).toMatchObject({ phase: 'resource-load', status: 403 });
    expect(report).toHaveBeenCalledOnce();
    expect(report.mock.calls[0][3]).toBe(events[0][1]);
  });
});
