import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArtisItemType } from '@galacean/artis';
import type { Artis, ItemSchema } from '@galacean/artis';
import { CanvasExportService, executeExportJobs, ExportCancelledError, triggerDownload } from './canvas-export-service';
import { createRasterExportTasks, resolveExportSize } from './canvas-export-model';
import type { CanvasExportTask } from './canvas-export-model';

const encoder = vi.hoisted(() => ({ create: vi.fn(), setOptions: vi.fn(), dispose: vi.fn() }));

vi.mock('@galacean/export-media', () => ({
  Exporter: class {
    constructor (options: unknown) { encoder.create(options); }
    setOptions = encoder.setOptions;
    dispose = encoder.dispose;
    on (event: string, callback: (...args: unknown[]) => void) {
      if (event === 'complete') { queueMicrotask(() => callback(true, [], [new Uint8Array([1])])); }
    }
    off = vi.fn();
    onExport = vi.fn();
  },
}));

describe('video encoder lifecycle', () => {
  afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

  function setup () {
    vi.stubGlobal('window', { setInterval, clearInterval });
    const artis = {
      operations: { getItemSchema: () => ({ id: 'video', type: ArtisItemType.VIDEO, property: {} }) },
      screenshot: { createSceneByItemIds: async () => ({}) },
    };

    return new CanvasExportService(artis as unknown as Artis);
  }

  it('creates the encoder only for transcoding, then reuses it when switching formats', async () => {
    const service = setup();

    expect(encoder.create).not.toHaveBeenCalled();
    await service.exportVideo('video', { format: 'gif', width: 320, height: 200 });
    expect(encoder.create).toHaveBeenCalledWith({ mediaType: 'GIF', isOutputBuffer: true });
    await service.exportVideo('video', { format: 'mp4', width: 320, height: 200 });
    expect(encoder.create).toHaveBeenCalledOnce();
    expect(encoder.setOptions).toHaveBeenCalledWith({ mediaType: 'MP4', isOutputBuffer: true });
    service.dispose();
    expect(encoder.dispose).toHaveBeenCalledOnce();
  });

  it('does not start the encoder when the canvas is disposed while preparing the scene', async () => {
    const service = setup();
    const result = service.exportVideo('video', { format: 'mp4', width: 320, height: 200 });

    service.dispose();
    await expect(result).rejects.toThrow();
    expect(encoder.create).not.toHaveBeenCalled();
  });
});

describe('shared export size settings', () => {
  it.each([0, -1, NaN, Infinity])('rejects an invalid custom dimension: %s', value => {
    expect(() => resolveExportSize({ width: 640, height: 480 }, { mode: 'custom', width: value })).toThrow('导出尺寸必须为有效的正数');
  });

  it('uses the measured aspect ratio when one dimension is provided', () => {
    expect(resolveExportSize({ width: 800, height: 400 }, { mode: 'custom', height: 100 })).toEqual({ width: 200, height: 100 });
  });

  it.each([1, 2])('keeps PSD capability for %i selected groups', count => {
    const schemas: ItemSchema[] = Array.from({ length: count }, (_, index) => ({ id: `group-${index}`, type: ArtisItemType.GROUP, property: { children: [] } }));

    expect(createRasterExportTasks(schemas, { format: 'psd', mode: 'part', quality: 0.92, size: { mode: 'original' } }, () => ({})))
      .toEqual(schemas.map(schema => ({ kind: 'psd', schema })));
  });
});

describe('export execution', () => {
  it('accumulates progress across sequential jobs', async () => {
    const progress = vi.fn();
    const result = await executeExportJobs([
      async context => {
        context.onProgress(0.5);

        return [{ fileName: 'first', blob: new Blob() }];
      },
      async context => {
        context.onProgress(0.5);

        return [{ fileName: 'second', blob: new Blob() }];
      },
    ], { onProgress: progress });

    expect(result.map(file => file.fileName)).toEqual(['first', 'second']);
    expect(progress.mock.calls.flat()).toEqual([0.25, 0.5, 0.75, 1]);
  });

  it('stops after cancellation without executing subsequent jobs', async () => {
    let cancelled = false;
    const next = vi.fn(async () => []);

    await expect(executeExportJobs([
      async () => {
        cancelled = true;

        return [];
      }, next,
    ], { shouldCancel: () => cancelled })).rejects.toBeInstanceOf(ExportCancelledError);
    expect(next).not.toHaveBeenCalled();
  });
});

