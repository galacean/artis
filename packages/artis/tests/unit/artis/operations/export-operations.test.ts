import { describe, expect, it, vi } from 'vitest';
import type { BaseArtis } from '../../../../src/artis/base-artis';
import { ExportOperations } from '../../../../src/artis/operations/export-operations';
import { FrameItem, SpriteItem } from '../../../../src/core/item';

function createExports () {
  const frame = new FrameItem({ id: 'frame', name: 'frame', property: { children: ['first', 'second'] } });
  const sprite = new SpriteItem({ id: 'sprite', name: 'sprite' });
  const generateByItemIds = vi.fn(async () => 'data:image/png;base64,png');
  const host = {
    item: { getArtisItem: (id: string) => id === 'frame' ? frame : id === 'sprite' ? sprite : undefined },
    screenshot: { generateByItemIds },
  } as unknown as Pick<BaseArtis, 'item' | 'screenshot'>;

  return { operations: new ExportOperations(host), frame, generateByItemIds };
}

describe('ExportOperations resource ownership', () => {
  it('将画板 ID 交给截图服务，由场景组装层负责展开并裁切', async () => {
    const { operations, generateByItemIds } = createExports();

    await expect(operations.createScreenShotByFrame('frame')).resolves.toBe('data:image/png;base64,png');
    expect(generateByItemIds).toHaveBeenCalledWith('frame', {});
  });

  it('无效目标与空画板不发起截图', async () => {
    const { operations, frame, generateByItemIds } = createExports();
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      await expect(operations.createScreenShotByFrame('sprite')).resolves.toBeUndefined();
      frame.property.children = [];
      await expect(operations.createScreenShotByFrame('frame')).resolves.toBeUndefined();
      expect(generateByItemIds).not.toHaveBeenCalled();
    } finally {
      warning.mockRestore();
    }
  });

  it('截图失败向调用者传播，后续请求仍可执行', async () => {
    const { operations, generateByItemIds } = createExports();

    generateByItemIds.mockRejectedValueOnce(new Error('render failed'));
    await expect(operations.generateScreenShot('sprite')).rejects.toThrow('render failed');
    await expect(operations.generateScreenShot('sprite')).resolves.toBe('data:image/png;base64,png');
  });
});
