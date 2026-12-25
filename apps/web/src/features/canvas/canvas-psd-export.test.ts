import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Psd } from 'ag-psd';
import { computePsdCanvasSize, exportPsdBlob } from './canvas-psd-export';

const writePsd = vi.hoisted(() => vi.fn((_psd: unknown, _options?: unknown) => new ArrayBuffer(4)));

vi.mock('ag-psd', () => ({ writePsd }));

afterEach(() => {
  vi.unstubAllGlobals();
  writePsd.mockClear();
});

describe('PSD export', () => {
  it('writes screenshot layers in z order with a composite preview', async () => {
    const drawImage = vi.fn();
    const context = { drawImage };

    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['image']) })));
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 20, height: 10, close: vi.fn() })));

    await exportPsdBlob([
      { z_index: 2, name: 'top', bbox: [10, 10, 60, 50], url: 'https://example.com/top.png' },
      { z_index: 1, name: 'bottom', bbox: [0, 0, 100, 80], url: 'https://example.com/bottom.png', opacity: 128 },
    ]);

    const [psd] = writePsd.mock.calls[0] as [Psd, unknown?];

    expect(psd).toMatchObject({ width: 100, height: 80, children: [{ name: 'bottom' }, { name: 'top' }] });
    expect(psd.canvas).toBeDefined();
    expect(psd.children?.[0]?.canvas).toMatchObject({ width: 100, height: 80 });
    expect(psd.children?.[0]?.opacity).toBeCloseTo(128 / 255);
    expect(drawImage).toHaveBeenCalled();
  });

  it('uses layer bounding boxes to determine canvas bounds', () => {
    expect(computePsdCanvasSize([{ bbox: [15, 20, 115, 65] }])).toEqual({ width: 115, height: 65 });
  });

  it('rejects an empty layer list', async () => {
    await expect(exportPsdBlob([])).rejects.toThrow('没有可导出的图层');
  });
});
