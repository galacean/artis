import { describe, expect, it, vi } from 'vitest';
import type { AssetImportCommandInput, SpriteItemSchema } from '@galacean/artis';
import type { MediaModelDescriptor, MediaTaskRecord } from '@galacean/artis-app-protocol';
import { CanvasImageExpandController } from './canvas-image-expand-controller';
import { getLocale, i18n, loadLocale, renderMessage } from '../../shared/i18n';
import type { createPaddedImageFiles } from './canvas-image-expand-model';
import type { executeImageExpandTask, MediaTaskClient } from './canvas-media-task-adapter';

const model: MediaModelDescriptor = { id: 'configured-model', providerId: 'custom-image', surface: 'image', label: 'Configured', hint: 'Configured', capabilities: ['inpaint'] };
const box = { x: -0.5, y: -0.5, width: 2, height: 2 };

function setup () {
  const source = { id: 'source', name: 'Product', type: 'sprite', property: { image: 'artis-resource:08538fa514697d29173eb7b7e9980939c4a4400d6707f6b646b2cfa93e2d949c.png', width: 100, height: 100, position: [0, 0], scale: [1, 1] } } as unknown as SpriteItemSchema;
  const task: MediaTaskRecord = {
    id: 'media-1', projectId: 'project-1', clientRequestId: 'request-1', status: 'done', surface: 'image', providerId: 'custom-image', model: model.id,
    request: { prompt: 'Expand' }, progress: [], file: { path: 'artis-resource:d7199cfcf0b81abaeb3f75f41852855cc878ce08b457b44d9eb90c19a5bd3604.png', mimeType: 'image/png', size: 1 },
    createdAt: '2026-10-20T00:00:00.000Z', updatedAt: '2026-10-20T00:00:00.000Z', startedAt: '2026-10-20T00:00:00.000Z',
  };
  const prepared: Awaited<ReturnType<typeof createPaddedImageFiles>> = {
    sourceFile: new File([], 'source.png'), maskFile: new File([], 'mask.png'), sourceWidth: 100, sourceHeight: 100,
    targetWidth: 200, targetHeight: 200, margins: { left: 50, top: 50, right: 50, bottom: 50 },
  };
  const prepare = vi.fn<typeof createPaddedImageFiles>(async () => prepared);
  const generate = vi.fn<typeof executeImageExpandTask>(async input => {
    input.onProgress?.(task);

    return task;
  });
  const readSize = vi.fn(async () => ({ width: 200, height: 200 }));
  const cancelMediaTask = vi.fn(async () => undefined);
  const client = { cancelMediaTask } as unknown as MediaTaskClient;
  const getSource = vi.fn(() => source);
  const command = { completion: Promise.resolve(), error: undefined as Error | undefined, undo: vi.fn() };
  const importAsset = vi.fn((_input: AssetImportCommandInput) => command);
  const flush = vi.fn(async () => {});
  const onChange = vi.fn();
  const controller = new CanvasImageExpandController({
    projectId: 'project-1', getClient: () => client, getSource, getSourceId: () => 'source', canEdit: () => true,
    importAsset, exitTool: vi.fn(), flush, onChange, prepare, generate, readSize, assetURL: path => `https://assets.example/${path}`,
  });

  return { controller, prepare, generate, readSize, command, importAsset, flush, getSource, source, prepared, task, cancelMediaTask, onChange };
}

