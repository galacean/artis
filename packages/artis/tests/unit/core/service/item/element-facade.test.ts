import { describe, expect, it, vi } from 'vitest';
import { ElementFacade } from '../../../../../src/core/service/item/element-facade';
import type { ItemService } from '../../../../../src/core/service/item/item-service';

describe('ElementFacade · 预览资源', () => {
  it('转发元素预览资源查询', () => {
    const itemService = {
      getPreviewResource: vi.fn(() => 'https://cdn/origin.webp'),
    };
    const facade = new ElementFacade(itemService as unknown as ItemService);

    expect(facade.getPreviewResource('sprite-1')).toBe('https://cdn/origin.webp');
    expect(itemService.getPreviewResource).toHaveBeenCalledWith('sprite-1');
  });
});
