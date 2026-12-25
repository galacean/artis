import { vi, test, expect, describe } from 'vitest';
import { CardItem } from '../../../src/core';
import type { ItemService, CommandService } from '../../../src/core';
import { createHTMLCardHostPorts } from '../../../src/artis/wiring';

function createCard () {
  return new CardItem({
    id: 'card-1',
    name: 'HTML card',
    isCoreEditable: true,
    property: {
      cardType: 'preview',
      width: 200,
      height: 100,
      position: [10, 20],
      scale: [1, 2],
    },
  });
}

describe('createHTMLCardHostPorts', () => {
  test('routes historical and transient height mutations through their respective services', () => {
    const card = createCard();
    const updateItemTransform = vi.fn();
    const execute = vi.fn();
    const ports = createHTMLCardHostPorts(
      {
        getArtisItem: vi.fn(() => card),
        updateItemTransform,
      } as unknown as ItemService,
      { execute } as unknown as CommandService,
    );

    ports.layoutMutation.setHeight('card-1', 150, 'top', 'transient');
    expect(updateItemTransform).toHaveBeenCalledWith('card-1', {
      height: 150,
      position: [10, 70],
    });
    expect(execute).not.toHaveBeenCalled();

    ports.layoutMutation.setHeight('card-1', 160, 'center', 'historical');
    expect(execute).toHaveBeenCalledWith('item.updateProperty', {
      itemId: 'card-1',
      property: { height: 160 },
    });
  });

  test('forwards history batch lifecycle', () => {
    const beginBatch = vi.fn();
    const endBatch = vi.fn();
    const ports = createHTMLCardHostPorts(
      { getArtisItem: vi.fn() } as unknown as ItemService,
      { beginBatch, endBatch } as unknown as CommandService,
    );

    ports.historyBatch.begin();
    ports.historyBatch.end('card.resizeAutoHeight');

    expect(beginBatch).toHaveBeenCalledOnce();
    expect(endBatch).toHaveBeenCalledWith('card.resizeAutoHeight');
  });
});
