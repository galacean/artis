import type { VFXItem } from '../../shared';
import type { ElementRegistry } from './element-registry';

/**
 *
 * Define the mapping behavior between element business ID and Player instance ID.
 */
export type ElementIdentityStrategy = {
  /**
   * Set the `artisItem.id` of the newly created element.
   * @param schemaId The ItemSchema.id (or generateGUID fallback)
   * @param vfxItem  A Player dimension VFXItem (with instanceId as vfxItemId) has been created.
   * @returns Write the value of `artisItem.id` into the database.
   */
  resolveItemId (schemaId: string, vfxItem: VFXItem): string;
  /**
   * Register a bi-directional mapping between `elementId` and `vfxItemId`.
   * @param elementId Business Element ID
   * @param vfxItemId The ID of the Player element instance.
   */
  registerMapping (elementId: string, vfxItemId: string): void;
  /**
   * Unregister the element mapping.
   * @param elementId Business Element ID
   */
  unregister (elementId: string): void;
  /**
   * Convert the business element ID to a Player element instance ID.
   * @param elementId Business Element ID
   * @returns Player item instance ID; undefined if not registered
   */
  vfxItemIdOf (elementId: string): string | undefined;
  /**
   * Convert the Player element instance ID to the business element ID.
   * @param vfxItemId The ID of the Player element instance.
   * @returns Business element ID; undefined when not registered.
   */
  elementIdOf (vfxItemId: string): string | undefined;
  /**
   * Verify the uniqueness of business element IDs.
   * @param elementId The ID of the business element to be verified.
   */
  assertUnique (elementId: string): void;
  /** Clear all mappings (for scene reconstruction/destruction). */
  clear (): void;
}

/**
 * @internal
 * Convert stable element IDs to Player instance IDs using ElementRegistry.
 */
export class RegistryIdentityStrategy implements ElementIdentityStrategy {
  /** internal registry (Artis unique mapping source) */
  readonly registry: ElementRegistry;

  /**
   * Create an identity policy based on the registry.
   * @param registry Maintain a registry that maps business IDs to Player instance IDs.
   */
  constructor (registry: ElementRegistry) {
    this.registry = registry;
  }

  /**
   * Use the Schema ID as the Business ID for ArtisItem.
   * @param schemaId The Business Element ID in the schema.
   * @param _vfxItem The created Player element; this strategy does not use this parameter.
   * @returns Original Schema ID
   */
  resolveItemId (schemaId: string, _vfxItem: VFXItem): string {
    return schemaId;
  }

  /**
   * Write the business ID to the registry along with the Player instance ID.
   * @param elementId Business Element ID
   * @param vfxItemId The ID of the Player element instance.
   */
  registerMapping (elementId: string, vfxItemId: string): void {
    this.registry.register(elementId, vfxItemId);
  }

  /**
   * Remove business element mapping from the registry.
   * @param elementId Business Element ID
   */
  unregister (elementId: string): void {
    this.registry.unregister(elementId);
  }

  /**
   * Retrieve the Player instance ID corresponding to the business element.
   * @param elementId Business Element ID
   * @returns Player instance ID; undefined if not registered
   */
  vfxItemIdOf (elementId: string): string | undefined {
    return this.registry.vfxItemIdOf(elementId);
  }

  /**
   * Query the business element ID corresponding to the Player instance.
   * @param vfxItemId The ID of the Player element instance.
   * @returns Business element ID; undefined when not registered.
   */
  elementIdOf (vfxItemId: string): string | undefined {
    return this.registry.elementIdOf(vfxItemId);
  }

  /**
   * Register the uniqueness of the ID of the business element being registered.
   * @param elementId The ID of the business element to be verified.
   */
  assertUnique (elementId: string): void {
    this.registry.assertUnique(elementId);
  }

  /** Clear all identity mappings from the registry. */
  clear (): void {
    this.registry.clear();
  }
}

/**
 * @internal
 * Provide direct mapping when the element ID matches the Player instance ID.
 */
export class IdentityStrategy implements ElementIdentityStrategy {
  /**
   * Use the instance ID provided by the Player as the business element ID.
   * @param _schemaId The Schema ID is not used in the identity policy.
   * @param vfxItem A newly created Player element has been created.
   * @returns The ID of the Player element instance.
   */
  resolveItemId (_schemaId: string, vfxItem: VFXItem): string {
    return vfxItem.getInstanceId();
  }

  /**
   * Accept registration calls for mapping; identity policy does not require saving of mappings.
   * @param _elementId Business Element ID
   * @param _vfxItemId The ID of the Player element instance.
   */
  registerMapping (_elementId: string, _vfxItemId: string): void {
    // The business ID of the identity policy should be the same as the instance ID, so no mapping is needed.
  }

  /**
   * Accept the logout call; the identity policy has no cleanup mappings.
   * @param _elementId Business Element ID
   */
  unregister (_elementId: string): void {
    // The identity policy does not hold any mapping state.
  }

  /**
   * Return the business element ID as the Player instance ID without any modification.
   * @param elementId Business Element ID
   * @returns same ID
   */
  vfxItemIdOf (elementId: string): string | undefined {
    return elementId;
  }

  /**
   * Return the Player instance ID as the business element ID without any modification.
   * @param vfxItemId The ID of the Player element instance.
   * @returns same ID
   */
  elementIdOf (vfxItemId: string): string | undefined {
    return vfxItemId;
  }

  /**
   * Accept uniqueness validation call; ID is assigned by Player, no additional duplicate check is needed.
   * @param _elementId The ID of the business element to be verified.
   */
  assertUnique (_elementId: string): void {
    // ID is assigned to the Player, and no additional verification is required on the Artis side.
  }

  /** Clean the identity policy; the policy does not hold mapping state. */
  clear (): void {
    // The identity policy does not hold the clean-up state.
  }
}
