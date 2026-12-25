import { describe,expect,it,vi } from 'vitest';
import { CommandService, ItemSetFontFamilyCommand } from '../../../../../src/core/command';
import { HistoryManager } from '../../../../../src/core/history';
import { ArtisItemType,TextItem } from '../../../../../src/core/item';
import { createItemService,createMockStore } from './item-service-fixture';

describe('ItemService - updateTextContent 字体加载', () => {
  /** Construct a text update scenario with a controlled font loading using a Promise. */
  function createFontFixture () {
    const textItem = new TextItem({
      id: 'text-1',
      name: 'text',
      property: {
        width: 200,
        height: 48,
        text: 'Hello',
        fontSize: 24,
        lineHeight: 24,
        fontFamily: 'Arial',
        fontUrl: 'arial.woff',
      },
    });
    const textComponent = {
      setFontFamily: vi.fn(),
      isDirty: false,
      text: 'Hello',
      lineCount: 1,
      getLineCount: vi.fn(() => 2),
      textLayout: {
        width: 200,
        height: 24,
        lineHeight: 24,
      },
      setTextHeight: vi.fn((height: number) => {
        textComponent.textLayout.height = height;
      }),
    };
    const playerItem = {
      getComponent: vi.fn(() => textComponent),
    };
    const store = createMockStore([textItem]);
    const { service, renderer } = createItemService({ store });

    vi.spyOn(service, 'findPlayerItemById').mockReturnValue(playerItem as never);

    return { service, renderer, textItem, textComponent, store };
  }

  it('字体加载期间立即提交 Store，完成后再更新 TextComponent', async () => {
    let resolvePending!: () => void;
    const pending = new Promise<void>(resolve => {
      resolvePending = resolve;
    });
    const { service, textItem, textComponent } = createFontFixture();

    vi.spyOn(service, 'loadFontFamily').mockReturnValue(pending);

    const completion = service.updateTextContent('text-1', {
      fontFamily: 'CustomFont',
      fontUrl: 'custom.woff',
    });

    expect(textItem.property.fontFamily).toBe('CustomFont');
    expect(textItem.property.fontUrl).toBe('custom.woff');
    expect(textComponent.setFontFamily).not.toHaveBeenCalled();

    resolvePending();
    await completion;

    expect(textComponent.setFontFamily).toHaveBeenCalledWith('CustomFont');
    expect(textComponent.isDirty).toBe(true);
    expect(textComponent.getLineCount).toHaveBeenCalledWith('Hello');
    expect(textComponent.lineCount).toBe(2);
    expect(textComponent.setTextHeight).toHaveBeenCalledWith(48);
    expect(textItem.property).toMatchObject({ width: 200, height: 48, lineHeight: 24 });
  });

  it('字体加载失败时应保留文本元素并回调业务恢复上下文', async () => {
    const loadError = new Error('font unavailable');
    const emit = vi.fn();
    const { service, textItem, textComponent } = createFontFixture();

    service.setEventEmitter(emit as never);
    vi.spyOn(service, 'loadFontFamily').mockRejectedValue(loadError);

    const completion = service.updateTextContent('text-1', {
      fontFamily: 'MissingFont',
      fontUrl: 'missing.woff2',
    });

    await expect(completion).rejects.toBe(loadError);
    expect(textItem.property.fontFamily).toBe('MissingFont');
    expect(textItem.property.fontUrl).toBe('missing.woff2');
    expect(textItem.loadError).toBe(loadError);
    expect(textComponent.setFontFamily).not.toHaveBeenCalled();
    expect(emit).toHaveBeenCalledWith('font.loadfailed', {
      itemId: 'text-1',
      fontFamily: 'MissingFont',
      fontUrl: 'missing.woff2',
      text: 'Hello',
      error: loadError,
    });
    expect(emit).toHaveBeenCalledWith('artis.warning', expect.objectContaining({
      code: 'font-load-failed',
      itemId: 'text-1',
    }));
  });

  it('默认应在连续 3 次字体加载失败后只回调一次', async () => {
    const loadError = new Error('font unavailable after retries');
    const load = vi.fn().mockRejectedValue(loadError);
    const FontFaceMock = vi.fn(function FontFaceMock () {
      return { load };
    });
    const emit = vi.fn();

    vi.stubGlobal('FontFace', FontFaceMock);
    vi.stubGlobal('document', { fonts: { add: vi.fn() } });
    const { service } = createFontFixture();

    service.setEventEmitter(emit as never);

    try {
      await expect(service.updateTextContent('text-1', {
        fontFamily: 'MissingFont',
        fontUrl: 'missing.woff2',
      })).rejects.toBe(loadError);

      expect(FontFaceMock).toHaveBeenCalledTimes(3);
      expect(load).toHaveBeenCalledTimes(3);
      expect(emit.mock.calls.filter(([event]) => event === 'font.loadfailed')).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('多元素共享同一次字体加载失败时 font.loadfailed 逐元素回调、artis.error 只发布一次', /** Duplicate resources by removing duplicates from the error object, while preserving the element granularity of the event. */ async () => {
    const emit = vi.fn();
    const textItem = new TextItem({
      id: 'text-1',
      name: 'text',
      property: { width: 200, height: 48, text: 'A', fontSize: 24, lineHeight: 24, fontFamily: 'Arial', fontUrl: 'arial.woff' },
    });
    const textItem2 = new TextItem({
      id: 'text-2',
      name: 'text2',
      property: { width: 200, height: 48, text: 'B', fontSize: 24, lineHeight: 24, fontFamily: 'Arial', fontUrl: 'arial.woff' },
    });
    const componentStub = () => ({
      setFontFamily: vi.fn(),
      isDirty: false,
      getLineCount: vi.fn(() => 1),
      textLayout: { width: 200, height: 24, lineHeight: 24 },
      setTextHeight: vi.fn(),
    });
    const playerItem = { getComponent: vi.fn(() => componentStub()) };
    const { service } = createItemService({ store: createMockStore([textItem, textItem2]) });

    service.setEventEmitter(emit as never);
    vi.spyOn(service, 'findPlayerItemById').mockReturnValue(playerItem as never);

    const sharedError = new Error('font unavailable');

    // Two elements should simultaneously apply the same failed font, and the real cache should return the same downloaded Promise.
    vi.spyOn(service, 'loadFontFamily').mockReturnValue(Promise.reject(sharedError));

    const [a, b] = await Promise.allSettled([
      service.updateTextContent('text-1', { fontFamily: 'SharedFont', fontUrl: 'shared.woff' }),
      service.updateTextContent('text-2', { fontFamily: 'SharedFont', fontUrl: 'shared.woff' }),
    ]);

    expect(a.status).toBe('rejected');
    expect(b.status).toBe('rejected');
    // Restore context once per element.
    expect(emit.mock.calls.filter(([event]) => event === 'font.loadfailed')).toHaveLength(2);
    // Process the same error object into a single unified error channel.
    expect(emit.mock.calls.filter(([event]) => event === 'artis.error')).toHaveLength(1);
  });

  it('共享字体经命令入口仍只上报一次，下一次下载复用 Error 时正常报告', async () => {
    const { service, textItem, store } = createFontFixture();
    const second = new TextItem({ id: 'text-2', name: 'second', property: { ...textItem.property } });
    const emit = vi.fn();
    const commands = new CommandService(new HistoryManager());
    const error = new Error('font unavailable');
    const sharedTask = Promise.reject(error);

    store.items.push(second);
    service.setEventEmitter(emit);
    commands.setErrorEventHandler((...args) => service.emitError(...args));
    commands.registerCommand('item.setFontFamily', args => new ItemSetFontFamilyCommand({ ...args, itemService: service }));
    vi.spyOn(service, 'loadFontFamily')
      .mockReturnValueOnce(sharedTask)
      .mockReturnValueOnce(sharedTask)
      .mockImplementation(() => Promise.reject(error));
    const firstCommand = commands.execute('item.setFontFamily', { itemId: textItem.id, fontFamily: 'Shared', fontUrl: 'shared.woff' });
    const secondCommand = commands.execute('item.setFontFamily', { itemId: second.id, fontFamily: 'Shared', fontUrl: 'shared.woff' });

    await Promise.allSettled([firstCommand.completion, secondCommand.completion]);
    expect(firstCommand.failure).toMatchObject({ itemId: textItem.id, error });
    expect(secondCommand.failure).toMatchObject({ itemId: second.id, error });
    expect(emit.mock.calls.filter(([event]) => event === 'artis.error')).toHaveLength(1);
    expect(emit.mock.calls.filter(([event]) => event === 'font.loadfailed')).toHaveLength(2);

    const retry = commands.execute('item.setFontFamily', { itemId: textItem.id, fontFamily: 'Shared', fontUrl: 'shared.woff' });

    await expect(retry.completion).rejects.toBe(error);
    expect(emit.mock.calls.filter(([event]) => event === 'artis.error')).toHaveLength(2);
  });

  it('共享子集字体下载保留各自业务 URL，事件与命令均返回实际请求地址和 404', async () => {
    const { service, textItem, store } = createFontFixture();
    const originalUrl = 'https://font.example/subset.woff2?text=A';
    const requestUrl = 'https://font.example/subset.woff2?text=AB';
    const second = new TextItem({ id: 'text-2', name: 'second', property: { ...textItem.property, text: 'AB' } });
    const emit = vi.fn();
    const load = vi.fn().mockRejectedValue(new Error('font unavailable'));
    const fetch = vi.fn().mockResolvedValue({ ok: false, status: 404, statusText: 'Not Found' });

    textItem.property.text = 'AB';
    store.items.push(second);
    service.setEventEmitter(emit);
    vi.stubGlobal('FontFace', vi.fn(function () { return { load }; }));
    vi.stubGlobal('document', { fonts: { add: vi.fn() } });
    vi.stubGlobal('fetch', fetch);
    try {
      const first = new ItemSetFontFamilyCommand({ itemId: textItem.id, fontFamily: 'Subset', fontUrl: originalUrl, itemService: service });
      const next = new ItemSetFontFamilyCommand({ itemId: second.id, fontFamily: 'Subset', fontUrl: requestUrl, itemService: service });

      first.execute();
      next.execute();
      await Promise.allSettled([first.completion, next.completion]);
      expect(load).toHaveBeenCalledTimes(3);
      expect(fetch).toHaveBeenCalledOnce();
      expect(first.failure).toMatchObject({ resourceUrl: originalUrl, requestUrl, status: 404 });
      expect(next.failure).toMatchObject({ resourceUrl: requestUrl, requestUrl, status: 404 });
      expect(first.failure?.error.cause).toBe(next.failure?.error);
      expect(emit.mock.calls.filter(([event]) => event === 'font.loadfailed').map(([, info]) => info)).toMatchObject([
        { itemId: textItem.id, resourceUrl: originalUrl, requestUrl, status: 404 },
        { itemId: second.id, resourceUrl: requestUrl, requestUrl, status: 404 },
      ]);
      expect(emit.mock.calls.filter(([event]) => event === 'artis.error')).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('业务补拉字体后可通过 item.setFontFamily 命令重试并完成运行态应用', async () => {
    const emit = vi.fn();
    const { service, textItem, textComponent } = createFontFixture();

    service.setEventEmitter(emit as never);
    vi.spyOn(service, 'loadFontFamily')
      .mockRejectedValueOnce(new Error('origin font unavailable'))
      .mockResolvedValueOnce();

    const failedCommand = new ItemSetFontFamilyCommand({
      itemId: 'text-1',
      fontFamily: 'BusinessFont',
      fontUrl: 'origin.woff2',
      itemService: service,
    });

    failedCommand.execute();
    await expect(failedCommand.completion).rejects.toThrow('origin font unavailable');

    const recoveredCommand = new ItemSetFontFamilyCommand({
      itemId: 'text-1',
      fontFamily: 'BusinessFont',
      fontUrl: 'blob:business-font',
      itemService: service,
    });

    recoveredCommand.execute();
    await recoveredCommand.completion;

    expect(textItem.property.fontFamily).toBe('BusinessFont');
    expect(textItem.property.fontUrl).toBe('blob:business-font');
    expect(textItem.loadError).toBeNull();
    expect(textComponent.setFontFamily).toHaveBeenCalledWith('BusinessFont');
    expect(emit.mock.calls.filter(([event]) => event === 'font.loadfailed')).toHaveLength(1);
  });

  it('已过期字体请求失败时不应回调业务或覆盖最新字体', async () => {
    let rejectFirst!: (error: Error) => void;
    const first = new Promise<void>((_resolve, reject) => {
      rejectFirst = reject;
    });
    const emit = vi.fn();
    const { service, textItem, textComponent } = createFontFixture();

    service.setEventEmitter(emit as never);
    vi.spyOn(service, 'loadFontFamily')
      .mockReturnValueOnce(first)
      .mockResolvedValueOnce();

    const staleCompletion = service.updateTextContent('text-1', {
      fontFamily: 'StaleFont',
      fontUrl: 'stale.woff2',
    });

    await service.updateTextContent('text-1', {
      fontFamily: 'LatestFont',
      fontUrl: 'latest.woff2',
    });
    rejectFirst(new Error('stale failed'));
    await staleCompletion;

    expect(textItem.property.fontFamily).toBe('LatestFont');
    expect(textItem.property.fontUrl).toBe('latest.woff2');
    expect(textComponent.setFontFamily.mock.calls).toEqual([['LatestFont']]);
    expect(emit).not.toHaveBeenCalledWith('font.loadfailed', expect.anything());
  });

  it('loadFontFamily 应采用配置的最大尝试次数，并允许最终失败的来源再次加载', async () => {
    const loadError = new Error('native font load failed');
    const loadedFontFace = {} as FontFace;
    const load = vi.fn()
      .mockRejectedValueOnce(loadError)
      .mockRejectedValueOnce(loadError)
      .mockResolvedValueOnce(loadedFontFace);
    const FontFaceMock = vi.fn(function FontFaceMock () {
      return { load };
    });
    const add = vi.fn();

    vi.stubGlobal('FontFace', FontFaceMock);
    vi.stubGlobal('document', { fonts: { add } });
    const { service } = createItemService({ fontLoadMaxAttempts: 2 });

    try {
      await expect(service.loadFontFamily('custom.woff2', 'CustomFont')).rejects.toBe(loadError);
      await service.loadFontFamily('custom.woff2', 'CustomFont');

      expect(FontFaceMock).toHaveBeenCalledTimes(3);
      expect(FontFaceMock).toHaveBeenLastCalledWith('CustomFont', 'url("custom.woff2")');
      expect(add).toHaveBeenCalledWith(loadedFontFace);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('字体在最大次数前加载成功时应立即停止重试', async () => {
    const loadedFontFace = {} as FontFace;
    const load = vi.fn()
      .mockRejectedValueOnce(new Error('transient font error'))
      .mockResolvedValueOnce(loadedFontFace);
    const FontFaceMock = vi.fn(function FontFaceMock () {
      return { load };
    });
    const add = vi.fn();

    vi.stubGlobal('FontFace', FontFaceMock);
    vi.stubGlobal('document', { fonts: { add } });
    const { service } = createItemService({ fontLoadMaxAttempts: 3 });

    try {
      await service.loadFontFamily('custom.woff2', 'CustomFont');

      expect(FontFaceMock).toHaveBeenCalledTimes(2);
      expect(load).toHaveBeenCalledTimes(2);
      expect(add).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('动态子集字体应补齐当前文本并绕开同 family 缓存', async () => {
    const { service, textItem, textComponent } = createFontFixture();
    const loadFontFamily = vi.spyOn(service, 'loadFontFamily').mockResolvedValue();
    const fontUrl = 'https://example.com/font?fontFamily=SubsetFont&text=%E5%B7%B2%E6%9C%89';

    await service.updateTextContent('text-1', {
      fontFamily: 'SubsetFont',
      fontUrl,
    });

    expect(loadFontFamily).toHaveBeenCalledOnce();
    const [runtimeUrl, runtimeFontFamily] = loadFontFamily.mock.calls[0];

    expect(new URL(runtimeUrl).searchParams.get('text')).toBe('已有Helo');
    expect(runtimeFontFamily).toMatch(/^ArtisFont-[a-z0-9]+$/);
    expect(textComponent.setFontFamily).toHaveBeenCalledWith(runtimeFontFamily);
    expect(textItem.property.fontFamily).toBe('SubsetFont');
    expect(textItem.property.fontUrl).toBe(fontUrl);
  });

  it('较早字体请求迟到时不得覆盖最新字体', async () => {
    let resolveFirst!: () => void;
    let resolveSecond!: () => void;
    const first = new Promise<void>(resolve => {
      resolveFirst = resolve;
    });
    const second = new Promise<void>(resolve => {
      resolveSecond = resolve;
    });
    const { service, textItem, textComponent } = createFontFixture();

    vi.spyOn(service, 'loadFontFamily').mockImplementation(url => url === 'first.woff' ? first : second);

    const firstCompletion = service.updateTextContent('text-1', {
      fontFamily: 'FirstFont',
      fontUrl: 'first.woff',
    });
    const secondCompletion = service.updateTextContent('text-1', {
      fontFamily: 'SecondFont',
      fontUrl: 'second.woff',
    });

    resolveSecond();
    await secondCompletion;
    resolveFirst();
    await firstCompletion;

    expect(textItem.property.fontFamily).toBe('SecondFont');
    expect(textItem.property.fontUrl).toBe('second.woff');
    expect(textComponent.setFontFamily.mock.calls).toEqual([['SecondFont']]);
  });

  it('无 fontUrl 时同步应用系统字体并使在途自定义字体请求失效', async () => {
    let resolveDelay!: () => void;
    const pending = new Promise<void>(resolve => {
      resolveDelay = resolve;
    });
    const { service, textItem, textComponent } = createFontFixture();

    vi.spyOn(service, 'loadFontFamily').mockReturnValue(pending);
    const customCompletion = service.updateTextContent('text-1', {
      fontFamily: 'CustomFont',
      fontUrl: 'custom.woff',
    });

    await service.updateTextContent('text-1', { fontFamily: 'sans-serif' });

    expect(textItem.property.fontFamily).toBe('sans-serif');
    expect(textItem.property.fontUrl).toBeUndefined();
    expect(textComponent.setFontFamily.mock.calls).toEqual([['sans-serif']]);

    resolveDelay();
    await customCompletion;
    expect(textComponent.setFontFamily.mock.calls).toEqual([['sans-serif']]);
  });

  it('带 fontUrl 的文本创建应启动字体任务，失败仅触发降级而不取消元素创建', async () => {
    const { service } = createItemService();
    const textItem = new TextItem({
      id: 'created-text',
      name: 'text',
      property: {
        position: [0, 0],
        width: 200,
        height: 48,
        text: 'Created',
        fontSize: 24,
        lineHeight: 48,
        fontFamily: 'CreatedFont',
        fontUrl: 'created.woff2',
        color: [0, 0, 0, 1],
      },
    });

    vi.spyOn(service.creatorService, 'createTextItem').mockReturnValue(textItem);
    const loadError = new Error('create font failed');
    const updateTextContent = vi.spyOn(service, 'updateTextContent').mockRejectedValue(loadError);

    const result = service.createItemCore({
      id: 'created-text',
      type: ArtisItemType.TEXT,
      property: {
        position: [0, 0],
        width: 200,
        height: 48,
        text: 'Created',
        fontSize: 24,
        lineHeight: 48,
        fontFamily: 'CreatedFont',
        fontUrl: 'created.woff2',
        color: [0, 0, 0, 1],
      },
    });

    expect(result.id).toBe('created-text');
    expect(updateTextContent).toHaveBeenCalledWith('created-text', {
      fontFamily: 'CreatedFont',
      fontUrl: 'created.woff2',
    });
    await expect(result.resourcePromise).resolves.toBeUndefined();
  });
});
