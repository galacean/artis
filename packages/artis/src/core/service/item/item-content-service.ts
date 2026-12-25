import { GeneratorItem, isFrameItem, isGroupItem } from '../../item';
import type { CardItem } from '../../item';
import { GeneratorType } from '../../types';
import type { GeneratorMediaOverrides, GeneratorResourceConversion, ItemContentServiceHost } from './types';
/**
 * @internal
 * Update the content of the generator and the properties of the card business logic, coordinate the necessary elements for a rebuild.
 */
export class ItemContentService {

  /** Inject the required models and runtime capabilities.
   * @param host Host port
   */
  constructor (private readonly host: ItemContentServiceHost) {}
  /**
   * Modify the type of the generator element.
   * @param id Item ID
   * @param generatorType "Generator type"
   */
  updateGeneratorType (id: string, generatorType: GeneratorType): void {
    const artisItem = this.host.store.items.find(item => item.id === id) as GeneratorItem | undefined;

    if (!artisItem) {
      return;
    }
    const snapshots = this.host.mutationService.snapshotItemMutations([id]);

    artisItem.property.generatorType = generatorType;
    this.host.mutationService.recordItemMutationDiff(snapshots);
  }

  /**
   * Replace the generator with the corresponding image or video element.
   * @param id Generator Element ID
   * @param resourceUrl Get the resource address.
   * @param mediaOverrides The cover attribute of the transformed media element.
   * @returns The ID of the converted element is associated with the resource loading task; undefined is returned for non-generator elements.
   */
  setGeneratorResourceCore (id: string, resourceUrl: string, mediaOverrides?: GeneratorMediaOverrides): GeneratorResourceConversion | undefined {
    const artisItem = this.host.store.items.find(item => item.id === id);

    if (!(artisItem instanceof GeneratorItem)) {
      return undefined;
    }
    const snapshots = this.host.mutationService.snapshotItemMutations();

    const isVideo = artisItem.generatorType === GeneratorType.VIDEO;
    const schema = isVideo
      ? artisItem.toVideoSchema(resourceUrl, true)
      : artisItem.toSpriteSchema(resourceUrl, true);

    if (mediaOverrides?.name !== undefined) {
      schema.name = mediaOverrides.name;
    }
    if (mediaOverrides?.extension) {
      schema.extension = { ...schema.extension, ...mediaOverrides.extension };
    }

    // createItemCore does not consume schema.parentId, so type replacement is done by reusing the original ID at the root node, then restoring the parent-child relationship.
    // Retain resource tasks: command completion must await actual readiness of the converted item's resources so failures cannot become false successes.
    this.host.removeItem(id);
    const conversion = this.host.createItemCore(schema);
    const newId = conversion.id;
    // Frame needs to coordinate world transformations, while Group restores data to children and Player parent.
    const parentId = schema.parentId;

    if (parentId != null && parentId !== '') {
      const parent = this.host.getArtisItem(parentId);

      if (parent && isFrameItem(parent)) {
        this.host.moveItemsToFrame([newId], parentId);
      } else if (parent && isGroupItem(parent)) {
        if (!parent.property.children.includes(newId)) {
          parent.property.children.push(newId);
        }
        const childArtisItem = this.host.getArtisItem(newId);

        if (childArtisItem) {
          childArtisItem.parentId = parentId;
        }
        const parentPlayerItem = this.host.findPlayerItemById(parentId);
        const childPlayerItem = this.host.findPlayerItemById(newId);

        if (parentPlayerItem && childPlayerItem) {
          childPlayerItem.parentId = parentPlayerItem.getInstanceId();
          childPlayerItem.setParent(parentPlayerItem);
        }
      }
    }

    this.host.mutationService.recordItemMutationDiff(snapshots);

    return conversion;
  }

  /**
   * Modify the properties of the card element.
   * @param id Item ID
   * @param content Incremental card properties
   */
  updateCardContent (id: string, content: Partial<{
    cardType: string;
    autoHeight: boolean;
  }>): void {
    const artisItem = this.host.store.items.find(item => item.id === id) as CardItem | undefined;

    if (!artisItem) {
      return;
    }
    const snapshots = this.host.mutationService.snapshotItemMutations([id]);

    if (content.cardType !== undefined) {
      artisItem.property.cardType = content.cardType;
    }
    if (content.autoHeight !== undefined) {
      artisItem.property.autoHeight = content.autoHeight;
    }
    this.host.mutationService.recordItemMutationDiff(snapshots);
  }
}
