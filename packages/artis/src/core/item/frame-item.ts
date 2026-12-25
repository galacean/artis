import { BaseItem } from './base-item';
import { deepClone } from '../../utils/common-utils';
import type { FrameItemOptions } from './types';
import { ArtisItemType } from './types';
import type { FrameItemProperty, FrameItemSchema } from '../types';
import { generateGUID, FrameLayoutMode } from '../../shared';
import type { LayoutInfo, FrameRecord, FrameManager } from '../../shared';

/** Convert between the persistent element ID and the Gizmo runtime instance ID. */
export type FrameItemIdAdapter = {
  /**
   * Convert the persistent element ID to a runtime instance ID.
   * @param id Persist the element ID.
   */
  toRuntimeId(id: string): string | undefined;
  /**
   * Convert the runtime instance ID to a persistent element ID.
   * @param runtimeId Run-time instance ID
   */
  toElementId(runtimeId: string): string;
}

const identityFrameItemIdAdapter: FrameItemIdAdapter = {
  /**
   * Return the element ID if the IDs are the same for two different elements.
   * @param id Item ID
   */
  toRuntimeId: id => id,
  /**
   * Return the runtime ID if the IDs are the same for two classes.
   * @param id Run-time instance ID
   */
  toElementId: id => id,
};

/** Represents a Frame element that holds child elements and layout information. */
export class FrameItem extends BaseItem {
  /**
   * Element type
   */
  readonly type = ArtisItemType.FRAME;

  /**
   * Pre-combine element IDs
   */
  subCompositionItemId: string;

  /**
   * Element properties
   */
  property: FrameItemProperty;

  private frameManager?: FrameManager;
  private idAdapter: FrameItemIdAdapter = identityFrameItemIdAdapter;
  /** Bind the FrameManager to store layout data before binding; release the FrameManager after binding. */
  private frameSeed?: FrameRecord;

  /**
   * Initialize the canvas pixel geometry and establish a layout property face that forwards to the FrameManager upon binding.
   * @param options board element options, direct child elements, and initial layout values
   */
  constructor (options: FrameItemOptions) {
    super(options);
    this.subCompositionItemId = '';

    // 1. Deep-copy the layout seed before binding so later caller mutations cannot affect it.
    this.frameSeed = {
      id: options.id,
      layoutMode: options.property?.layoutMode ?? FrameLayoutMode.FREE,
      children: [...options.children ?? options.property?.children ?? []],
      autoLayoutConfig: options.property?.autoLayoutConfig
        ? { ...options.property.autoLayoutConfig }
        : undefined,
      layoutInfos: deepClone(options.property?.layoutInfos ?? {}),
    };

    // 2. Create a layout field accessor, preserving other geometric field values within the element itself.
    const property = {
      position: options.property?.position ?? [0, 0],
      rotation: options.property?.rotation ?? [0, 0, 0],
      width: options.property?.width ?? 0,
      height: options.property?.height ?? 0,
      scale: options.property?.scale ?? [1, 1],
      loadingTips: options.property?.loadingTips,
      errorText: options.property?.errorText,
    } as FrameItemProperty;

    Object.defineProperties(property, {
      layoutMode: {
        enumerable: true,
        /** Read the current layout mode of the canvas. */
        get: () => this.getLayoutMode(),
        /**
         * Update the current layout mode of the canvas.
         * @param value New layout mode
         */
        set: (value: FrameLayoutMode) => {
          this.setLayoutMode(value);
        },
      },
      children: {
        enumerable: true,
        /** Read the direct child elements using an ID representing a persistent element. */
        get: () => this.getChildren(),
        /**
         * Replace child elements by their persistent element IDs.
         * @param value List of new direct child element IDs
         */
        set: (value: string[]) => {
          this.setChildren(value);
        },
      },
      autoLayoutConfig: {
        enumerable: true,
        /** Read the snapshot of the automatic layout configuration. */
        get: () => this.getAutoLayoutConfig(),
        /**
         * Replace the auto-layout configuration.
         * @param value New configuration; undefined indicates clearing.
         */
        set: (value: FrameItemProperty['autoLayoutConfig']) => {
          this.setAutoLayoutConfig(value);
        },
      },
      layoutInfos: {
        enumerable: true,
        /** Read the snapshot of sub-element layout information by using the persistent element ID as the key. */
        get: () => this.getLayoutInfos(),
        /**
         * Replace the layout information of child elements by the ID of the persistent element.
         * @param value New layout information; undefined indicates an empty layout.
         */
        set: (value: Record<string, LayoutInfo> | undefined) => {
          this.setLayoutInfos(value);
        },
      },
    });
    this.property = property;
  }

