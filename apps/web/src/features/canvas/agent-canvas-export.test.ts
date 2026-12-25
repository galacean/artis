import { describe, expect, it, vi } from 'vitest';
import { ArtisItemType } from '@galacean/artis';
import type { ItemSchema } from '@galacean/artis';
import type { CanvasExportRequest } from '@galacean/artis-app-protocol';
import { executeAgentCanvasExport } from './agent-canvas-export';
import type { CanvasExportError } from './agent-canvas-export';
import { CanvasExportService } from './canvas-export-service';
import type { ExportResult } from './canvas-export-service';
import type { CanvasExportTask } from './canvas-export-model';

const request = (format: CanvasExportRequest['format'], itemIds: string[]): CanvasExportRequest => ({
  requestId: 'export-1', canvasRevision: 2, snapshotId: 'snapshot-2', format, itemIds,
});

function service (types: Record<string, ItemSchema['type']>) {
  const result = { fileName: 'result.png', mime: 'image/png', blob: new Blob(['result']) };
  const getSchema = vi.fn((id: string) => types[id] ? { id, name: `${id} readable`, type: types[id], property: {} } as ItemSchema : undefined);
  const methods = {
    dispatch: vi.fn(async (task: CanvasExportTask): Promise<ExportResult> => CanvasExportService.prototype.dispatch.call(methods as unknown as CanvasExportService, task)),
    getSchema, getNaturalSize: vi.fn(() => ({ width: 640, height: 360 })),
    exportImage: vi.fn(async () => result), exportGroupAsImage: vi.fn(async () => result),
    exportMergedImage: vi.fn(async () => result), exportVideo: vi.fn(async () => result),
    exportEffect: vi.fn(async () => result), exportPsd: vi.fn(async () => result), exportBatch: vi.fn(async () => result),
  };

  return methods as unknown as CanvasExportService & typeof methods;
}

describe('Agent Canvas export dispatch', () => {
  it('exports shapes and paths individually and merges mixed selections', async () => {
    const api = service({ shape: ArtisItemType.SHAPE, pen: ArtisItemType.PEN, image: ArtisItemType.SPRITE });

    await executeAgentCanvasExport(api, request('png', ['shape']));
    await executeAgentCanvasExport(api, request('jpeg', ['pen']));
    await executeAgentCanvasExport(api, request('webp', ['shape', 'pen', 'image']));

    expect(api.exportImage.mock.calls).toEqual([['shape', { format: 'png' }], ['pen', { format: 'jpeg' }]]);
    expect(api.exportMergedImage).toHaveBeenCalledExactlyOnceWith(['shape', 'pen', 'image'], { format: 'webp' });
  });

  it('includes shapes and paths in ZIP export tasks', async () => {
    const api = service({ shape: ArtisItemType.SHAPE, pen: ArtisItemType.PEN });

    await executeAgentCanvasExport(api, request('zip', ['shape', 'pen']));

    expect(api.exportBatch).toHaveBeenCalledWith([
      { kind: 'image', schema: api.getSchema('shape'), options: { format: 'png' } },
      { kind: 'image', schema: api.getSchema('pen'), options: { format: 'png' } },
    ], { shouldCancel: expect.any(Function) });
  });

  it('uses the existing export service for images, video, GE, PSD and ZIP', async () => {
    const api = service({ image: ArtisItemType.SPRITE, video: ArtisItemType.VIDEO, effect: ArtisItemType.EFFECTS, group: ArtisItemType.GROUP });

    await executeAgentCanvasExport(api, request('png', ['image']));

    const merged = await executeAgentCanvasExport(api, request('webp', ['image', 'group']));

    await executeAgentCanvasExport(api, request('mp4', ['video']));
    await executeAgentCanvasExport(api, request('ge', ['effect']));
    await executeAgentCanvasExport(api, request('psd', ['group']));

    const batch = await executeAgentCanvasExport(api, request('zip', ['image', 'video', 'effect', 'group']));

    expect(merged.fileName).toBe('image readable_group readable.png');
    expect(batch.fileName).toBe('image readable_video readable_effect readable_group readable.png');
    expect(api.exportImage).toHaveBeenCalledWith('image', { format: 'png' });
    expect(api.exportMergedImage).toHaveBeenCalledWith(['image', 'group'], { format: 'webp' });
    expect(api.exportVideo).toHaveBeenCalledWith('video', { format: 'mp4', width: 640, height: 360, shouldCancel: expect.any(Function) });
    expect(api.exportEffect).toHaveBeenCalledWith('effect');
    expect(api.exportPsd).toHaveBeenCalledWith('group', undefined);
    expect(api.exportBatch).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ kind: 'video', schema: expect.objectContaining({ id: 'video' }), options: { format: 'mp4', width: 640, height: 360, shouldCancel: expect.any(Function) } }),
    ]), { shouldCancel: expect.any(Function) });
  });

  it('rejects missing elements and format/type mismatches before exporting', async () => {
    const api = service({ image: ArtisItemType.SPRITE });

    await expect(executeAgentCanvasExport(api, request('png', ['missing']))).rejects.toMatchObject({ code: 'EXPORT_TARGET_NOT_FOUND' } satisfies Partial<CanvasExportError>);
    await expect(executeAgentCanvasExport(api, request('psd', ['image']))).rejects.toMatchObject({ code: 'EXPORT_FORMAT_UNSUPPORTED' } satisfies Partial<CanvasExportError>);
    expect(api.exportImage).not.toHaveBeenCalled();
    await expect(executeAgentCanvasExport(api, request('png', ['image']), () => true)).rejects.toMatchObject({ code: 'EXPORT_CANCELLED' });
  });
});