describe('export task dispatch', () => {
  const result = { fileName: 'result', mime: 'application/octet-stream', blob: new Blob() };

  it.each([
    ['image', ArtisItemType.SHAPE, 'exportImage'],
    ['image', ArtisItemType.PEN, 'exportImage'],
    ['image', ArtisItemType.SPRITE, 'exportImage'],
    ['image', ArtisItemType.FRAME, 'exportImage'],
    ['image', ArtisItemType.GROUP, 'exportGroupAsImage'],
    ['video', ArtisItemType.VIDEO, 'exportVideo'],
    ['poster', ArtisItemType.VIDEO, 'exportVideoPoster'],
    ['effect', ArtisItemType.EFFECTS, 'exportEffect'],
    ['psd', ArtisItemType.GROUP, 'exportPsd'],
  ] as const)('dispatches %s / %s to %s', async (kind, type, method) => {
    const service = new CanvasExportService({} as Artis);
    const handler = vi.spyOn(service, method).mockResolvedValue(result);
    const schema = { id: 'item', type, property: {} } as ItemSchema;
    const task = { kind, schema, options: { format: kind === 'video' ? 'mp4' : 'png', width: 640, height: 480 } } as CanvasExportTask;

    expect(await service.dispatch(task)).toBe(result);
    expect(handler).toHaveBeenCalledOnce();
  });

  it('rejects incompatible task types before accessing runtime state', async () => {
    const service = new CanvasExportService({} as Artis);
    const schema: ItemSchema = { id: 'image', type: ArtisItemType.SPRITE, property: { image: 'image.png', position: [0, 0] } };

    await expect(service.dispatch({ kind: 'psd', schema })).rejects.toThrow('元素不支持此导出方式');
  });
});

describe('triggerDownload', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps the Blob URL alive until the browser has queued the download', () => {
    vi.useFakeTimers();
    const click = vi.fn();
    const createObjectURL = vi.fn(() => 'blob:psd');
    const revokeObjectURL = vi.fn();

    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    vi.stubGlobal('document', {
      createElement: () => ({ href: '', download: '', click }),
      body: { appendChild: vi.fn(), removeChild: vi.fn() },
    });

    triggerDownload('design.psd', new Blob(['psd']));

    expect(click).toHaveBeenCalledOnce();
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:psd');
  });
});

describe('merged image dimensions', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function setup () {
    const items: ItemSchema[] = ['first-image', 'second-image'].map(id => ({
      id,
      type: ArtisItemType.SPRITE,
      property: { image: 'image.png', width: 400, height: 400, position: [0, 0] },
    }));
    const artis = {
      operations: {
        getItemSchema: vi.fn((id: string) => items.find(item => item.id === id)),
        getUnionPixelBox: vi.fn(() => ({ isEmpty: () => false, min: { x: 0, y: 0 }, max: { x: 800, y: 400 } })),
      },
      screenshot: { generateByItemIds: vi.fn(async () => 'data:image/png;base64,image') },
    };
    const toBlob = vi.fn((callback: BlobCallback) => callback(new Blob(['merged'])));
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }), toBlob };

    vi.stubGlobal('document', { createElement: vi.fn(() => canvas) });
    vi.stubGlobal('Image', class {
      naturalWidth = 800;
      naturalHeight = 400;
      onload?: () => void;
      set src (_value: string) {
        this.onload?.();
      }
    });

    return { service: new CanvasExportService(artis as unknown as Artis), artis, items, canvas, toBlob };
  }

  it('measures the union of selected image elements', () => {
    const { service, artis, items } = setup();

    expect(service.getNaturalSize(items)).toEqual({ width: 800, height: 400 });
    expect(artis.operations.getUnionPixelBox).toHaveBeenCalledWith(['first-image', 'second-image']);
  });

  it('does not throw if group children cannot be measured', () => {
    const { service } = setup();

    expect(service.getNaturalSize({
      id: 'unavailable-group',
      type: ArtisItemType.GROUP,
      property: { children: [], position: [0, 0] },
    })).toEqual({ width: undefined, height: undefined });
  });

  it('applies custom size and quality to the merged bitmap', async () => {
    const { service, canvas, toBlob } = setup();
    const result = await service.exportMergedImage(['first-image', 'second-image'], {
      format: 'webp', quality: 0.65, customSize: { width: 400 },
    });

    expect(canvas.width).toBe(400);
    expect(canvas.height).toBe(200);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/webp', 0.65);
    expect(result.fileName).toBe('merged.webp');
  });
});
