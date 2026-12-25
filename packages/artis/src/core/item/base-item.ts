import { spec } from '../../shared';
import { deepClone } from '../../utils/common-utils';
import type { BaseItemProperty } from '../types';
import { ITEM_SCHEMA_VERSION } from '../types/item-schema';
import type { BaseItemSchema } from '../types/item-schema';
import type { ArtisItemOptions } from './types';

/** Provide a common implementation for attributes and extension fields for various ArtisItem types. */
export abstract class BaseItem {
  /** Persistent element ID. */
  id: string;

  /** Player instance ID, not persisted. */
  vfxItemId: string;

  /**
   * Element name
   */
  name: string;

  /**
   * Parent node ID
   */
  parentId?: string;

  /**
   * Element lifecycle
   */
  duration: number;

  /**
   * Delay element lifecycle
   */
  delay: number;

  /**
   * Element end behavior
   */
  endBehavior: spec.EndBehavior;
  /**
   * is visible
   */
  visible: boolean;

  /**
   * Is the object locked?
   */
  isLocked: boolean;

  /**
   * Is the core data supported for editing?
   */
  isCoreEditable: boolean;

  /**
   * Extend attribute storage (at the same level as property)
   */
  extension = new Map<string, unknown>();

  /** Runtime resource loading error. */
  loadError?: Error | string | null;

  /** The element is in an error state during creation; this field is only present during runtime and does not participate in persistence. */
  errorState = false;

  /** Are we waiting for a placeholder resource without participating in persistence. */
  pendingResource?: boolean;

  /**
   * The element type (implemented by subclasses)
   * supports `spec.ItemType` or an extended `ArtisItemType`
   */
  abstract readonly type: string

  /**
   * Element properties (implemented by subclasses)
   */
  abstract readonly property: BaseItemProperty

  /**
   * Initialize element identifiers, lifecycles, visibility, and open-extension properties.
   * @param options Common element options; fallback to persistent element ID when runtime ID is not provided.
   */
  constructor (options: ArtisItemOptions) {
    this.id = options.id;
    // The business ID of the import path should be the same as the Player instance ID.
    this.vfxItemId = options.vfxItemId ?? options.id;
    this.name = options.name;
    this.parentId = options.parentId;
    this.duration = options.duration ?? 999;
    this.delay = options.delay ?? 0;
    this.endBehavior = options.endBehavior ?? spec.EndBehavior.freeze;
    this.visible = options.visible ?? true;
    this.isLocked = options.isLocked ?? false;
    this.isCoreEditable = options.isCoreEditable ?? true;

    if (options.extension) {
      Object.entries(options.extension).forEach(([key, value]) => {
        this.extension.set(key, deepClone(value));
      });
    }
  }

  /** The pixel width is calculated by multiplying the attribute width by the x-axis zoom factor. */
  get pixelWidth (): number {
    return this.property.width * (this.property.scale?.[0] ?? 1);
  }

  /** The pixel height is calculated by multiplying the attribute height by the y-axis zoom factor. */
  get pixelHeight (): number {
    return this.property.height * (this.property.scale?.[1] ?? 1);
  }

  /**
   * Set the extended property.
   * @param key The attribute name.
   * @param value Set the attribute value.
   */
  setExtension (key: string, value: unknown): void {
    this.extension.set(key, deepClone(value));
  }

  /**
   * Get extended properties.
   * @param key The attribute name.
   * @returns Set the attribute value.
   */
  getExtension (key: string): unknown {
    return deepClone(this.extension.get(key));
  }

  /**
   * Check if an object has a specified extended property.
   * @param key The attribute name.
   * @returns Does the object exist?
   */
  hasExtension (key: string): boolean {
    return this.extension.has(key);
  }

  /**
   * Remove extension properties.
   * @param key The attribute name.
   * @returns is success after delete operation
   */
  deleteExtension (key: string): boolean {
    return this.extension.delete(key);
  }

  /**
   * Get an array of all extended property keys.
   * @returns Array of keys
   */
  getExtensionKeys (): string[] {
    return Array.from(this.extension.keys());
  }

  /**
   * Get all extended properties.
   * @returns Extend the properties object
   */
  getAllExtension (): Record<string, unknown> {
    return deepClone(Object.fromEntries(this.extension.entries()));
  }

  /**
   * Batch setting of extended properties
   * @param extensions Extend the properties object
   */
  setExtensions (extensions: Record<string, unknown>): void {
    Object.entries(extensions).forEach(([key, value]) => {
      this.extension.set(key, deepClone(value));
    });
  }

  /**
   * Generate fields that are shared by all elements of the same type.
   * @param withParent Does the element have a parent node ID?
   * @returns Base Schema for Data Isolation Between Elements
   */
  protected getBaseSchema (withParent?: boolean): BaseItemSchema {
    const extension = this.getAllExtension();

    return {
      schemaVersion: ITEM_SCHEMA_VERSION,
      id: this.id,
      name: this.name,
      parentId: withParent === true ? this.parentId : undefined,
      duration: this.duration,
      delay: this.delay,
      endBehavior: this.endBehavior,
      visible: this.visible,
      isLocked: this.isLocked,
      isCoreEditable: this.isCoreEditable,
      extension: Object.keys(extension).length > 0 ? extension : undefined,
    };
  }

  /**
   * Clear all extended properties.
   */
  clearExtension (): void {
    this.extension.clear();
  }
  /**
   * Convert to ItemSchema (for element duplication/export)
   * @param withParent Does the element have a parent node ID?
   * @returns The ItemSchema object.
   */
  abstract toSchema (withParent?: boolean): BaseItemSchema & { type: string; property: Partial<Omit<BaseItemProperty, 'rotation'>> & { rotation?: number | [number, number, number] } }

  /**
   * Clone an ArtisItem
   * @returns Create a new ArtisItem instance.
   */
  abstract clone (): BaseItem

}

/**
 * Type guard function: Check if an object is of type BaseItem
 * @param obj Check the object.
 * @returns Whether this is a BaseItem instance
 */
export function isBaseItem (obj: unknown): obj is BaseItem {
  return obj instanceof BaseItem;
}
