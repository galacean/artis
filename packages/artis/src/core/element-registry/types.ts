import type { VFXItem } from '../../shared';

/**
 * @internal
 * Element registry runtime dependencies (constructor injection, bypassing cyclic dependency with ItemService)
 */
export type ElementRegistryDeps = {
  /**
   * Find VFXItem by vfxItemId through an ItemService-injected callback, avoiding a retained player reference.
   * The `resolveVFXItem` method should return `undefined` by default, and should not be optional.
   *
   * @param vfxItemId The ID of the Player element instance.
   * @returns returns undefined when no corresponding VFXItem is found.
   */
  resolveVfxItemById?: (vfxItemId: string) => VFXItem | undefined;
  /**
   * When a duplicate conflict occurs, generate a candidate element ID. The default is `generateGUID`; it can be injected for easier unit testing.
   */
  generateId?: () => string;
}
