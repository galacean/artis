import type { ArtisItem } from '../../item';
import type { InteractionService } from '../interaction';
import type { Box2, VFXItem } from '../../../shared';

/** The minimum capability port required to access the element domain by the FrameService. @internal */
export type FrameItemPort = {
  readonly interactionService: InteractionService;
  readonly composition: { sceneRoot?: VFXItem } | undefined;
  /** Convert the runtime ID to an element ID. @param id Element or runtime ID. */
  toElementId: (id: string) => string;
  /** Convert the element ID to a runtime ID. @param id The element or runtime ID. */
  toVfxItemId: (id: string) => string;
  /** Query the data element. @param id Element ID */
  getArtisItem: (id: string) => ArtisItem | undefined;
  /** Query the Player element. @param id Element ID */
  findPlayerItemById: (id: string) => VFXItem | undefined;
  /** Calculate the pixel box of the Frame child element. @param id Element ID */
  getFrameChildPixelBox: (id: string) => Box2;
  /** Collect elements and their descendants. @param itemIds The ID of the starting element. */
  collectItemsWithChildren: (itemIds: string[]) => string[];
}