describe('CanvasImageExpandController', () => {
  it('generates once, imports a separate result and flushes the canvas', async () => {
    const { controller, generate, importAsset, flush, source } = setup();

    await controller.apply('source', 'Expand', box, model);
    expect(generate).toHaveBeenCalledOnce();
    expect(importAsset).toHaveBeenCalledWith(expect.objectContaining({ kind: 'image', schema: expect.objectContaining({ name: 'Product · 扩图' }) }));
    expect(source.property.image).toBe('artis-resource:08538fa514697d29173eb7b7e9980939c4a4400d6707f6b646b2cfa93e2d949c.png');
    expect(controller.snapshot).toMatchObject({ status: 'success', retryAvailable: false });
    expect(flush).toHaveBeenCalledOnce();
    controller.dispose();
  });

  it('ignores preparation that finishes after cancellation', async () => {
    const { controller, prepare, generate, prepared } = setup();
    const pending = Promise.withResolvers<typeof prepared>();

    prepare.mockReturnValue(pending.promise);
    const applying = controller.apply('source', 'Expand', box, model);

    controller.cancel();
    pending.resolve(prepared);
    await applying;
    expect(generate).not.toHaveBeenCalled();
    expect(controller.snapshot.status).toBe('cancelled');
    expect(controller.lockedBox).toBeUndefined();
  });

  it('cancels the task and rolls back a pending import exactly once', async () => {
    const { controller, command, importAsset, cancelMediaTask } = setup();
    const imported = Promise.withResolvers<void>();

    command.completion = imported.promise;
    const applying = controller.apply('source', 'Expand', box, model);

    await vi.waitFor(() => expect(importAsset).toHaveBeenCalledOnce());
    controller.cancel();
    imported.resolve();
    await applying;
    expect(command.undo).toHaveBeenCalledOnce();
    expect(cancelMediaTask).toHaveBeenCalledWith('media-1', 'project-1');
    expect(controller.snapshot).toMatchObject({ status: 'cancelled', retryAvailable: false });
  });

  it('retries only import after an import failure, without generating again', async () => {
    const { controller, command, importAsset, generate } = setup();

    command.error = new Error('Import failed');
    await controller.apply('source', 'Expand', box, model);
    expect(controller.snapshot).toMatchObject({ status: 'error', retryAvailable: true });
    expect(command.undo).toHaveBeenCalledOnce();
    command.error = undefined;
    await controller.retry();
    expect(importAsset).toHaveBeenCalledTimes(2);
    expect(generate).toHaveBeenCalledOnce();
    expect(controller.snapshot.status).toBe('success');
    controller.dispose();
  });

  it('rejects a result if the original image changed during generation', async () => {
    const { controller, readSize, source, getSource, importAsset } = setup();

    readSize.mockImplementation(async () => {
      getSource.mockReturnValue({ ...source, property: { ...source.property, image: 'changed.png' } });

      return { width: 200, height: 200 };
    });
    await controller.apply('source', 'Expand', box, model);
    expect(controller.snapshot.status).toBe('error');
    expect(importAsset).not.toHaveBeenCalled();
    const failure = controller.snapshot.message!;
    const previousLocale = getLocale();

    try {
      const original = renderMessage(failure);

      await loadLocale('de');
      await i18n.changeLanguage('de');
      expect(renderMessage(failure)).not.toBe(original);
      expect(renderMessage(failure)).toBe(i18n.t('canvas:canvasImageExpandController.originalPictureHasChangedAndEnlargementResult'));
    } finally {
      await i18n.changeLanguage(previousLocale);
      controller.dispose();
    }
  });

  it('does not publish late results or state changes after disposal', async () => {
    const { controller, prepare, prepared, onChange, generate } = setup();
    const pending = Promise.withResolvers<typeof prepared>();

    prepare.mockReturnValue(pending.promise);
    const applying = controller.apply('source', 'Expand', box, model);

    controller.dispose();
    onChange.mockClear();
    pending.resolve(prepared);
    await applying;
    expect(generate).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('lets a newer operation finish without importing an older preparation', async () => {
    const { controller, prepare, prepared, generate, importAsset } = setup();
    const older = Promise.withResolvers<typeof prepared>();

    prepare.mockReturnValueOnce(older.promise);
    const first = controller.apply('source', 'Old request', box, model);

    await controller.apply('source', 'New request', box, model);
    older.resolve(prepared);
    await first;
    expect(generate).toHaveBeenCalledOnce();
    expect(generate.mock.calls[0][0].prompt).toBe('New request');
    expect(importAsset).toHaveBeenCalledOnce();
    expect(controller.snapshot.status).toBe('success');
    controller.dispose();
  });

  it('rolls back a canceled import retry without resubmitting generation', async () => {
    const { controller, command, generate, importAsset } = setup();

    command.error = new Error('Import failed');
    await controller.apply('source', 'Expand', box, model);
    command.error = undefined;
    const imported = Promise.withResolvers<void>();

    command.completion = imported.promise;
    const retrying = controller.retry();

    await vi.waitFor(() => expect(importAsset).toHaveBeenCalledTimes(2));
    controller.cancel();
    imported.resolve();
    await retrying;
    expect(command.undo).toHaveBeenCalledTimes(2);
    expect(generate).toHaveBeenCalledOnce();
    expect(controller.snapshot).toMatchObject({ status: 'cancelled', retryAvailable: false });
  });
});
