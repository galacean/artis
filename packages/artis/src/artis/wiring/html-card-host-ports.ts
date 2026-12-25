import type { CardHistoryBatchPort, CardLayoutMutationPort } from '../../features/html-card/types';
import { isCardItem } from '../../core';
import type { ItemService, CommandService } from '../../core';
import {
  resolveTopAnchoredCardPosition,
} from '../../features';

/** Host write capabilities required by HTML Card. @internal */
export type HTMLCardHostPorts = {
  layoutMutation: CardLayoutMutationPort;
  historyBatch: CardHistoryBatchPort;
}

/**
 * @internal
 * Adapt the domain operations of the HTML Card to the core services of Artis.
 * @param itemService Element Query and Service for Transient Transformations
 * @param commandService Command history and batch service
 */
export function createHTMLCardHostPorts (
  itemService: ItemService,
  commandService: CommandService,
): HTMLCardHostPorts {
  return {
    layoutMutation: {
      /**
       * Write the card height according to the specified anchor into the transient state or command history.
       * @param id Card ID
       * @param height Target altitude
       * @param anchor Fixed anchor for height changes
       * @param mode "Write mode"
       */
      setHeight: (id, height, anchor, mode) => {
        const item = itemService.getArtisItem(id);

        if (!isCardItem(item)) {
          return;
        }

        const position = anchor === 'top'
          ? resolveTopAnchoredCardPosition({
            nextHeight: height,
            position: item.property.position,
            previousHeight: item.property.height,
            scaleY: item.property.scale?.[1] ?? 1,
          })
          : item.property.position;
        const property = anchor === 'top' ? { height, position } : { height };

        if (mode === 'transient') {
          itemService.updateItemTransform(id, property);

          return;
        }
        commandService.execute('item.updateProperty', { itemId: id, property });
      },
    },
    historyBatch: {
      /** Begin aggregating the history of card size changes. */
      begin: () => {
        commandService.beginBatch();
      },
      /**
       * End the record of card size changes and submit the command marker.
       * @param commandId Aggregated Command ID
       */
      end: commandId => commandService.endBatch(commandId),
    },
  };
}
