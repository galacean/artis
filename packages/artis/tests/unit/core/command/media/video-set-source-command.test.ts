import { describe, expect, it, vi } from 'vitest';
import { ItemDiagnosticsService } from '../../../../../src/core/service/item/item-diagnostics-service';
import { VideoSetSourceCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';

/**
 * Construct the video source switching command with its minimum runtime dependencies.
 * @param updateVideoContent Implementing the update port for video attribute changes
 */
function createHarness (updateVideoContent: (id: string, content: { videoUrl: string }) => Promise<void>, loadError?: Error) {
  const store = {
    items: [{
      id: 'video-1',
      type: 'video',
      property: { video: 'old.mp4' },
    }],
  } as unknown as ArtisStore;
  // Simulate real timing: the item has no error before replacement fails; only afterward does the resource layer write loadError.
  let loadErrorCommitted = false;
  const diagnostics = new ItemDiagnosticsService();
  const itemService = {
    withFailureSink: diagnostics.withFailureSink.bind(diagnostics),
    updateVideoContent: vi.fn(async (id: string, content: { videoUrl: string }) => {
      const sink = diagnostics.captureFailureSink();
      const result = await updateVideoContent(id, content);

      loadErrorCommitted = true;
      if (loadError) {
        sink?.({ error: loadError, itemId: id, resource: { resourceUrl: content.videoUrl } });
      }

      return result;
    }),
    getLoadError: vi.fn(() => loadErrorCommitted ? loadError ?? null : null),
  };
  const command = new VideoSetSourceCommand({
    itemId: 'video-1',
    newVideoUrl: 'new.mp4',
    itemService: itemService as unknown as ItemService,
    store,
  });

  return { command, itemService, store };
}

describe('VideoSetSourceCommand', () => {
  it('execute/undo/redo 走严格视频换源入口并操作对应地址', async () => {
    const { command, itemService } = createHarness(async () => undefined);

    command.execute();
    await command.completion;
    expect(itemService.updateVideoContent).toHaveBeenNthCalledWith(1, 'video-1', { videoUrl: 'new.mp4' });

    command.undo();
    await command.completion;
    expect(itemService.updateVideoContent).toHaveBeenNthCalledWith(2, 'video-1', { videoUrl: 'old.mp4' });

    command.redo();
    await command.completion;
    expect(itemService.updateVideoContent).toHaveBeenNthCalledWith(3, 'video-1', { videoUrl: 'new.mp4' });
  });

  it('可恢复换源失败时 completion resolve 并提供原始错误', async () => {
    const failure = new Error('resource replace failed');
    const { command } = createHarness(async () => undefined, failure);

    command.execute();
    await expect(command.completion).resolves.toBeUndefined();

    expect(command.failure).toMatchObject({
      error: failure,
      code: 'resource-replace-failed',
      stage: 'resource-replace',
      itemId: 'video-1',
      resourceUrl: 'new.mp4',
    });
  });

});
