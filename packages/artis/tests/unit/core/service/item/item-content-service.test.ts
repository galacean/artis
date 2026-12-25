import { describe, expect, test, vi } from 'vitest';

import { CardItem, FrameItem, GeneratorItem } from '../../../../../src/core/item';
import { GeneratorType } from '../../../../../src/core/types';
import { ArtisStore } from '../../../../../src/core/store';
import { ItemContentService } from '../../../../../src/core/service/item/item-content-service';

function createGenerator () {
  return new GeneratorItem({
    id: 'generator-1',
    name: 'generator',
    isCoreEditable: true,
    property: { generatorType: GeneratorType.IMAGE, width: 100, height: 80 },
  });
}

describe('ItemContentService', () => {
  test('updates generator type and card properties with mutation snapshots', () => {
    const store = new ArtisStore();
    const generator = createGenerator();
    const card = new CardItem({
      id: 'card-1',
      name: 'card',
      isCoreEditable: true,
      property: { cardType: 'old', autoHeight: false },
    });

    store.items = [generator, card];
    const snapshots = new Map();
    const snapshotItemMutations = vi.fn(() => snapshots);
    const recordItemMutationDiff = vi.fn();
    const service = new ItemContentService({
      store,
      mutationService: { snapshotItemMutations, recordItemMutationDiff } as never,
      removeItem: vi.fn(),
      createItemCore: vi.fn(() => ({ id: 'new-id' })),
      getArtisItem: vi.fn(),
      moveItemsToFrame: vi.fn(),
      findPlayerItemById: vi.fn(),
    });

    service.updateGeneratorType('generator-1', GeneratorType.VIDEO);
    service.updateGeneratorType('missing', GeneratorType.IMAGE);
    service.updateCardContent('card-1', { cardType: 'new', autoHeight: true });
    service.updateCardContent('missing', { cardType: 'ignored' });

    expect(generator.property.generatorType).toBe(GeneratorType.VIDEO);
    expect(card.property.cardType).toBe('new');
    expect(card.property.autoHeight).toBe(true);
    expect(snapshotItemMutations).toHaveBeenNthCalledWith(1, ['generator-1']);
    expect(snapshotItemMutations).toHaveBeenNthCalledWith(2, ['card-1']);
    expect(recordItemMutationDiff).toHaveBeenCalledTimes(2);
  });

  test('replaces generator with media and restores frame or group parenting', () => {
    const generator = createGenerator();

    generator.name = '工具生成器产品海报';
    generator.parentId = 'frame-1';
    const frame = new FrameItem({ id: 'frame-1', name: 'frame', isCoreEditable: true });
    const replacement = { id: 'sprite-1', parentId: undefined };
    const removeItem = vi.fn();
    const moveItemsToFrame = vi.fn();
    const createItemCore = vi.fn(() => ({ id: replacement.id }));
    const mutationService = {
      snapshotItemMutations: vi.fn(() => new Map()),
      recordItemMutationDiff: vi.fn(),
    };
    const service = new ItemContentService({
      store: { items: [generator] } as never,
      mutationService: mutationService as never,
      removeItem,
      createItemCore,
      getArtisItem: vi.fn(id => id === 'frame-1' ? frame as never : replacement as never),
      moveItemsToFrame,
      findPlayerItemById: vi.fn(),
    });

    expect(service.setGeneratorResourceCore('generator-1', 'image.png')).toMatchObject({ id: 'sprite-1' });
    expect(removeItem).toHaveBeenCalledWith('generator-1');
    expect(createItemCore).toHaveBeenCalledWith(expect.objectContaining({ name: '工具生成器产品海报' }));
    expect(moveItemsToFrame).toHaveBeenCalledWith(['sprite-1'], 'frame-1');
    expect(mutationService.recordItemMutationDiff).toHaveBeenCalled();
    expect(service.setGeneratorResourceCore('missing', 'image.png')).toBeUndefined();
  });
});
