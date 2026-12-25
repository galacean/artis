import { it, vi, expect, describe } from 'vitest';
import { LoadingTipController } from '../../../../src/core/gizmo/loading-tip-controller';
import type { ElementIdentityStrategy } from '../../../../src/core/element-registry/element-identity-strategy';
import { Vector2, Vector3, LoadingManager } from '../../../../src/shared';
import type { FrameManager, VFXItem } from '../../../../src/shared';
import { CommandService } from '../../../../src/core/command/command-service';
import { HistoryManager } from '../../../../src/core/history/history-manager';
import { ArtisStore } from '../../../../src/core/store/artis-store';
import { ItemService } from '../../../../src/core/service/item';
import { ItemUpdatePropertyCommand } from '../../../../src/core/command';
import { CardItem } from '../../../../src/core/item/card-item';
import type { Renderer } from '../../../../src/core/renderer';
import type { InteractionService } from '../../../../src/core/service/interaction';
import type { ViewService } from '../../../../src/core/service/view';
import type { AssetManager } from '../../../../src/core/asset';
import type { UserPreferencesManager } from '../../../../src/core/preferences';

/**
 * Verify the freshness of data in the batch attribute update of `setCardItemHeight`.
 * `updateItemTransform` must update both Player and Store; otherwise the same Command's
 * The subsequent properties will read the old value and overwrite the previous result with the old size.
 *
 * This test uses CommandService with ItemUpdatePropertyCommand and ItemService (stubbed for dependency).
 * Reproduce the end-to-end sequence of batched patches where `height` is replaced with `position`, asserting that the store's `height` value is the new value when the second item is executed.
 */
describe('ItemService.updateItemTransform - 批量 property 数据新鲜度', () => {
  /** Construct a Player element replacement that supports write transformations. */
  function makePlayerItemStub (): VFXItem {
    return {
      transform: {
        setSize: () => {},
        translate: () => {},
        rotateByQuat: () => {},
        scaleBy: () => {},
        updateLocalMatrix: () => {},
        getParentMatrix: () => null,
      },
    } as unknown as VFXItem;
  }

  /** Create a coordinate transformation substitute that preserves the Vector2/Vector3 signature while keeping the numerical value unchanged. */
  function makeInteractionServiceStub (): InteractionService {
    return {
      viewportParam: { contentRatio: 1 },
      getWorldSizeByPixelSize: (v: Vector2) => new Vector3(v.x, v.y, 0),
      getViewSizeByPixelSize: (v: Vector2) => new Vector2(v.x, v.y),
      getWorldSizeByViewSize: (v: Vector2) => new Vector3(v.x, v.y, 0),
    } as unknown as InteractionService;
  }

  /** Construct a Renderer replacement that does not produce actual rendering side effects. */
  function makeRendererStub (): Renderer {
    return {
      // getCompositions returns an empty array: the `refreshByItem` method contains a `try/catch` block that performs no action (`no-op`).
      player: { getCompositions: () => [] },
      gotoEdit: () => {},
    } as unknown as Renderer;
  }

  /**
   * Construct an ItemService that uses real transformation logic but isolates Player lookups.
   * @param store Command and service sharing store.
   */
  function makeItemService (store: ArtisStore): ItemService {
    const itemService = new ItemService({
      renderer: makeRendererStub(),
      viewService: {} as unknown as ViewService,
      store,
      assetManager: {} as unknown as AssetManager,
      userPreferences: {} as unknown as UserPreferencesManager,
      interactionService: makeInteractionServiceStub(),
      frameManager: {} as unknown as FrameManager,
      identityStrategy: {} as unknown as ElementIdentityStrategy,
      loadingTips: new LoadingTipController(new LoadingManager(), vi.fn(), id => id),
    });

    // Ensure that the Player's search results are fixed so that the test only covers Store and synchronization with transformations.
    vi.spyOn(itemService, 'findPlayerItemById').mockReturnValue(makePlayerItemStub());

    return itemService;
  }

  /**
   * Construct a card with a specified height and position.
   * @param id Card ID.
   * @param height Initial height.
   * @param position Initial center point.
   */
  function makeCardItem (id: string, height: number, position: [number, number]): CardItem {
    return new CardItem({
      id,
      name: 'card',
      property: { width: 100, height, position, rotation: [0, 0, 0], scale: [1, 1] },
      isCoreEditable: true,
    });
  }

  /**
   * Construct a command to register real properties and isolate the execution of the command service so that Player reverse-synchronizes the command.
   * @param store The command reads from the Store.
   * @param itemService Write the command to ItemService.
   */
  function makeCommandService (store: ArtisStore, itemService: ItemService): CommandService {
    const commandService = new CommandService(new HistoryManager());

    commandService.registerCommand('item.updateProperty', args =>
      new ItemUpdatePropertyCommand({
        ...args,
        store,
        itemService,
      }),
    );
    // The player replacement does not have the ability to reverse dimension calculations, so it isolates the execution to focus on the freshness of the patch's Store.
    commandService.setAfterExecute(() => {});

    return commandService;
  }

  it('即时回写：单条 height 后 store.property.height 即为新值（不依赖 afterExecute）', () => {
    const store = new ArtisStore();
    const item = makeCardItem('c1', 100, [10, 20]);

    store.items = [item];
    const itemService = makeItemService(store);

    itemService.updateItemTransform('c1', { height: 250 });

    expect(item.property.height).toBe(250);
  });

  it('批量 property 内 height→position 顺序执行，后项读到前项写回的新值', () => {
    const store = new ArtisStore();
    const item = makeCardItem('c1', 100, [10, 20]);

    store.items = [item];
    const itemService = makeItemService(store);
    const commandService = makeCommandService(store, itemService);

    // Read from the Store when the second attribute enters the transformation service, observing whether the prior write is visible.
    const origUpdate = itemService.updateItemTransform.bind(itemService);
    let heightAtSecondCall: number | undefined;

    vi.spyOn(itemService, 'updateItemTransform').mockImplementation((id, t) => {
      if (t.position !== undefined) {
        heightAtSecondCall = item.property.height;
      }

      return origUpdate(id, t);
    });

    commandService.execute('item.updateProperty', {
      itemId: 'c1',
      property: { height: 250, position: [30, 40] },
    });

    expect(heightAtSecondCall).toBe(250);
    expect(item.property.height).toBe(250);
    expect(item.property.position).toEqual([30, 40]);
  });
});
