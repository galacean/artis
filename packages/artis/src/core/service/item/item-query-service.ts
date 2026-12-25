import type { ArtisItem } from '../../item';
import type { BaseStore } from '../../store';
import type { ItemSchema } from '../../types';
/**
 * @internal
 * The Item read-only query responsibility is delegated to a separate API, isolating the API for editing and resource side-effects.
 */
export class ItemQueryService {
  /** Query the current Store, ensuring that elements in the array are not cached to avoid changes due to loading or revocation.
   * @param source Data source
   */
  constructor (private readonly source: Pick<BaseStore, 'items'>) {}

  /** @param id The ID of the element. */
  getArtisItem (id: string): ArtisItem | undefined {
    return this.source.items.find(item => item.id === id);
  }

  /** Query for a single element with persistence. @param id The ID of the element. @param withParent Whether to retain the parent. */
  getItemSchema (id: string, withParent = false): ItemSchema | undefined {
    return this.getArtisItem(id)?.toSchema(withParent);
  }

  /** Batch query of persisted elements by ID. @param ids Element IDs @param withParent Whether to retain parent elements */
  getItemSchemas (ids?: string[], withParent = true): ItemSchema[] {
    const targetIds = ids ?? this.source.items.map(item => item.id);

    return targetIds.flatMap(id => {
      const schema = this.getItemSchema(id, withParent);

      return schema ? [schema] : [];
    });
  }
}
