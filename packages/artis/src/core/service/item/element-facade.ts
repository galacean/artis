import type { ArtisItem } from '../../item';
import type { ItemSchema } from '../../types';
import type { ItemService } from './item-service';

/** Expose element query and editing capabilities by using a stable element ID. */
export class ElementFacade {
  private readonly itemService: ItemService;

  /**
   * Create an element facade and bind the underlying ItemService.
   *
   * @param itemService Provides query and mutation capabilities for elements.
   */
  constructor (itemService: ItemService) {
    this.itemService = itemService;
  }

  /**
   * Get an ArtisItem by its ID.
   *
   * @param id Item ID
   * @returns Return undefined if the element does not exist.
   */
  get (id: string): ArtisItem | undefined {
    return this.itemService.getArtisItem(id);
  }

  /**
   * Get the preview URL of the current image resource.
   *
   * @param id Item ID
   * @returns Preview resource address; return undefined if no image resource is loaded for an element.
   */
  getPreviewResource (id: string): string | undefined {
    return this.itemService.getPreviewResource(id);
  }

  /**
   * Get existing ArtisItem instances in a batch, ignoring unregistered IDs.
   *
   * @param ids list of element IDs to query
   * @returns List of elements retrieved.
   */
  getMany (ids: string[]): ArtisItem[] {
    const result: ArtisItem[] = [];

    for (const id of ids) {
      const item = this.itemService.getArtisItem(id);

      if (item) {
        result.push(item);
      }
    }

    return result;
  }

  /**
   * Get the persistent Schema for the specified element or all elements, without writing the vfxItemId to the runtime.
   *
   * @param ids optional list of element IDs; defaults to all elements
   * @returns Element Schema List
   */
  getSchemas (ids?: string[]): ItemSchema[] {
    return this.itemService.getItemSchemas(ids, false);
  }

  /**
   * Check if an element ID is already occupied.
   *
   * @param id ID of the pending element
   * @returns Return true if there is an existing corresponding element.
   */
  exists (id: string): boolean {
    return this.itemService.getArtisItem(id) !== undefined;
  }

  /**
   * Check for uniqueness of element IDs. If a conflict occurs, throw a DuplicateElementIdError with the candidate ID.
   *
   * @param id The ID of the element to be validated.
   */
  assertUnique (id: string): void {
    this.itemService.assertElementIdUnique(id);
  }

  /**
   * Create an element, handling conflicts by passing DuplicateElementIdError (using error.suggestedId for retry).
   * Return the ID of the newly created element.
   *
   * @param schema Create the Schema for the new element.
   * @returns Set the ID of the newly created element.
   */
  async create (schema: ItemSchema): Promise<string> {
    return this.itemService.createItem(schema);
  }

  /**
   * Batch update of element properties using a Schema.
   *
   * @param schemas List of elements to be applied.
   * @returns List of updated element IDs.
   */
  async updateMany (schemas: ItemSchema[]): Promise<string[]> {
    return this.itemService.changeItemPropertyBySchema(schemas);
  }

  /**
   * Update an element attribute by using a single Schema.
   *
   * @param schema The element to be applied.
   * @returns List of updated element IDs.
   */
  async updateById (schema: ItemSchema): Promise<string[]> {
    return this.itemService.changeItemPropertyBySchema(schema);
  }
}
