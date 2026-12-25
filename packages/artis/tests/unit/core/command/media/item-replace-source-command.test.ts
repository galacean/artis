import { describe, expect, it, vi } from 'vitest';
import { ItemDiagnosticsService } from '../../../../../src/core/service/item/item-diagnostics-service';
import { ItemReplaceSourceCommand } from '../../../../../src/core/command';
import { ArtisItemType } from '../../../../../src/core/item';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';

type ReplaceableItemType = ArtisItemType.SPRITE | ArtisItemType.VIDEO | ArtisItemType.EFFECTS

/**
 * Construct the source command and its minimum runtime dependencies.
 * @param type Element type
 * @param replaceResult Low-level source-replacement transaction result; Error simulates the resource layer writing loadError and returning false
 */
function createHarness (type: ReplaceableItemType, replaceResult: boolean | Promise<boolean> | Error = true) {
  const sourceKey = type === ArtisItemType.SPRITE
    ? 'image'
    : type === ArtisItemType.VIDEO ? 'video' : 'effects';
  const store = {
    items: [{
      id: 'item-1',
      type,
      property: { [sourceKey]: 'old-resource' },
    }],
  } as unknown as ArtisStore;
  // Simulate real timing: the item has no error before replacement fails; only afterward does the resource layer write loadError.
  let resourceFailed = false;
  const diagnostics = new ItemDiagnosticsService();
  const itemService = {
    withFailureSink: diagnostics.withFailureSink.bind(diagnostics),
    replaceSourceSilent: vi.fn(async () => {
      if (replaceResult instanceof Error) {
        resourceFailed = true;
        diagnostics.captureFailureSink()?.({ error: replaceResult, itemId: 'item-1', resource: { resourceUrl: 'new-resource' } });

        return false;
      }

      return replaceResult;
    }),
    getLoadError: vi.fn(() => resourceFailed && replaceResult instanceof Error ? replaceResult : null),
    pauseVideoItem: vi.fn(),
    pauseEffectsItem: vi.fn(),
  };
  const command = new ItemReplaceSourceCommand({
    itemId: 'item-1',
    newUrl: 'new-resource',
    itemService: itemService as unknown as ItemService,
    store,
  });

  return { command, itemService, store };
}

describe('ItemReplaceSourceCommand', () => {
  it('视频换源事务完成后再将新资源暂停', async () => {
    let resolveReplace!: (result: boolean) => void;
    const replacing = new Promise<boolean>(resolve => {
      resolveReplace = resolve;
    });
    const { command, itemService } = createHarness(ArtisItemType.VIDEO, replacing);

    command.execute();
    await Promise.resolve();

    expect(itemService.replaceSourceSilent).toHaveBeenCalledWith('item-1', 'new-resource');
    expect(itemService.pauseVideoItem).not.toHaveBeenCalled();

    resolveReplace(true);
    await command.completion;

    expect(itemService.pauseVideoItem).toHaveBeenCalledWith('item-1');
    expect(itemService.pauseEffectsItem).not.toHaveBeenCalled();
  });

  it('动效换源成功后暂停新子合成', async () => {
    const { command, itemService } = createHarness(ArtisItemType.EFFECTS);

    command.execute();
    await command.completion;

    expect(itemService.pauseEffectsItem).toHaveBeenCalledWith('item-1');
    expect(itemService.pauseVideoItem).not.toHaveBeenCalled();
  });

  it.each([ArtisItemType.VIDEO, ArtisItemType.EFFECTS] as const)(
    '%s 资源失败时 completion 保持 resolve 且提供失败详情',
    async type => {
      const failure = new Error('resource replace failed');
      const { command, itemService } = createHarness(type, failure);

      command.execute();
      await expect(command.completion).resolves.toBeUndefined();

      expect(command.failure).toMatchObject({
        error: failure,
        code: 'resource-replace-failed',
        stage: 'resource-replace',
        itemId: 'item-1',
        resourceUrl: 'new-resource',
      });
      expect(command.failures).toEqual([command.failure]);
      expect(itemService.pauseVideoItem).not.toHaveBeenCalled();
      expect(itemService.pauseEffectsItem).not.toHaveBeenCalled();
    },
  );

  it('元素缺失或类型不支持返回 false 时 completion 仍静默完成', /** Distinguish between "failure may throw" and "no action to take" silent paths. */ async () => {
    const { command, itemService } = createHarness(ArtisItemType.VIDEO, false);

    command.execute();
    await expect(command.completion).resolves.toBeUndefined();

    expect(itemService.pauseVideoItem).not.toHaveBeenCalled();
  });

  it('图片换源成功时不操作媒体播放状态', async () => {
    const { command, itemService } = createHarness(ArtisItemType.SPRITE);

    command.execute();
    await command.completion;

    expect(itemService.pauseVideoItem).not.toHaveBeenCalled();
    expect(itemService.pauseEffectsItem).not.toHaveBeenCalled();
  });

  it('undo 和 redo 换源成功后同样保持动效暂停', async () => {
    const { command, itemService } = createHarness(ArtisItemType.EFFECTS);

    command.undo();
    await command.completion;
    expect(itemService.replaceSourceSilent).toHaveBeenLastCalledWith('item-1', 'old-resource');
    expect(itemService.pauseEffectsItem).toHaveBeenCalledTimes(1);

    command.redo();
    await command.completion;
    expect(itemService.replaceSourceSilent).toHaveBeenLastCalledWith('item-1', 'new-resource');
    expect(itemService.pauseEffectsItem).toHaveBeenCalledTimes(2);
  });
});