  /**
   * @internal
   * Bind the canvas background to the Frame data source held by Gizmo; record the layout seed before migration when no layout exists.
   * @param frameManager Transfers ownership of the drawing board layout data to the FrameManager.
   * @param idAdapter Converter for converting between persistent element ID and runtime instance ID.
   * The Artis assembly flow is bound to the runtime FrameManager.
   */
  bindFrameManager (
    frameManager: FrameManager,
    idAdapter: FrameItemIdAdapter = identityFrameItemIdAdapter,
  ): void {
    this.idAdapter = idAdapter;
    const runtimeId = this.vfxItemId;

    if (!frameManager.getFrame(runtimeId)) {
      const seed = this.frameSeed;
      const children = (seed?.children ?? [])
        .map(id => idAdapter.toRuntimeId(id))
        .filter((id): id is string => id !== undefined);
      const layoutInfos: Record<string, LayoutInfo> = {};

      for (const [id, info] of Object.entries(seed?.layoutInfos ?? {})) {
        const childRuntimeId = idAdapter.toRuntimeId(id);

        if (childRuntimeId != null && childRuntimeId !== '') {
          layoutInfos[childRuntimeId] = deepClone(info);
        }
      }
      frameManager.upsertFrame({
        id: runtimeId,
        layoutMode: seed?.layoutMode,
        children,
        autoLayoutConfig: seed?.autoLayoutConfig,
        layoutInfos,
      });
    }
    this.frameManager = frameManager;
    this.frameSeed = undefined;
  }

  /** Get the layout seed before binding, or create an empty seed if none exists. */
  private getFrameSeed (): FrameRecord {
    this.frameSeed ??= {
      id: this.id,
      layoutMode: FrameLayoutMode.FREE,
      children: [],
      layoutInfos: {},
    };

    return this.frameSeed;
  }

  /** Read runtime data from the `FrameManager`. If missing, create a record. If the binding is before the layout seed, revert the layout seed. */
  private getRuntimeFrameData (): Readonly<FrameRecord> {
    return this.frameManager?.getFrame(this.vfxItemId)
      ?? this.frameManager?.upsertFrame({ id: this.vfxItemId })
      ?? this.getFrameSeed();
  }

  /** Read the current layout mode. */
  private getLayoutMode (): FrameLayoutMode {
    return this.getRuntimeFrameData().layoutMode;
  }

  /** Read the direct child element and convert the runtime ID back to the persistent element ID when bound. */
  private getChildren (): string[] {
    const children = this.getRuntimeFrameData().children;

    return this.frameManager
      ? children.map(id => this.idAdapter.toElementId(id))
      : [...children];
  }

  /** Return a shallow copy of auto-layout options to prevent direct external mutation of FrameManager data. */
  private getAutoLayoutConfig (): FrameItemProperty['autoLayoutConfig'] {
    const config = this.getRuntimeFrameData().autoLayoutConfig;

    return config ? { ...config } : undefined;
  }

  /** Return a deep copy of layout information keyed by persistent item ID. */
  private getLayoutInfos (): Record<string, LayoutInfo> {
    const result: Record<string, LayoutInfo> = {};

    for (const [id, info] of Object.entries(this.getRuntimeFrameData().layoutInfos)) {
      result[this.frameManager ? this.idAdapter.toElementId(id) : id] = deepClone(info);
    }

    return result;
  }

  /**
   * Write the layout mode to the current data owner.
   * @param value New layout mode
   */
  private setLayoutMode (value: FrameLayoutMode): void {
    if (this.frameManager) {
      this.frameManager.setLayoutMode(this.vfxItemId, value);
    } else {
      this.getFrameSeed().layoutMode = value;
    }
  }

  /**
   * Write the direct child element to the current data owner, binding after converting to runtime ID.
   * @param value List of persistent element IDs.
   */
  private setChildren (value: string[]): void {
    if (this.frameManager) {
      const runtimeIds = value
        .map(id => this.idAdapter.toRuntimeId(id))
        .filter((id): id is string => id !== undefined);

      this.frameManager.setChildren(this.vfxItemId, runtimeIds);
    } else {
      this.getFrameSeed().children = [...value];
    }
  }

  /**
   * Write the automatic layout configuration to the current data owner, isolating the input reference before binding.
   * @param value New configuration; undefined indicates clearing.
   */
  private setAutoLayoutConfig (value: FrameItemProperty['autoLayoutConfig']): void {
    if (this.frameManager) {
      this.frameManager.setAutoLayoutConfig(this.vfxItemId, value);
    } else {
      this.getFrameSeed().autoLayoutConfig = value ? { ...value } : undefined;
    }
  }

  /**
   * Write layout information to the current data owner, converting keys to runtime IDs after binding.
   * @param value A layout information map with persistent element IDs as keys; undefined indicates an empty map.
   */
  private setLayoutInfos (value: Record<string, LayoutInfo> | undefined): void {
    if (this.frameManager) {
      const runtimeInfos: Record<string, LayoutInfo> = {};

      for (const [id, info] of Object.entries(value ?? {})) {
        const runtimeId = this.idAdapter.toRuntimeId(id);

        if (runtimeId != null && runtimeId !== '') {
          runtimeInfos[runtimeId] = deepClone(info);
        }
      }
      this.frameManager.setLayoutInfos(this.vfxItemId, runtimeInfos);
    } else {
      this.getFrameSeed().layoutInfos = deepClone(value ?? {});
    }
  }

  /**
   * List of child element IDs (read-only)
   */
  get children (): readonly string[] {
    return this.property.children;
  }

