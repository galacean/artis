/**
 * ItemUpdatePropertyCommand unit test
 */
import { it, vi, expect, describe } from 'vitest';
import { ItemDiagnosticsService } from '../../../../../src/core/service/item/item-diagnostics-service';
import { ItemUpdatePropertyCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';
import { ArtisItemType } from '../../../../../src/core/item';

/**
 * Test item stub: use ArtisItemType for type to avoid string widening, and a loose Record for property.
 * So that you can freely fill in the required fields (the `createMockStore` function casts the `Store` into the `Store` object, similar to the `property` inside the command).
 * read-compatible through `as Record<string, unknown>`).
 */
type TestItem = {
  id: string;
  type: ArtisItemType;
  property: Record<string, unknown>;
  name?: string;
  parentId?: string;
  duration?: number;
  delay?: number;
  endBehavior?: unknown;
  visible?: boolean;
  isLocked?: boolean;
}

function createMockStore (items: TestItem[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/** Create an element replica with any property. */
function makeItem (id: string, type: ArtisItemType, property: Record<string, unknown>): TestItem {
  return { id, type, property };
}

type MockItemService = ItemService & { calls: Record<string, ReturnType<typeof vi.fn>> }

/**
 * Create a mock ItemService to record calls to each route method.
 */
function createMockItemService (): MockItemService {
  const calls = {
    updateItemTransform: vi.fn(),
    updateTextContent: vi.fn(() => Promise.resolve()),
    updateSpriteImage: vi.fn(() => Promise.resolve()),
    updateSpriteColorAdjustment: vi.fn(() => Promise.resolve()),
    updateVideoContent: vi.fn(),
    updateEffectsSource: vi.fn(() => Promise.resolve()),
    updateFrameLayoutMode: vi.fn(),
    updateGeneratorType: vi.fn(),
    updateItemLoadingTips: vi.fn(),
    findPlayerItemById: vi.fn(() => undefined),
    updateCustomItem: vi.fn(() => false),
    recordItemPropertyMutation: vi.fn(),
  };

  return { ...calls, calls } as unknown as MockItemService;
}

function command (
  store: ArtisStore,
  itemService: ReturnType<typeof createMockItemService>,
  itemId: string,
  propertyKey: string,
  newValue: unknown,
): ItemUpdatePropertyCommand {
  return new ItemUpdatePropertyCommand({ itemId, property: { [propertyKey]: newValue }, store, itemService });
}

function batchCommand (
  store: ArtisStore,
  itemService: ReturnType<typeof createMockItemService>,
  itemId: string,
  property: Record<string, unknown>,
): ItemUpdatePropertyCommand {
  return new ItemUpdatePropertyCommand({ itemId, property, store, itemService });
}

describe('ItemUpdatePropertyCommand - 元素特殊属性路由', () => {
  describe('元素可见性 visible（顶层字段，同步 Player）', () => {
    it('设置 visible 同步顶层 ArtisItem.visible 并调用 Player setVisible、记录属性变更', () => {
      const item = { id: 'sprite-1', type: ArtisItemType.SPRITE, visible: true, property: {} } as unknown as TestItem;
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const setVisible = vi.fn();

      itemService.calls.findPlayerItemById.mockReturnValueOnce({ setVisible });

      const cmd = command(store, itemService, 'sprite-1', 'visible', false);

      cmd.execute();

      expect(item.visible).toBe(false);
      expect(setVisible).toHaveBeenCalledWith(false);
      expect(itemService.calls.recordItemPropertyMutation).toHaveBeenCalledWith('sprite-1', ['visible']);
    });

    it('undo / redo：可见性在 Player 与顶层字段间一致还原', () => {
      const item = { id: 'sprite-1', type: ArtisItemType.SPRITE, visible: true, property: {} } as unknown as TestItem;
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const setVisible = vi.fn();

      itemService.calls.findPlayerItemById.mockReturnValue({ setVisible });

      const cmd = command(store, itemService, 'sprite-1', 'visible', false);

      cmd.execute();
      expect(item.visible).toBe(false);
      expect(setVisible).toHaveBeenLastCalledWith(false);

      cmd.undo();
      expect(item.visible).toBe(true);
      expect(setVisible).toHaveBeenLastCalledWith(true);

      cmd.redo();
      expect(item.visible).toBe(false);
      expect(setVisible).toHaveBeenLastCalledWith(false);
    });

    it('值未变化时不触发同步与记录', () => {
      const item = { id: 'sprite-1', type: ArtisItemType.SPRITE, visible: false, property: {} } as unknown as TestItem;
      const store = createMockStore([item]);
      const itemService = createMockItemService();

      const cmd = command(store, itemService, 'sprite-1', 'visible', false);

      cmd.execute();
      expect(itemService.calls.findPlayerItemById).not.toHaveBeenCalled();
      expect(itemService.calls.recordItemPropertyMutation).not.toHaveBeenCalled();
    });
  });

  describe('文本 fontFamily（同时给名称与地址）', () => {
    it('对象形式 { fontFamily, fontUrl }：名称经 updateTextContent、地址写 property', () => {
      const item = makeItem('text-1', ArtisItemType.TEXT, { fontFamily: 'Arial', fontUrl: 'old-url' });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const cmd = command(store, itemService, 'text-1', 'fontFamily', { fontFamily: 'HeiTi', fontUrl: 'new-url' });

      cmd.execute();

      // The code should be formatted as follows: fontFamily + fontUrl should be paired, and the target state should be written by ItemService.
      expect(itemService.calls.updateTextContent).toHaveBeenCalledWith('text-1', { fontFamily: 'HeiTi', fontUrl: 'new-url' });
    });

    it('裸字符串：按无 URL 系统字体下发', () => {
      const item = makeItem('text-1', ArtisItemType.TEXT, { fontFamily: 'Arial', fontUrl: 'keep-url' });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const cmd = command(store, itemService, 'text-1', 'fontFamily', 'HeiTi');

      cmd.execute();

      expect(itemService.calls.updateTextContent).toHaveBeenCalledWith('text-1', { fontFamily: 'HeiTi', fontUrl: undefined });
    });

    it('undo：名称与地址一并还原（快照成对）', () => {
      const item = makeItem('text-1', ArtisItemType.TEXT, { fontFamily: 'Arial', fontUrl: 'old-url' });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const cmd = command(store, itemService, 'text-1', 'fontFamily', { fontFamily: 'HeiTi', fontUrl: 'new-url' });

      cmd.execute();
      cmd.undo();

      expect(itemService.calls.updateTextContent).toHaveBeenLastCalledWith('text-1', { fontFamily: 'Arial', fontUrl: 'old-url' });
    });

    it('undo：空默认字体名称和 URL 也应恢复', () => {
      const item = makeItem('text-1', ArtisItemType.TEXT, { fontFamily: '', fontUrl: undefined });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const cmd = command(store, itemService, 'text-1', 'fontFamily', 'HeiTi');

      cmd.execute();
      cmd.undo();

      expect(itemService.calls.updateTextContent).toHaveBeenLastCalledWith('text-1', {
        fontFamily: '',
        fontUrl: undefined,
      });
    });

    it('completion 聚合字体加载任务', async () => {
      let resolve!: () => void;
      const pending = new Promise<void>(_resolve => {
        resolve = _resolve;
      });
      const item = makeItem('text-1', ArtisItemType.TEXT, { fontFamily: 'Arial' });
      const itemService = createMockItemService();

      itemService.calls.updateTextContent.mockReturnValueOnce(pending);
      const cmd = command(createMockStore([item]), itemService, 'text-1', 'fontFamily', 'HeiTi');
      let completed = false;

      cmd.execute();
      void cmd.completion.then(() => {
        completed = true;
      });
      await Promise.resolve();
      expect(completed).toBe(false);

      resolve();
      await cmd.completion;
      expect(completed).toBe(true);
    });
  });

  it('资源属性更新失败时保留 completion rejection 与结构化详情', async () => {
    const failure = new Error('image replace failed');
    const item = makeItem('sprite-1', ArtisItemType.SPRITE, { image: 'old.png' });
    const itemService = createMockItemService();

    itemService.calls.updateSpriteImage.mockRejectedValueOnce(failure);
    const cmd = command(createMockStore([item]), itemService, 'sprite-1', 'image', 'new.png');

    cmd.execute();

    await expect(cmd.completion).rejects.toBe(failure);
    expect(cmd.failure).toMatchObject({
      error: failure,
      stage: 'resource-replace',
      itemId: 'sprite-1',
      resourceUrl: 'new.png',
    });
  });

  describe('画板 layoutMode', () => {
    it('free → auto：经 updateFrameLayoutMode 触发自动布局', () => {
      const item = makeItem('frame-1', ArtisItemType.FRAME, { layoutMode: 'free', children: [] });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const cmd = command(store, itemService, 'frame-1', 'layoutMode', 'auto');

      cmd.execute();

      expect(itemService.calls.updateFrameLayoutMode).toHaveBeenCalledWith('frame-1', 'auto');
    });

    it('undo：还原为旧模式', () => {
      const item = makeItem('frame-1', ArtisItemType.FRAME, { layoutMode: 'free', children: [] });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const cmd = command(store, itemService, 'frame-1', 'layoutMode', 'auto');

      cmd.execute();
      cmd.undo();

      // The old value of `property.layoutMode` is 'free', and the normalized value remains 'free'.
      expect(itemService.calls.updateFrameLayoutMode).toHaveBeenLastCalledWith('frame-1', 'free');
    });
  });

  describe('视频播放控制', () => {
    it('muted/transparent/playbackRate/volume 经 updateVideoContent 同步', () => {
      const item = makeItem('video-1', ArtisItemType.VIDEO, { video: '', muted: false });
      const store = createMockStore([item]);
      const itemService = createMockItemService();

      command(store, itemService, 'video-1', 'volume', 0.5).execute();
      command(store, itemService, 'video-1', 'muted', true).execute();

      expect(itemService.calls.updateVideoContent).toHaveBeenCalledWith('video-1', { volume: 0.5 });
      expect(itemService.calls.updateVideoContent).toHaveBeenCalledWith('video-1', { muted: true });
      // Do not incorrectly route through text/image handling.
      expect(itemService.calls.updateTextContent).not.toHaveBeenCalled();
    });
  });

  describe('图片调色', () => {
    it('经 updateSpriteColorAdjustment 路由，并等待贴图任务完成后再结算命令', async () => {
      const item = makeItem('sprite-1', ArtisItemType.SPRITE, {
        image: 'image.png',
        colorAdjustment: { hue: 0, saturation: 0, brightness: 0, contrast: 0 },
      });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      let resolve!: () => void;
      const completion = new Promise<void>(_resolve => {
        resolve = _resolve;
      });

      itemService.calls.updateSpriteColorAdjustment.mockReturnValue(completion);
      const cmd = command(store, itemService, 'sprite-1', 'colorAdjustment', { hue: 30 });

      cmd.execute();

      expect(cmd.deferHistoryUntilCompletion).toBe(true);
      expect(itemService.calls.updateSpriteColorAdjustment).toHaveBeenCalledWith('sprite-1', { hue: 30 });

      let settled = false;

      void cmd.completion.then(() => {
        settled = true;
      });
      await Promise.resolve();
      expect(settled).toBe(false);

      resolve();
      await cmd.completion;
      expect(settled).toBe(true);
    });
  });

  describe('生成器 generatorType', () => {
    it('经 updateGeneratorType 修改', () => {
      const item = makeItem('gen-1', ArtisItemType.GENERATOR, { generatorType: 'image' });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const cmd = command(store, itemService, 'gen-1', 'generatorType', 'video');

      cmd.execute();

      expect(itemService.calls.updateGeneratorType).toHaveBeenCalledWith('gen-1', 'video');
    });
  });

  describe('文本样式属性', () => {
    it('fontSize 经 updateTextContent 同步', () => {
      const item = makeItem('text-1', ArtisItemType.TEXT, { fontSize: 24, fontFamily: 'Arial' });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const cmd = command(store, itemService, 'text-1', 'fontSize', 36);

      cmd.execute();

      expect(itemService.calls.updateTextContent).toHaveBeenCalledWith('text-1', { fontSize: 36 });
    });
  });

  describe('通用属性', () => {
    it('基础属性优先写入元素本体，并支持撤销/重做', () => {
      const item = { ...makeItem('sprite-1', ArtisItemType.SPRITE, { name: 'property-name', opacity: 1 }), name: '旧名称' };
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const cmd = command(store, itemService, 'sprite-1', 'name', '新名称');

      cmd.execute();
      expect(item.name).toBe('新名称');
      expect(item.property.name).toBe('property-name');
      expect(itemService.calls.recordItemPropertyMutation).toHaveBeenCalledWith('sprite-1', ['name']);

      cmd.undo();
      expect(item.name).toBe('旧名称');

      cmd.redo();
      expect(item.name).toBe('新名称');
    });

    it('loadingTips 经 ItemService 同步，并在 undo 时恢复旧文案', () => {
      const item = makeItem('sprite-1', ArtisItemType.SPRITE, { loadingTips: { type: 'text', text: '排队中' } });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const cmd = command(store, itemService, 'sprite-1', 'loadingTips', { type: 'text', text: '生成中' });

      cmd.execute();
      cmd.undo();

      expect(itemService.calls.updateItemLoadingTips.mock.calls).toEqual([
        ['sprite-1', { type: 'text', text: '生成中' }],
        ['sprite-1', { type: 'text', text: '排队中' }],
      ]);
    });

    it('opacity 仅写 property，不调用任何同步方法', () => {
      const item = makeItem('sprite-1', ArtisItemType.SPRITE, { image: '', opacity: 1 });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const cmd = command(store, itemService, 'sprite-1', 'opacity', 0.5);

      cmd.execute();

      expect(item.property.opacity).toBe(0.5);
      // General properties must not trigger any Player synchronization methods.
      expect(itemService.calls.updateTextContent).not.toHaveBeenCalled();
      expect(itemService.calls.updateItemTransform).not.toHaveBeenCalled();
    });
  });

  describe('批量属性', () => {
    it('execute / undo / redo：一次应用并恢复整组属性', () => {
      const item = { ...makeItem('sprite-1', ArtisItemType.SPRITE, { opacity: 1, custom: true }), visible: true };
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const cmd = batchCommand(store, itemService, 'sprite-1', { opacity: 0.5, custom: false, visible: false });

      cmd.execute();
      expect(item.property).toMatchObject({ opacity: 0.5, custom: false });
      expect(item.visible).toBe(false);

      cmd.undo();
      expect(item.property).toMatchObject({ opacity: 1, custom: true });
      expect(item.visible).toBe(true);

      cmd.redo();
      expect(item.property).toMatchObject({ opacity: 0.5, custom: false });
      expect(item.visible).toBe(false);
    });

    it('同一批次中的属性仍分别走各自的 Player 同步路由', () => {
      const item = makeItem('text-1', ArtisItemType.TEXT, { fontSize: 24, color: [0, 0, 0, 1], opacity: 1 });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const cmd = batchCommand(store, itemService, 'text-1', {
        fontSize: 36,
        color: [1, 0, 0, 1],
        opacity: 0.5,
      });

      cmd.execute();

      expect(itemService.calls.updateTextContent).toHaveBeenCalledWith('text-1', { fontSize: 36 });
      expect(itemService.calls.updateTextContent).toHaveBeenCalledWith('text-1', { color: [1, 0, 0, 1] });
      expect(item.property.opacity).toBe(0.5);
    });

    it('undo 逆序恢复属性，与原 CompositeCommand 批处理语义一致', () => {
      const item = makeItem('text-1', ArtisItemType.TEXT, { fontSize: 24, color: [0, 0, 0, 1] });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const cmd = batchCommand(store, itemService, 'text-1', {
        fontSize: 36,
        color: [1, 0, 0, 1],
      });

      cmd.execute();
      itemService.calls.updateTextContent.mockClear();
      cmd.undo();

      expect(itemService.calls.updateTextContent.mock.calls).toEqual([
        ['text-1', { color: [0, 0, 0, 1] }],
        ['text-1', { fontSize: 24 }],
      ]);
    });

    it('构造时复制 property，避免调用方后续修改影响命令', () => {
      const item = makeItem('sprite-1', ArtisItemType.SPRITE, { opacity: 1 });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const property = { opacity: 0.5 };
      const cmd = batchCommand(store, itemService, 'sprite-1', property);

      property.opacity = 0.2;
      cmd.execute();

      expect(item.property.opacity).toBe(0.5);
    });

    it('空 property 不进入历史', () => {
      const item = makeItem('sprite-1', ArtisItemType.SPRITE, { opacity: 1 });
      const cmd = batchCommand(createMockStore([item]), createMockItemService(), 'sprite-1', {});

      expect(cmd.isHistorical).toBe(false);
    });
  });

  describe('合并', () => {
    it('同元素同属性连续修改合并为新值', () => {
      const item = makeItem('sprite-1', ArtisItemType.SPRITE, { image: '', opacity: 1 });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const a = command(store, itemService, 'sprite-1', 'opacity', 0.5);
      const b = command(store, itemService, 'sprite-1', 'opacity', 0.2);

      expect(a.merge(b)).toBe(true);
      expect(item.property.opacity).toBe(1); // Do not immediately apply the merge.
    });

    it('合并后存量命令能读到合流代（候选）的资源失败', /** merge occurs before candidate execution, and failure can only occur on the candidate instance. */ async () => {
      const item = makeItem('sprite-1', ArtisItemType.SPRITE, { image: 'old.png' });
      const store = createMockStore([item]);
      const failure = new Error('Load image fail: new.png');
      /** Simulate real timing: only after application 2 (the candidate command) fails does the resource layer write loadError. */
      let updates = 0;
      const itemService = createMockItemService();

      const diagnostics = new ItemDiagnosticsService();

      itemService.withFailureSink = diagnostics.withFailureSink.bind(diagnostics);
      itemService.updateSpriteImage = vi.fn(async (id: string, url: string) => {
        const sink = diagnostics.captureFailureSink();

        updates += 1;
        if (updates >= 2) {
          sink?.({ error: failure, itemId: id, resource: { resourceUrl: url } });
        }
      });
      const a = command(store, itemService, 'sprite-1', 'image', 'new.png');
      const b = command(store, itemService, 'sprite-1', 'image', 'newer.png');

      a.execute();
      await a.completion;
      expect(a.merge(b)).toBe(true);
      b.execute();
      a.completion = b.completion;
      await a.completion;

      expect(a.failure).toMatchObject({ error: failure, stage: 'resource-replace', itemId: 'sprite-1' });
      expect(b.failure).toMatchObject({ error: failure });
    });

    it('不同属性不合并', () => {
      const item = makeItem('text-1', ArtisItemType.TEXT, { fontSize: 24 });
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const a = command(store, itemService, 'text-1', 'fontSize', 36);
      const b = command(store, itemService, 'text-1', 'color', [1, 0, 0, 1]);

      expect(a.merge(b)).toBe(false);
    });

    it('相同属性集合的批量修改可合并，并采用最新值', () => {
      const item = { ...makeItem('sprite-1', ArtisItemType.SPRITE, { opacity: 1, custom: true }), visible: true };
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const a = batchCommand(store, itemService, 'sprite-1', { opacity: 0.5, custom: false, visible: false });
      const b = batchCommand(store, itemService, 'sprite-1', { custom: true, opacity: 0.2, visible: true });

      a.execute();
      b.execute();
      expect(a.merge(b)).toBe(true);
      a.undo();
      expect(item.property).toMatchObject({ opacity: 1, custom: true });
      expect(item.visible).toBe(true);
      a.redo();
      expect(item.property).toMatchObject({ opacity: 0.2, custom: true });
      expect(item.visible).toBe(true);
    });

    it('不同属性集合的批量修改不合并', () => {
      const item = { ...makeItem('sprite-1', ArtisItemType.SPRITE, { opacity: 1, custom: true }), visible: true };
      const store = createMockStore([item]);
      const itemService = createMockItemService();
      const a = batchCommand(store, itemService, 'sprite-1', { opacity: 0.5, custom: false, visible: false });
      const b = batchCommand(store, itemService, 'sprite-1', { opacity: 0.2 });

      expect(a.merge(b)).toBe(false);
    });
  });
});
