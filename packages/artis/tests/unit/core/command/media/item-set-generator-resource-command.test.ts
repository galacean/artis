/**
 * Unit test for ItemSetGeneratorResourceCommand
 *
 * execute/redo synchronously recapture the real ID through setGeneratorResourceCoreConversion,
 * undoes the synchronization of the real ID by calling createItemCore.
 */
import { it, vi, expect, describe } from 'vitest';
import { ItemDiagnosticsService } from '../../../../../src/core/service/item/item-diagnostics-service';
import { ItemSetGeneratorResourceCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import { ArtisItemType } from '../../../../../src/core/item';

/**
 * Create a generator resource spy that controls the type of element and generates the ID.
 * @param itemType The type of the element returned by the getItemSchema method.
 * @param convertedId Real ID returned by setGeneratorResourceCore
 */
function createMockItemService (itemType: string = ArtisItemType.GENERATOR, convertedId = 'gen-1') {
  const diagnostics = new ItemDiagnosticsService();

  return {
    withFailureSink: diagnostics.withFailureSink.bind(diagnostics),
    captureFailureSink: diagnostics.captureFailureSink.bind(diagnostics),
    getItemSchema: vi.fn(() => ({ type: itemType, id: 'gen-1', property: { generatorType: 'image' } })),
    setGeneratorResourceCoreConversion: vi.fn<ItemService['setGeneratorResourceCoreConversion']>(() => ({ id: convertedId })),
    getLoadError: vi.fn<ItemService['getLoadError']>(() => null),
    removeItem: vi.fn(),
    createItemCore: vi.fn((schema: { id?: string }): { id: string; resourcePromise?: Promise<void> } => ({ id: schema.id ?? convertedId })),
  };
}

/**
 * Convert the smallest spy object to an ItemService as required by the command constructor.
 * @param mock Current test creates an ItemService spy.
 */
function asItemService (mock: ReturnType<typeof createMockItemService>): ItemService {
  return mock as unknown as ItemService;
}

describe('ItemSetGeneratorResourceCommand', () => {
  it('execute: 应快照原 generator 并设置资源，重捕真实 id', () => {
    const itemService = createMockItemService();
    const command = new ItemSetGeneratorResourceCommand({
      itemId: 'gen-1',
      resourceUrl: 'https://example.com/image.png',
      itemService: asItemService(itemService),
    });

    command.execute();

    expect(itemService.getItemSchema).toHaveBeenCalledWith('gen-1', true);
    expect(itemService.setGeneratorResourceCoreConversion).toHaveBeenCalledWith('gen-1', 'https://example.com/image.png');
  });

  it('undo: 应删除转换后的元素并重建原 generator', () => {
    const itemService = createMockItemService();
    const command = new ItemSetGeneratorResourceCommand({
      itemId: 'gen-1',
      resourceUrl: 'https://example.com/image.png',
      itemService: asItemService(itemService),
    });

    command.execute();
    command.undo();

    expect(itemService.removeItem).toHaveBeenCalledWith('gen-1');
    expect(itemService.createItemCore).toHaveBeenCalledTimes(1);
    const schema = (itemService.createItemCore as ReturnType<typeof vi.fn>).mock.calls[0][0];

    expect(schema.type).toBe(ArtisItemType.GENERATOR);
  });

  it('redo: 应重新设置资源', () => {
    const itemService = createMockItemService();
    const command = new ItemSetGeneratorResourceCommand({
      itemId: 'gen-1',
      resourceUrl: 'https://example.com/image.png',
      itemService: asItemService(itemService),
    });

    command.execute();
    command.undo();
    itemService.setGeneratorResourceCoreConversion.mockClear();
    command.redo();

    expect(itemService.setGeneratorResourceCoreConversion).toHaveBeenCalledWith('gen-1', 'https://example.com/image.png');
  });

  it('非 generator 类型时不应快照', () => {
    const itemService = createMockItemService(ArtisItemType.SPRITE);
    const command = new ItemSetGeneratorResourceCommand({
      itemId: 'sprite-1',
      resourceUrl: 'https://example.com/image.png',
      itemService: asItemService(itemService),
    });

    command.execute();
    command.undo();

    expect(itemService.removeItem).not.toHaveBeenCalled();
    expect(itemService.createItemCore).not.toHaveBeenCalled();
  });

  it('execute 捕获 instanceId 基准 id（SceneArtis 风格，≠入参 id）', () => {
    const itemService = createMockItemService(ArtisItemType.GENERATOR, 'inst-converted');
    const command = new ItemSetGeneratorResourceCommand({
      itemId: 'gen-1',
      resourceUrl: 'img.png',
      itemService: asItemService(itemService),
    });

    command.execute();
    command.undo();

    // undo deletes the execute's real ID (inst-converted), maintaining the chain.
    expect(itemService.removeItem).toHaveBeenCalledWith('inst-converted');
  });

  it('撤销恢复元素的资源任务 rejection 保持 completion 失败并提供详情', async () => {
    const failure = new Error('generator restore failed');
    const itemService = createMockItemService();

    itemService.createItemCore.mockReturnValue({ id: 'gen-1', resourcePromise: Promise.reject(failure) });
    const command = new ItemSetGeneratorResourceCommand({
      itemId: 'gen-1',
      resourceUrl: 'https://example.com/image.png',
      itemService: asItemService(itemService),
    });

    command.execute();
    command.undo();

    await expect(command.completion).rejects.toBe(failure);
    expect(command.failure).toMatchObject({
      error: failure,
      stage: 'resource-load',
      itemId: 'gen-1',
    });
  });

  it('execute 转换后元素的资源失败衔接 completion,不吞成假成功', /** Fix the candidate execution path completion to immediately resolve successfully. */ async () => {
    const itemService = createMockItemService();

    const failure = Object.assign(new Error('Forbidden'), { status: 403 });
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });

    itemService.setGeneratorResourceCoreConversion.mockImplementation(() => {
      const sink = itemService.captureFailureSink();
      const resourcePromise = pending.then(() => {
        sink?.({ error: failure, itemId: 'gen-1', resource: { resourceUrl: 'https://example.com/broken.png' } });
      });

      return { id: 'gen-1', resourcePromise };
    });
    const command = new ItemSetGeneratorResourceCommand({
      itemId: 'gen-1',
      resourceUrl: 'https://example.com/broken.png',
      itemService: asItemService(itemService),
    });

    command.execute();

    let settled = false;

    void command.completion.then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    finish();
    await command.completion;
    expect(command.failure).toMatchObject({
      stage: 'resource-replace',
      status: 403,
      itemId: 'gen-1',
      resourceUrl: 'https://example.com/broken.png',
    });
  });
});