  /**
   * Layout mode
   */
  get layoutMode (): FrameLayoutMode {
    return this.property.layoutMode;
  }

  /**
   * Set the layout mode.
   * @param value Layout mode
   */
  set layoutMode (value: FrameLayoutMode) {
    this.property.layoutMode = value;
  }

  /**
   * Layout information
   */
  get layoutInfos (): Record<string, LayoutInfo> | undefined {
    return this.property.layoutInfos;
  }

  /**
   * Set layout information.
   * @param info Layout information
   */
  set layoutInfos (info: Record<string, LayoutInfo> | undefined) {
    this.property.layoutInfos = info;
  }

  /**
   * Position
   */
  get position (): [number, number] {
    return this.property.position;
  }

  /**
   * Set the position.
   * @param value The position coordinates [x, y].
   */
  set position (value: [number, number]) {
    this.property.position = value;
  }

  /**
   * width
   */
  get width (): number {
    return this.property.width;
  }

  /**
   * Set the width.
   * @param value width
   */
  set width (value: number) {
    this.property.width = value;
  }

  /**
   * height
   */
  get height (): number {
    return this.property.height;
  }

  /**
   * Set the height.
   * @param value height
   */
  set height (value: number) {
    this.property.height = value;
  }

  /**
   * "Scale"
   */
  get scale (): [number, number] {
    return this.property.scale;
  }

  /**
   * Set the zoom level.
   * @param value The scaling ratio [sx, sy].
   */
  set scale (value: [number, number]) {
    this.property.scale = value;
  }

  /**
   * Rotate (2D rotation angle)
   */
  get rotation (): number {
    return this.property.rotation[2];
  }

  /**
   * Set the rotation angle (2D).
   * @param value Rotate the angle.
   */
  set rotation (value: number) {
    this.property.rotation[2] = value;
  }

  /**
   * Add child elements.
   * @param itemId The ID of the child element.
   * @returns is success
   */
  addChild (itemId: string): boolean {
    if (this.property.children.includes(itemId)) {
      return false;
    }
    if (this.frameManager) {
      const runtimeId = this.idAdapter.toRuntimeId(itemId);

      return runtimeId != null && runtimeId !== ''
        ? this.frameManager.addChild(this.vfxItemId, runtimeId)
        : false;
    }
    this.getFrameSeed().children.push(itemId);

    return true;
  }

  /**
   * Remove child elements
   * @param itemId The ID of the child element.
   * @returns Whether removal succeeded
   */
  removeChild (itemId: string): boolean {
    if (this.frameManager) {
      const runtimeId = this.idAdapter.toRuntimeId(itemId);

      return runtimeId != null && runtimeId !== ''
        ? this.frameManager.removeChild(this.vfxItemId, runtimeId)
        : false;
    }
    const children = this.getFrameSeed().children;
    const index = children.indexOf(itemId);

    if (index === -1) {
      return false;
    }
    children.splice(index, 1);

    return true;
  }

  /**
   * Set the layout information of a single child element using a persistent element ID.
   * @param itemId The ID of the child element.
   * @param layoutInfo Layout information of child elements.
   */
  setChildLayoutInfo (itemId: string, layoutInfo: LayoutInfo): boolean {
    if (this.frameManager) {
      const runtimeId = this.idAdapter.toRuntimeId(itemId);

      if (runtimeId == null || runtimeId === '') {
        return false;
      }
      this.frameManager.setChildLayoutInfo(this.vfxItemId, runtimeId, layoutInfo);

      return true;
    }
    this.getFrameSeed().layoutInfos[itemId] = deepClone(layoutInfo);

    return true;
  }

  /**
   * Does the element contain a specified child element?
   * @param itemId The ID of the child element.
   * @returns Does it contain?
   */
  hasChild (itemId: string): boolean {
    return this.property.children.includes(itemId);
  }

  /**
   * Clear all child elements.
   */
  clearChildren (): void {
    this.property.children = [];
  }
  /**
   * Convert to FrameItemSchema
   * @param withParent Does the element have a parent node ID?
   * @returns The FrameItemSchema object.
   */
  toSchema (withParent?: boolean): FrameItemSchema {
    return {
      ...this.getBaseSchema(withParent),
      type: ArtisItemType.FRAME,
      property: deepClone(this.property),
    };
  }

  /**
   * Clone an ArtisItem
   * @returns Create a new FrameItem instance.
   */
  clone (): FrameItem {
    return new FrameItem({
      id: generateGUID(),
      name: this.name,
      parentId: this.parentId,
      duration: this.duration,
      delay: this.delay,
      endBehavior: this.endBehavior,
      visible: this.visible,
      isLocked: this.isLocked,
      isCoreEditable: this.isCoreEditable,
      property: deepClone(this.property),
      extension: this.getAllExtension(),
    });
  }
}

/**
 * Type guard: Check if the value is of type FrameItem
 * @param obj Check object
 * @returns Whether this is a FrameItem instance
 */
export function isFrameItem (obj: unknown): obj is FrameItem {
  return obj instanceof FrameItem;
}
